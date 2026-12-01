import {
  BidAction,
  Card,
  DoubleChoice,
  GameState,
  HandPattern,
  Rank,
  Seat,
} from './types';
import { findBeatingPlays, matchPatternToBeat } from './rules';
import { decomposeHand } from './decomposer';
import { solveEndgameAlphaBeta } from './endgameSolver';
import { runPimcSearch } from './pimc';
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

/** Decide whether AI wants to CALL / GRAB / PASS during BIDDING. */
export function decideBidAction(
  state: GameState,
  seat: Seat,
  difficulty: AIDifficulty = 'intermediate',
): BidAction {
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
  const decomp = decomposeHand(state.hands[seat]);
  const landlordSeat = state.landlordSeat ?? 0;
  const isLandlord = seat === landlordSeat;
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
 * - `casual`: table-driven heuristic prior + controlled randomness
 * - `intermediate`: belief-weighted PIMC lookahead with full-game tactical rollouts
 * - `master`:
 *    - puzzle / all-mingpai: exact Alpha-Beta endgame solver
 *    - standard hidden-hand: zero peeking; deep belief-weighted PIMC + sampled endgame solver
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

  const candidates: ScoredCandidate[] = generateCandidateMoves(hand, prevPattern).map((pattern) => ({
    isPass: false,
    cards: pattern.cards,
    pattern,
    score: scoreMovePrior(state, seat, { isPass: false, pattern, cards: pattern.cards }, difficulty, options),
  }));

  if (prevPattern !== null) {
    candidates.push({
      isPass: true,
      cards: [],
      pattern: null,
      score: scoreMovePrior(state, seat, { isPass: true, pattern: null, cards: [] }, difficulty, options),
    });
  }

  if (candidates.length === 0) {
    return {
      isPass: true,
      cards: [],
      pattern: null,
      score: 0,
      usedEndgameSolver: false,
    };
  }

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
