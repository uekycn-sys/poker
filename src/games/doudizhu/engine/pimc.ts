import { GameState, Seat } from './types';
import { nextSeat } from './gameLoop';
import { sampleDeterminizedHands } from './determinizer';
import { solveEndgameAlphaBeta } from './endgameSolver';
import {
  AIMoveDecision,
  ScoredCandidate,
  SimState,
  applyMoveToSim,
  evaluateWorldWinProb,
  pickRolloutMove,
} from './evaluator';

export interface SearchProfile {
  sampleCount: number;
  minSamples: number;
  maxCandidates: number;
  scoreWindow: number;
  passWindow: number;
  budgetMs: number;
  priorWeight: number;
  endgameMaxHand: number;
  endgameTotalCards: number;
  endgameNodes: number;
  endgameTimeMs: number;
  midgameRolloutPlies: number;
  endgameRolloutPlies: number;
}

export const SEARCH_PROFILES: Record<'intermediate' | 'master', SearchProfile> = {
  intermediate: {
    sampleCount: 10,
    minSamples: 6,
    maxCandidates: 5,
    scoreWindow: 32,
    passWindow: 38,
    budgetMs: 32,
    priorWeight: 0.75,
    endgameMaxHand: 8,
    endgameTotalCards: 20,
    endgameNodes: 1400,
    endgameTimeMs: 6,
    midgameRolloutPlies: 24,
    endgameRolloutPlies: 24,
  },
  master: {
    sampleCount: 18,
    minSamples: 8,
    maxCandidates: 7,
    scoreWindow: 42,
    passWindow: 48,
    budgetMs: 85,
    priorWeight: 0.55,
    endgameMaxHand: 10,
    endgameTotalCards: 24,
    endgameNodes: 3000,
    endgameTimeMs: 14,
    midgameRolloutPlies: 30,
    endgameRolloutPlies: 30,
  },
};

function selectSearchPool(
  candidates: ScoredCandidate[],
  hasPrevPlay: boolean,
  isEndgame: boolean,
  profile: SearchProfile,
): ScoredCandidate[] {
  const window = isEndgame ? Math.max(profile.scoreWindow, 68) : profile.scoreWindow;
  const topScore = candidates[0].score;
  const competitive = candidates.filter((c) => c.score >= topScore - window);
  const pool = competitive.slice(0, Math.min(profile.maxCandidates, competitive.length));

  if (hasPrevPlay) {
    const passCand = candidates.find((c) => c.isPass);
    if (passCand && !pool.includes(passCand) && passCand.score >= topScore - profile.passWindow) {
      pool.push(passCand);
    }
  }
  return pool;
}

function simulateWorld(
  baseSim: SimState,
  candidate: ScoredCandidate,
  state: GameState,
  seat: Seat,
  isEndgame: boolean,
  profile: SearchProfile,
): number {
  const landlord = baseSim.landlord;
  const myIsLandlord = seat === landlord;
  let sim = applyMoveToSim(baseSim, candidate);

  if (sim.hands[seat].length === 0) {
    return 1.02;
  }

  if (isEndgame) {
    const simState: GameState = {
      ...state,
      phase: 'PLAYING',
      hands: sim.hands,
      currentTurn: sim.turn,
      lastPlay: sim.lastPlay,
      passCount: sim.passCount,
    };
    const solved = solveEndgameAlphaBeta(
      simState,
      sim.turn,
      profile.endgameNodes,
      profile.endgameTimeMs,
      profile.endgameMaxHand,
    );
    if (solved && (solved.solvedOutcome === 'WIN' || solved.solvedOutcome === 'LOSS')) {
      const turnIsMySide = (sim.turn === landlord) === myIsLandlord;
      const won = (solved.solvedOutcome === 'WIN') === turnIsMySide;
      return won ? 1.01 : 0.0;
    }
  }

  const f1 = nextSeat(landlord);
  const f2 = nextSeat(f1);
  const maxPlies = isEndgame ? profile.endgameRolloutPlies : profile.midgameRolloutPlies;

  for (let ply = 0; ply < maxPlies; ply++) {
    if (
      sim.hands[landlord].length === 0 ||
      sim.hands[f1].length === 0 ||
      sim.hands[f2].length === 0
    ) {
      const landlordWon = sim.hands[landlord].length === 0;
      const won = landlordWon === myIsLandlord;
      return won ? 1.0 + 0.02 * (1 - ply / maxPlies) : 0.0;
    }
    const rolloutMove = pickRolloutMove(sim);
    sim = applyMoveToSim(sim, rolloutMove);
  }

  if (
    sim.hands[landlord].length === 0 ||
    sim.hands[f1].length === 0 ||
    sim.hands[f2].length === 0
  ) {
    const landlordWon = sim.hands[landlord].length === 0;
    return landlordWon === myIsLandlord ? 1.0 : 0.0;
  }

  return evaluateWorldWinProb(sim, seat);
}

