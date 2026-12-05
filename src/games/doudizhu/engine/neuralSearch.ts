import { Card, GameState, HandPattern, Rank, Seat } from './types';
import { findBeatingPlays, matchPatternToBeat } from './rules';
import { applyPassTurn, applyPlayCards } from './gameLoop';
import { sampleBeliefHands } from './determinizer';
import { cardsToActiveBits, encodeDouZeroState, getDouZeroRole } from './douzeroEncoder';
import {
  douZeroQToWinProb,
  douZeroQToWinValue,
  evaluateDouZeroCandidates,
  normalizeDouZeroRankingQ,
} from './douzeroModel';
import { getLoadedDouZeroModel, isDouZeroReady } from './douzeroRegistry';

export interface CandidateAction {
  isPass: boolean;
  cards: Card[];
  pattern: HandPattern | null;
}

export interface NeuralSearchBudget {
  sampleCount: number;
  minSamples: number;
  minCompleted: number;
  budgetMs: number;
  hardCapMs: number;
  maxNodes: number;
  maxDecisionPlies: number;
  onlyWhenSaturated: boolean;
}

export interface NeuralSearchCandidateStat {
  actionIdx: number;
  meanWinProb: number;
  meanUtility: number;
}

export interface NeuralSearchResult {
  chosenIdx: number;
  usedNeuralSearch: boolean;
  neuralSearchOverrodePrior: boolean;
  searchMeanWinProb?: number;
  searchCvarWinProb?: number;
  searchMeanUtility?: number;
  searchAvgPlies?: number;
  searchCandidateStats?: NeuralSearchCandidateStat[];
}

