import {
  BidAction,
  Card,
  DoubleChoice,
  GameState,
  HandPattern,
  Rank,
  Seat,
} from './types';
import { createDeck, sortCardsByRank } from './deck';
import { findBeatingPlays, matchPatternToBeat } from './rules';
import { decomposeHand } from './decomposer';
import { solveEndgameAlphaBeta } from './endgameSolver';
import { runPimcSearch } from './pimc';
import { runMasterNeuralSearch } from './neuralSearch';
import {
  AIDifficulty,
  AIMoveDecision,
  ChooseMoveOptions,
  FarmerDynamicRole,
  FarmerRoleAssessment,
  PlayerPosition,
  ScoredCandidate,
  assessFarmerDynamicRole,
  getPlayerPosition,
  getTeammateSeat,
  isPerfectInformationGame,
  scoreMovePrior,
} from './evaluator';
import {
  cardsToActiveBits,
  encodeDouZeroState,
  encodeOpeningLandlordState,
  getDouZeroRole,
} from './douzeroEncoder';
import {
  douZeroQToWinProb,
  evaluateDouZeroCandidates,
  normalizeDouZeroRankingQ,
} from './douzeroModel';
import { getLoadedDouZeroModel } from './douzeroRegistry';

export type {
  AIDifficulty,
  AIMoveDecision,
  ChooseMoveOptions,
  FarmerDynamicRole,
  FarmerRoleAssessment,
  PlayerPosition,
};
export {
  assessFarmerDynamicRole,
  getPlayerPosition,
  isPerfectInformationGame,
  solveEndgameAlphaBeta,
};

/** Generate deduplicated, strictly legal candidate plays for `hand` against `prevPattern`. */
export function generateCandidateMoves(hand: Card[], prevPattern: HandPattern | null): HandPattern[] {
  const plays = findBeatingPlays(hand, prevPattern);
  return plays.filter((p) => matchPatternToBeat(p.cards, prevPattern) !== null);
}

function softmaxSampleIndex(
  indices: number[],
  values: Float32Array,
  temperature: number,
  rng: () => number,
): number {
  let maxV = -Infinity;
  for (const idx of indices) {
    if (values[idx] > maxV) maxV = values[idx];
  }
  const weights = new Array<number>(indices.length);
  let sumW = 0;
  for (let i = 0; i < indices.length; i++) {
    const w = Math.exp((values[indices[i]] - maxV) / temperature);
    weights[i] = w;
    sumW += w;
  }
  let r = rng() * sumW;
  for (let i = 0; i < indices.length; i++) {
    r -= weights[i];
    if (r <= 0) return indices[i];
  }
  return indices[0];
}

function pickNeuralCandidate(
  qValues: Float32Array,
  difficulty: AIDifficulty,
  rng: () => number,
  qScale = 1,
): number {
  const n = qValues.length;
  if (n <= 1) return 0;

  let bestIdx = 0;
  let bestQ = qValues[0];
  let secondIdx = -1;
  let secondQ = -Infinity;

  for (let i = 1; i < n; i++) {
    const q = qValues[i];
    if (q > bestQ) {
      secondQ = bestQ;
      secondIdx = bestIdx;
      bestQ = q;
      bestIdx = i;
    } else if (q > secondQ) {
      secondQ = q;
      secondIdx = i;
    }
  }

  if (difficulty === 'master') {
    return bestIdx;
  }

  if (difficulty === 'intermediate') {
    if (secondIdx >= 0 && bestQ - secondQ <= 0.05 * qScale) {
      return softmaxSampleIndex([bestIdx, secondIdx], qValues, 0.035 * qScale, rng);
    }
    return bestIdx;
  }

  // casual: sample among top-4 within scaled Q-gap
  const sorted = Array.from({ length: n }, (_, i) => i).sort((a, b) => qValues[b] - qValues[a]);
  const pool = sorted
    .slice(0, Math.min(4, n))
    .filter((idx) => qValues[idx] >= bestQ - 0.22 * qScale);
  if (pool.length <= 1) return bestIdx;
  return softmaxSampleIndex(pool, qValues, 0.14 * qScale, rng);
}