function hasDecisiveMargin(
  winSums: number[],
  samplesCompleted: number,
  minSamples: number,
): boolean {
  if (samplesCompleted < minSamples || winSums.length < 2) return false;
  let best = -1;
  let second = -1;
  for (const sum of winSums) {
    const avg = sum / samplesCompleted;
    if (avg > best) {
      second = best;
      best = avg;
    } else if (avg > second) {
      second = avg;
    }
  }
  return (best >= 0.96 && best - second >= 0.25) || best <= 0.03;
}

/**
 * Belief-Space Perfect Information Monte Carlo (PIMC) search with full-game
 * tactical rollouts and sampled endgame Alpha-Beta resolution.
 * Never inspects hidden opponent/teammate hands.
 */
export function runPimcSearch(
  state: GameState,
  seat: Seat,
  candidates: ScoredCandidate[],
  difficulty: 'intermediate' | 'master',
  rng: () => number,
): AIMoveDecision {
  const profile = SEARCH_PROFILES[difficulty];
  const landlord = state.landlordSeat ?? 0;
  const prevPattern = state.lastPlay?.pattern ?? null;

  const maxHand = Math.max(state.hands[0].length, state.hands[1].length, state.hands[2].length);
  const totalCards = state.hands[0].length + state.hands[1].length + state.hands[2].length;
  const isEndgame = maxHand <= profile.endgameMaxHand && totalCards <= profile.endgameTotalCards;

  const pool = selectSearchPool(candidates, prevPattern !== null, isEndgame, profile);
  if (pool.length <= 1) {
    return {
      ...candidates[0],
      usedEndgameSolver: false,
    };
  }

  const startTime = Date.now();
  const determinizedHands = sampleDeterminizedHands(state, seat, profile.sampleCount, rng);

  const winSums = new Array<number>(pool.length).fill(0);
  let samplesCompleted = 0;

  for (let sIdx = 0; sIdx < determinizedHands.length; sIdx++) {
    if (sIdx > 0 && Date.now() - startTime >= profile.budgetMs) {
      break;
    }

    const baseSim: SimState = {
      hands: determinizedHands[sIdx],
      turn: seat,
      lastPlay: state.lastPlay,
      passCount: state.passCount,
      landlord,
    };

    const sampleProbs = new Array<number>(pool.length);
    let completedSample = true;

    for (let cIdx = 0; cIdx < pool.length; cIdx++) {
      if (sIdx > 0 && Date.now() - startTime >= profile.budgetMs) {
        completedSample = false;
        break;
      }
      sampleProbs[cIdx] = simulateWorld(baseSim, pool[cIdx], state, seat, isEndgame, profile);
    }

    if (!completedSample) break;

    for (let cIdx = 0; cIdx < pool.length; cIdx++) {
      winSums[cIdx] += sampleProbs[cIdx];
    }
    samplesCompleted += 1;

    if (hasDecisiveMargin(winSums, samplesCompleted, profile.minSamples)) {
      break;
    }
  }

  let bestIdx = 0;
  let bestCombined = -1e9;
  const denom = Math.max(1, samplesCompleted);

  for (let cIdx = 0; cIdx < pool.length; cIdx++) {
    const avgProb = winSums[cIdx] / denom;
    const combined = avgProb * 1000 + pool[cIdx].score * profile.priorWeight;
    if (combined > bestCombined) {
      bestCombined = combined;
      bestIdx = cIdx;
    }
  }

  return {
    ...pool[bestIdx],
    usedEndgameSolver: false,
  };
}