const DEFAULT_MASTER_BUDGET: NeuralSearchBudget = {
  sampleCount: 10,
  minSamples: 5,
  minCompleted: 3,
  budgetMs: 24,
  hardCapMs: 55,
  maxNodes: 120,
  maxDecisionPlies: 8,
  onlyWhenSaturated: false,
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function listLegalActions(hand: Card[], prevPattern: HandPattern | null): CandidateAction[] {
  const plays = findBeatingPlays(hand, prevPattern).filter(
    (p) => matchPatternToBeat(p.cards, prevPattern) !== null,
  );
  const actions: CandidateAction[] = plays.map((p) => ({
    isPass: false,
    cards: p.cards,
    pattern: p,
  }));
  if (prevPattern !== null) {
    actions.push({ isPass: true, cards: [], pattern: null });
  }
  return actions;
}

function computePerturbedPayoff(
  valueSign: number,
  deltaBombs: number,
  plies: number,
): number {
  const mult = Math.pow(2, deltaBombs);
  const plyPenalty = Math.min(0.05, 0.001 * plies);
  return valueSign * (mult - plyPenalty);
}

function countRemainingBombsInWorld(st: GameState): number {
  let bombs = 0;
  for (let s = 0; s < 3; s++) {
    const counts = new Uint8Array(Rank.BIG_JOKER + 1);
    const h = st.hands[s];
    for (let i = 0; i < h.length; i++) counts[h[i].rank]++;
    for (let r = Rank.THREE; r <= Rank.TWO; r++) {
      if (counts[r] === 4) bombs++;
    }
    if (counts[Rank.SMALL_JOKER] > 0 && counts[Rank.BIG_JOKER] > 0) bombs++;
  }
  return bombs;
}

interface RolloutOutcome {
  utility: number;
  winProb: number;
  plies: number;
}

function evalDeterminizedWorld(
  afterState: GameState,
  perspectiveSeat: Seat,
  initBombs: number,
  maxDecisionPlies: number,
  deadlineMs: number,
  budget: { nodes: number; maxNodes: number },
): RolloutOutcome {
  const landlord = afterState.landlordSeat!;
  const myIsLandlord = perspectiveSeat === landlord;
  let st = afterState;
  let plies = 1;
  let decisions = 0;

  while (st.phase === 'PLAYING' && plies < 80) {
    const s = st.currentTurn;
    const hand = st.hands[s];
    const prevPattern = st.lastPlay?.pattern ?? null;
    const actions = listLegalActions(hand, prevPattern);

    let chosen: CandidateAction;
    const oneTurnWin = actions.find((a) => !a.isPass && a.cards.length === hand.length);
    if (oneTurnWin) {
      chosen = oneTurnWin;
    } else if (actions.length <= 1) {
      chosen = actions[0] ?? { isPass: true, cards: [], pattern: null };
    } else {
      const role = getDouZeroRole(s, landlord);
      const model = getLoadedDouZeroModel(role);
      if (!model) {
        return { utility: 0, winProb: 0.5, plies };
      }

      // Strictly imperfect-information rollout: simulated players never peek at sampled opponent hands
      const encoded = encodeDouZeroState(st, s, false);
      const actionBits = actions.map((a) => cardsToActiveBits(a.cards));
      const qValues = evaluateDouZeroCandidates(model, encoded.z, encoded.xNoAction, actionBits);
      budget.nodes += 1;

      let bestIdx = 0;
      let bestRankQ = normalizeDouZeroRankingQ(qValues[0], model.objective);
      for (let i = 1; i < qValues.length; i++) {
        const q = normalizeDouZeroRankingQ(qValues[i], model.objective);
        if (q > bestRankQ || (q === bestRankQ && qValues[i] > qValues[bestIdx])) {
          bestRankQ = q;
          bestIdx = i;
        }
      }

      decisions += 1;
      if (
        decisions >= maxDecisionPlies ||
        budget.nodes >= budget.maxNodes ||
        performance.now() >= deadlineMs
      ) {
        const myRankQ = (s === landlord) === myIsLandlord ? bestRankQ : -bestRankQ;
        const deltaBombs = st.bombCount + st.rocketCount - initBombs;
        if (model.objective === 'ADP') {
          const initMult = Math.pow(2, Math.max(0, Math.min(8, initBombs)));
          const maxWorldMult = Math.pow(
            2,
            Math.min(8, deltaBombs + countRemainingBombsInWorld(st)),
          );
          const relAdp = clamp(myRankQ / initMult, -maxWorldMult, maxWorldMult);
          const plyPenalty = Math.min(0.05, 0.001 * plies);
          return {
            utility: relAdp - Math.sign(relAdp) * plyPenalty,
            winProb: douZeroQToWinProb(myRankQ, 'ADP', st.bombCount + st.rocketCount),
            plies,
          };
        }
        return {
          utility: computePerturbedPayoff(myRankQ, deltaBombs, plies),
          winProb: clamp((myRankQ + 1) / 2, 0, 1),
          plies,
        };
      }

      chosen = actions[bestIdx];
    }

    st = chosen.isPass ? applyPassTurn(st, s) : applyPlayCards(st, s, chosen.cards);
    plies += 1;
  }

  const deltaBombs = st.bombCount + st.rocketCount - initBombs;
  if (st.phase === 'FINISHED' && st.settlement) {
    const landlordWon = st.settlement.winnerRole === 'landlord';
    const won = landlordWon === myIsLandlord;
    return {
      utility: computePerturbedPayoff(won ? 1 : -1, deltaBombs, plies),
      winProb: won ? 1 : 0,
      plies,
    };
  }

  return { utility: 0, winProb: 0.5, plies };
}

/**
 * Zero-Rule Perturbed-Payoff Paired-LCB Belief-Space Search:
 * Uses clipped DouZero Q-values in [-1, 1] for candidate ranking/gating,
 * imperfect-info DouZero rollouts with exact bomb-stake + tiny ply-tiebreaker
 * utility U(a, w) = sign(win) * (2^(Δbombs) - min(0.05, 0.001 * t)),
 * and Paired Common-Random-Numbers Lower Confidence Bound (z = 1.0) policy improvement.
 */
export function runMasterNeuralSearch(
  state: GameState,
  seat: Seat,
  rawActions: ReadonlyArray<CandidateAction>,
  clippedQValues: Float32Array,
  rawQValues: Float32Array,
  rng: () => number,
  budgetOverrides?: Partial<NeuralSearchBudget>,
): NeuralSearchResult {
  const budgetCfg: NeuralSearchBudget = budgetOverrides
    ? { ...DEFAULT_MASTER_BUDGET, ...budgetOverrides }
    : DEFAULT_MASTER_BUDGET;

  const order = Array.from({ length: rawActions.length }, (_, i) => i).sort((a, b) => {
    const d = clippedQValues[b] - clippedQValues[a];
    return d !== 0 ? d : rawQValues[b] - rawQValues[a];
  });
  const bestIdx = order[0] ?? 0;

  if (state.landlordSeat === null || !isDouZeroReady() || rawActions.length < 2) {
    return {
      chosenIdx: bestIdx,
      usedNeuralSearch: false,
      neuralSearchOverrodePrior: false,
    };
  }

  const hand = state.hands[seat];
  const totalCards = state.hands[0].length + state.hands[1].length + state.hands[2].length;
  const bestQ = clippedQValues[bestIdx];
  const secondQ = order.length > 1 ? clippedQValues[order[1]] : bestQ - 2;

  const role = getDouZeroRole(seat, state.landlordSeat);
  const objective = getLoadedDouZeroModel(role)?.objective ?? 'WP';
  const initBombs = state.bombCount + state.rocketCount;
  const initMult = objective === 'ADP' ? Math.pow(2, Math.max(0, Math.min(8, initBombs))) : 1;

  // Calibrated win-advantage gating in [-1, 1] so ADP expected-stake scale does not false-trigger search
  const bestWinVal = douZeroQToWinValue(rawQValues[bestIdx], objective, initBombs);
  const secondWinVal =
    order.length > 1 ? douZeroQToWinValue(rawQValues[order[1]], objective, initBombs) : -1;
  const isSaturatedLoss = bestWinVal <= -0.85 && totalCards <= 34;
  const isSaturatedWin = bestWinVal >= 0.85 && secondWinVal >= 0.85 && totalCards <= 34;
  const isSaturated = isSaturatedLoss || isSaturatedWin;
  const isEndgame = (hand.length <= 7 && totalCards <= 34) || totalCards <= 20;

  if (budgetCfg.onlyWhenSaturated ? !isSaturated : !isEndgame && !isSaturated) {
    return {
      chosenIdx: bestIdx,
      usedNeuralSearch: false,
      neuralSearchOverrodePrior: false,
    };
  }

  const poolMargin = 0.38 * initMult;
  const clearLeaderGap = 0.65 * initMult;
  const pool = order.filter(
    (idx, rank) => rank < 4 && (rank < 2 || clippedQValues[idx] >= bestQ - poolMargin),
  );
  if (pool.length <= 1 || (!isSaturated && bestQ - secondQ > clearLeaderGap && totalCards > 20)) {
    return {
      chosenIdx: bestIdx,
      usedNeuralSearch: false,
      neuralSearchOverrodePrior: false,
    };
  }

  const t0 = performance.now();
  const deadlineMs = t0 + budgetCfg.hardCapMs;
  const nodeBudget = { nodes: 0, maxNodes: budgetCfg.maxNodes };
  const worlds = sampleBeliefHands(state, seat, budgetCfg.sampleCount, rng);

  const worldUtils: number[][] = pool.map(() => []);
  const worldWins: number[][] = pool.map(() => []);
  const worldPlies: number[][] = pool.map(() => []);
  let completed = 0;

  for (let w = 0; w < worlds.length; w++) {
    if (
      w >= budgetCfg.minSamples &&
      (performance.now() - t0 >= budgetCfg.budgetMs || nodeBudget.nodes >= nodeBudget.maxNodes)
    ) {
      break;
    }
    if (
      w >= 1 &&
      (performance.now() >= deadlineMs || nodeBudget.nodes >= nodeBudget.maxNodes)
    ) {
      break;
    }

    const wHands = worlds[w];
    const wState: GameState = {
      ...state,
      hands: [[...wHands[0]], [...wHands[1]], [...wHands[2]]],
    };

    let rowCompleted = true;
    const rowUtils = new Array<number>(pool.length);
    const rowWins = new Array<number>(pool.length);
    const rowPlies = new Array<number>(pool.length);

    for (let c = 0; c < pool.length; c++) {
      if (
        w >= 1 &&
        (performance.now() >= deadlineMs || nodeBudget.nodes >= nodeBudget.maxNodes)
      ) {
        rowCompleted = false;
        break;
      }
      const a = rawActions[pool[c]];
      const after = a.isPass
        ? applyPassTurn(wState, seat)
        : applyPlayCards(wState, seat, a.cards);
      const outcome = evalDeterminizedWorld(
        after,
        seat,
        initBombs,
        budgetCfg.maxDecisionPlies,
        deadlineMs,
        nodeBudget,
      );
      rowUtils[c] = outcome.utility;
      rowWins[c] = outcome.winProb;
      rowPlies[c] = outcome.plies;
    }

    if (!rowCompleted) {
      break;
    }

    for (let c = 0; c < pool.length; c++) {
      worldUtils[c].push(rowUtils[c]);
      worldWins[c].push(rowWins[c]);
      worldPlies[c].push(rowPlies[c]);
    }
    completed += 1;
  }

  if (completed < budgetCfg.minCompleted) {
    return {
      chosenIdx: bestIdx,
      usedNeuralSearch: false,
      neuralSearchOverrodePrior: false,
    };
  }

  const tailN = Math.max(1, Math.floor(completed * 0.25));
  const riskScores = new Array<number>(pool.length);
  const meanUtils = new Array<number>(pool.length);
  const meanWinProbs = new Array<number>(pool.length);
  const cvarWinProbs = new Array<number>(pool.length);
  const avgPliesArr = new Array<number>(pool.length);

  for (let c = 0; c < pool.length; c++) {
    const sortedU = [...worldUtils[c]].sort((x, y) => x - y);
    let sumU = 0;
    for (let i = 0; i < sortedU.length; i++) sumU += sortedU[i];
    const meanU = sumU / sortedU.length;
    let tailSumU = 0;
    for (let i = 0; i < tailN; i++) tailSumU += sortedU[i];
    const cvarU = tailSumU / tailN;

    meanUtils[c] = meanU;
    riskScores[c] = 0.8 * meanU + 0.2 * cvarU;

    const sortedW = [...worldWins[c]].sort((x, y) => x - y);
    let sumW = 0;
    for (let i = 0; i < sortedW.length; i++) sumW += sortedW[i];
    meanWinProbs[c] = sumW / sortedW.length;
    let tailSumW = 0;
    for (let i = 0; i < tailN; i++) tailSumW += sortedW[i];
    cvarWinProbs[c] = tailSumW / tailN;

    let sumP = 0;
    for (let i = 0; i < worldPlies[c].length; i++) sumP += worldPlies[c][i];
    avgPliesArr[c] = sumP / worldPlies[c].length;
  }

  const baseRisk = riskScores[0];
  let chosenPoolPos = 0;
  let bestAdv = 0;

  for (let c = 1; c < pool.length; c++) {
    const riskDiff = riskScores[c] - baseRisk;
    if (riskDiff <= 0) continue;

    let sumD = 0;
    let minD = Infinity;
    const diffs = new Array<number>(completed);
    for (let w = 0; w < completed; w++) {
      const d = worldUtils[c][w] - worldUtils[0][w];
      diffs[w] = d;
      sumD += d;
      if (d < minD) minD = d;
    }
    const meanD = sumD / completed;
    let varD = 0;
    for (let w = 0; w < completed; w++) {
      const err = diffs[w] - meanD;
      varD += err * err;
    }
    const seD = completed > 1 ? Math.sqrt(varD / (completed * (completed - 1))) : 0;

    const strictDom = minD >= -1e-9 && meanD > 0;
    const lcbMean = meanD - 1.0 * seD;
    const lcbRisk = riskDiff - 1.0 * seD;
    const adv = strictDom
      ? riskDiff
      : lcbMean > 0 && lcbRisk > 0
        ? Math.min(lcbMean, lcbRisk)
        : 0;

    if (adv > bestAdv) {
      bestAdv = adv;
      chosenPoolPos = c;
    }
  }

  const pickIdx = pool[chosenPoolPos];
  const searchCandidateStats: NeuralSearchCandidateStat[] = pool.map((actionIdx, c) => ({
    actionIdx,
    meanWinProb: meanWinProbs[c],
    meanUtility: meanUtils[c],
  }));
  return {
    chosenIdx: pickIdx,
    usedNeuralSearch: true,
    neuralSearchOverrodePrior: pickIdx !== bestIdx,
    searchMeanWinProb: meanWinProbs[chosenPoolPos],
    searchCvarWinProb: cvarWinProbs[chosenPoolPos],
    searchMeanUtility: meanUtils[chosenPoolPos],
    searchAvgPlies: avgPliesArr[chosenPoolPos],
    searchCandidateStats,
  };
}