/** Pick up to `limit` diverse opening leads from `hand20` for fast bidding/doubling neural evaluation. */
function selectDiverseOpeningLeads(hand20: Card[], limit = 24): HandPattern[] {
  const all = generateCandidateMoves(hand20, null);
  if (all.length <= limit) return all;

  // Prefer distinct (type, mainRank) representatives, prioritizing longer combos & fewer remaining cards
  const byKey = new Map<string, HandPattern>();
  for (const p of all) {
    const key = `${p.type}:${p.mainRank}:${p.chainLength}`;
    if (!byKey.has(key)) {
      byKey.set(key, p);
    }
  }
  const unique = [...byKey.values()];
  unique.sort((a, b) => {
    const lenDiff = b.cards.length - a.cards.length;
    if (lenDiff !== 0) return lenDiff;
    return a.mainRank - b.mainRank;
  });
  return unique.slice(0, limit);
}

function evaluateLandlord20CardsMaxQ(hand20: Card[]): number | null {
  const model = getLoadedDouZeroModel('landlord');
  if (!model) return null;

  const sorted = sortCardsByRank(hand20);
  const leads = selectDiverseOpeningLeads(sorted, 24);
  if (leads.length === 0) return null;

  const { z, xNoAction } = encodeOpeningLandlordState(sorted);
  const bits = leads.map((p) => cardsToActiveBits(p.cards));
  const qValues = evaluateDouZeroCandidates(model, z, xNoAction, bits);
  let maxQ = -Infinity;
  for (let i = 0; i < qValues.length; i++) {
    if (qValues[i] > maxQ) maxQ = qValues[i];
  }
  return Number.isFinite(maxQ) ? maxQ : null;
}

function makeHandSeededRng(hand: readonly Card[], salt: number): () => number {
  let seed = (2166136261 ^ salt) >>> 0;
  for (let i = 0; i < hand.length; i++) {
    seed = Math.imul(seed ^ (hand[i].rank * 31 + i), 16777619) >>> 0;
  }
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/** Evaluate expected Landlord win probability [0, 1] for `seat`'s 17-card hand using K=4 sampled bottom cards. */
function evaluateNeuralBidWinProb(state: GameState, seat: Seat): number | null {
  const model = getLoadedDouZeroModel('landlord');
  if (!model) return null;

  const myHand = state.hands[seat];
  const excludedIds = new Set<string>(myHand.map((c) => c.id));
  for (const mSeat of state.mingpaiSeats) {
    if (mSeat !== seat) {
      for (const c of state.hands[mSeat]) {
        excludedIds.add(c.id);
      }
    }
  }
  const pool = createDeck().filter((c) => !excludedIds.has(c.id));
  if (pool.length < 3) return null;

  const rng = makeHandSeededRng(myHand, seat * 131 + state.bidHistory.length);
  const K = 4;
  let probSum = 0;
  let samples = 0;

  for (let k = 0; k < K; k++) {
    // Partial Fisher-Yates for 3 bottom cards
    const copy = [...pool];
    const picked: Card[] = [];
    for (let i = 0; i < 3; i++) {
      const idx = i + Math.floor(rng() * (copy.length - i));
      const tmp = copy[i];
      copy[i] = copy[idx];
      copy[idx] = tmp;
      picked.push(copy[i]);
    }
    const maxQ = evaluateLandlord20CardsMaxQ([...myHand, ...picked]);
    if (maxQ !== null) {
      probSum += douZeroQToWinProb(maxQ, model.objective, 0);
      samples++;
    }
  }

  return samples > 0 ? probSum / samples : null;
}

/** Decide whether AI wants to CALL / GRAB / PASS during BIDDING. */
export function decideBidAction(
  state: GameState,
  seat: Seat,
  difficulty: AIDifficulty = 'intermediate',
): BidAction {
  const neuralProb = difficulty !== 'casual' ? evaluateNeuralBidWinProb(state, seat) : null;
  if (neuralProb !== null) {
    let adjProb = neuralProb;
    const passedCount = state.passedBeforeCall.length;
    if (state.firstCallerSeat === null) {
      if (passedCount === 2) adjProb += 0.04;
      else if (state.bidHistory.length === 0) adjProb -= 0.015;
    } else {
      if (seat === state.firstCallerSeat) adjProb += 0.015;
      else if (passedCount === 1) adjProb += 0.02;
    }

    if (state.mingpaiSeats.includes(seat)) {
      adjProb += 0.08;
    }
    for (const other of state.mingpaiSeats) {
      if (other === seat) continue;
      const oppDecomp = decomposeHand(state.hands[other]);
      if (oppDecomp.handValue >= 46 || oppDecomp.effectiveTurns <= 5 || oppDecomp.bombCount >= 1) {
        adjProb -= 0.12;
      } else if (oppDecomp.handValue <= 30) {
        adjProb += 0.04;
      }
    }

    if (state.firstCallerSeat === null) {
      return adjProb >= 0.47 ? 'CALL' : 'PASS';
    }
    const grabPenalty = difficulty === 'master' ? 0.075 : 0.065;
    return adjProb >= 0.54 + state.grabCount * grabPenalty ? 'GRAB' : 'PASS';
  }

  const decomp = decomposeHand(state.hands[seat]);
  const counts = new Map<Rank, number>();
  for (const c of state.hands[seat]) {
    counts.set(c.rank, (counts.get(c.rank) ?? 0) + 1);
  }

  let bidScore =
    decomp.controlValue * 1.4 -
    decomp.effectiveTurns * 1.1 +
    (counts.get(Rank.TWO) ?? 0) * 0.6 +
    (counts.get(Rank.ACE) ?? 0) * 0.25 +
    (counts.has(Rank.BIG_JOKER) ? 1.25 : 0) +
    (counts.has(Rank.SMALL_JOKER) ? 0.85 : 0);

  if (difficulty === 'casual') {
    bidScore += 0.55;
    if (state.firstCallerSeat === null) {
      return bidScore >= -1.5 ? 'CALL' : 'PASS';
    }
    return bidScore >= 1.2 + state.grabCount * 1.8 ? 'GRAB' : 'PASS';
  }

  const passedCount = state.passedBeforeCall.length;
  if (state.firstCallerSeat === null) {
    if (passedCount === 2) bidScore += 0.9;
    else if (state.bidHistory.length === 0) bidScore -= 0.35;
  } else {
    if (seat === state.firstCallerSeat) bidScore += 0.25;
    else if (passedCount === 1) bidScore += 0.4;
  }

  if (state.mingpaiSeats.includes(seat)) {
    bidScore += 2.4;
  }
  for (const other of state.mingpaiSeats) {
    if (other === seat) continue;
    const oppDecomp = decomposeHand(state.hands[other]);
    if (oppDecomp.handValue >= 46 || oppDecomp.effectiveTurns <= 5 || oppDecomp.bombCount >= 1) {
      bidScore -= 2.8;
    } else if (oppDecomp.handValue <= 30) {
      bidScore += 1.1;
    }
  }

  if (state.firstCallerSeat === null) {
    return bidScore >= -1.5 ? 'CALL' : 'PASS';
  }

  const grabPenalty = difficulty === 'master' ? 2.75 : 2.5;
  return bidScore >= 1.5 + state.grabCount * grabPenalty ? 'GRAB' : 'PASS';
}

/** Decide whether AI chooses 1x / 2x / 4x during DOUBLING. */
export function decideDoubleChoice(
  state: GameState,
  seat: Seat,
  difficulty: AIDifficulty = 'intermediate',
): DoubleChoice {
  const landlordSeat = state.landlordSeat ?? 0;
  const isLandlord = seat === landlordSeat;

  if (difficulty !== 'casual' && isLandlord && state.hands[seat].length >= 17) {
    const maxQ = evaluateLandlord20CardsMaxQ(state.hands[seat]);
    if (maxQ !== null) {
      const landlordObj = getLoadedDouZeroModel('landlord')?.objective ?? 'WP';
      let winProb = douZeroQToWinProb(maxQ, landlordObj, 0);
      if (state.grabCount >= 2) {
        winProb -= (state.grabCount - 1) * 0.04;
      }
      for (const mSeat of state.mingpaiSeats) {
        if (mSeat === seat) {
          winProb += 0.05;
          continue;
        }
        const mDecomp = decomposeHand(state.hands[mSeat]);
        if (
          mDecomp.handValue >= 48 ||
          mDecomp.effectiveTurns <= 4 ||
          (mDecomp.hasRocket && mDecomp.bombCount >= 1)
        ) {
          winProb -= 0.14;
        } else if (mDecomp.handValue <= 30) {
          winProb += 0.06;
        }
      }
      if (winProb >= 0.72) return 4;
      if (winProb >= 0.57) return 2;
      return 1;
    }
  }

  const decomp = decomposeHand(state.hands[seat]);
  let strength = decomp.handValue + (isLandlord ? 3 : 0);

  if (difficulty === 'casual') {
    return strength >= 40 ? 2 : 1;
  }

  const pos = getPlayerPosition(seat, landlordSeat);
  const teammateSeat = getTeammateSeat(seat, landlordSeat);

  if (state.grabCount >= 2) {
    strength -= (state.grabCount - 1) * 3.0;
  }

  if (!isLandlord) {
    const landlordDbl = state.doubleChoices[landlordSeat];
    if (landlordDbl === 4 && !decomp.hasRocket && decomp.bombCount < 2) {
      strength -= 5.5;
    } else if (landlordDbl === 2) {
      strength -= 2.0;
    }

    if (pos === 'landlord_up' && teammateSeat !== null) {
      const mateDbl = state.doubleChoices[teammateSeat];
      if (mateDbl === 4) strength += 3.5;
      else if (mateDbl === 2) strength += 2.0;
    }
  }

  for (const mSeat of state.mingpaiSeats) {
    if (mSeat === seat) {
      strength += 3.0;
      continue;
    }
    const mDecomp = decomposeHand(state.hands[mSeat]);
    const isOpponent = isLandlord || mSeat === landlordSeat;
    if (isOpponent) {
      if (
        mDecomp.handValue >= 48 ||
        mDecomp.effectiveTurns <= 4 ||
        (mDecomp.hasRocket && mDecomp.bombCount >= 1)
      ) {
        strength -= 7.0;
      } else if (mDecomp.handValue <= 30) {
        strength += 4.0;
      }
    } else if (mDecomp.handValue >= 44 || mDecomp.effectiveTurns <= 5) {
      strength += 4.5;
    }
  }

  const superThreshold = difficulty === 'master' ? 50 : 48;
  const doubleThreshold = difficulty === 'master' ? 33 : 32;

  if (
    strength >= superThreshold ||
    (decomp.hasRocket && decomp.bombCount >= 1) ||
    (difficulty === 'master'
      ? decomp.effectiveTurns <= 4 && decomp.controlValue >= 5
      : decomp.effectiveTurns <= 4)
  ) {
    return 4;
  }
  if (strength >= doubleThreshold || decomp.bombCount >= 1 || decomp.hasRocket) {
    return 2;
  }
  return 1;
}

/**
 * Choose the best play or pass for `seat` according to `difficulty`.
 * - Uses loaded DouZero-WP FP16 neural networks when available (with zero hidden-hand peeking).
 * - Preserves exact Alpha-Beta endgame solver in `master` perfect-information mode (puzzles / all-mingpai).
 * - Falls back cleanly to belief-weighted PIMC + heuristic prior when neural weights are not yet loaded.
 */
export function chooseBestMove(
  state: GameState,
  seat: Seat,
  difficulty: AIDifficulty = 'master',
  rng: () => number = Math.random,
  options?: ChooseMoveOptions,
): AIMoveDecision {
  const hand = state.hands[seat];
  const prevPattern = state.lastPlay?.pattern ?? null;

  if (difficulty === 'master' && isPerfectInformationGame(state, seat, options)) {
    const solved = solveEndgameAlphaBeta(state, seat);
    if (solved && solved.solvedOutcome === 'WIN') return solved;
  }

  const legalPlays = generateCandidateMoves(hand, prevPattern);
  const rawActions: Array<{ isPass: boolean; cards: Card[]; pattern: HandPattern | null }> = legalPlays.map(
    (pattern) => ({
      isPass: false,
      cards: pattern.cards,
      pattern,
    }),
  );

  if (prevPattern !== null) {
    rawActions.push({
      isPass: true,
      cards: [],
      pattern: null,
    });
  }

  if (rawActions.length === 0) {
    return {
      isPass: true,
      cards: [],
      pattern: null,
      score: 0,
      usedEndgameSolver: false,
    };
  }

  // Immediate 1-turn win check
  const oneTurnWin = rawActions.find((a) => !a.isPass && a.cards.length === hand.length);
  if (oneTurnWin) {
    return {
      ...oneTurnWin,
      score: 100000,
      usedEndgameSolver: false,
    };
  }

  if (rawActions.length === 1) {
    return {
      ...rawActions[0],
      score: 0,
      usedEndgameSolver: false,
    };
  }

  // Neural path: DouZero FP16 model (ADP or WP)
  if (state.landlordSeat !== null) {
    const role = getDouZeroRole(seat, state.landlordSeat);
    const neuralModel = getLoadedDouZeroModel(role);
    if (neuralModel) {
      const perfectInfo = isPerfectInformationGame(state, seat, options);
      const encoded = encodeDouZeroState(state, seat, perfectInfo);
      const actionBits = rawActions.map((a) => cardsToActiveBits(a.cards));
      const qValues = evaluateDouZeroCandidates(
        neuralModel,
        encoded.z,
        encoded.xNoAction,
        actionBits,
      );
      const rankingQValues = new Float32Array(qValues.length);
      for (let i = 0; i < qValues.length; i++) {
        rankingQValues[i] = normalizeDouZeroRankingQ(qValues[i], neuralModel.objective);
      }

      const initBombs = state.bombCount + state.rocketCount;
      const qScale =
        neuralModel.objective === 'ADP' ? Math.pow(2, Math.max(0, Math.min(8, initBombs))) : 1;

      let chosenIdx = pickNeuralCandidate(rankingQValues, difficulty, rng, qScale);
      let searchMeta:
        | {
            usedNeuralSearch: boolean;
            neuralSearchOverrodePrior: boolean;
            searchMeanWinProb?: number;
            searchCvarWinProb?: number;
            searchMeanUtility?: number;
            searchAvgPlies?: number;
            searchCandidateStats?: AIMoveDecision['searchCandidateStats'];
          }
        | undefined;
      if (difficulty === 'master' || difficulty === 'intermediate') {
        const searched =
          difficulty === 'master'
            ? runMasterNeuralSearch(state, seat, rawActions, rankingQValues, qValues, rng)
            : runMasterNeuralSearch(state, seat, rawActions, rankingQValues, qValues, rng, {
                onlyWhenSaturated: true,
                sampleCount: 6,
                minSamples: 4,
                minCompleted: 3,
                budgetMs: 20,
                hardCapMs: 50,
                maxNodes: 90,
                maxDecisionPlies: 8,
              });
        if (searched.usedNeuralSearch || difficulty === 'master') {
          chosenIdx = searched.chosenIdx;
        }
        if (searched.usedNeuralSearch) {
          searchMeta = {
            usedNeuralSearch: true,
            neuralSearchOverrodePrior: searched.neuralSearchOverrodePrior,
            searchMeanWinProb: searched.searchMeanWinProb,
            searchCvarWinProb: searched.searchCvarWinProb,
            searchMeanUtility: searched.searchMeanUtility,
            searchAvgPlies: searched.searchAvgPlies,
            searchCandidateStats: searched.searchCandidateStats?.map((s) => ({
              isPass: rawActions[s.actionIdx].isPass,
              pattern: rawActions[s.actionIdx].pattern,
              meanWinProb: s.meanWinProb,
              meanUtility: s.meanUtility,
            })),
          };
        }
      }
      const winProb = douZeroQToWinProb(qValues[chosenIdx], neuralModel.objective, initBombs);

      return {
        ...rawActions[chosenIdx],
        score: Math.round(winProb * 1000),
        usedEndgameSolver: false,
        usedNeuralModel: true,
        neuralWinProb: winProb,
        neuralObjective: neuralModel.objective,
        neuralRawQ: qValues[chosenIdx],
        ...searchMeta,
      };
    }
  }

  // Heuristic / PIMC fallback path
  const candidates: ScoredCandidate[] = rawActions.map((a) => ({
    ...a,
    score: scoreMovePrior(state, seat, a, difficulty, options),
  }));

  candidates.sort((a, b) => b.score - a.score);

  if (candidates[0].score >= 90000 || candidates.length === 1) {
    return {
      ...candidates[0],
      usedEndgameSolver: false,
    };
  }

  if (difficulty === 'casual') {
    const pool = candidates
      .slice(0, Math.min(4, candidates.length))
      .filter((c) => c.score >= candidates[0].score - 28);
    const picked = pool.length > 1 ? pool[Math.floor(rng() * pool.length)] : candidates[0];
    return {
      ...picked,
      usedEndgameSolver: false,
    };
  }

  return runPimcSearch(state, seat, candidates, difficulty, rng);
}
