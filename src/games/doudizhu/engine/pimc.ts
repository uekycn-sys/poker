import { GameState, HandType, Seat } from './types';
import { sampleDeterminizedHands } from './determinizer';
import {
  EndgameTTEntry,
  MidgameTTEntry,
  searchMidgameMinimax,
  solveEndgameFast,
} from './endgameSolver';
import { AIMoveDecision, ScoredCandidate } from './evaluator';
import {
  FastMove,
  PASS_FAST_MOVE,
  applyFastMove,
  createFastState,
  patternToFastMove,
  undoFastMove,
} from './fastEngine';

export interface SearchProfile {
  sampleCount: number;
  minSamples: number;
  maxCandidates: number;
  scoreWindow: number;
  diversityWindow: number;
  budgetMs: number;
  midgameDepth: number;
  midgameMaxNodes: number;
  endgameMaxHand: number;
  endgameTotalCards: number;
  endgameNodes: number;
  endgameTimeMs: number;
  priorTiebreakWeight: number;
}

export const SEARCH_PROFILES: Record<'intermediate' | 'master', SearchProfile> = {
  intermediate: {
    sampleCount: 6,
    minSamples: 4,
    maxCandidates: 5,
    scoreWindow: 30,
    diversityWindow: 32,
    budgetMs: 14,
    midgameDepth: 3,
    midgameMaxNodes: 260,
    endgameMaxHand: 8,
    endgameTotalCards: 20,
    endgameNodes: 2000,
    endgameTimeMs: 5,
    priorTiebreakWeight: 0.45,
  },
  master: {
    sampleCount: 10,
    minSamples: 6,
    maxCandidates: 7,
    scoreWindow: 36,
    diversityWindow: 38,
    budgetMs: 32,
    midgameDepth: 4,
    midgameMaxNodes: 520,
    endgameMaxHand: 10,
    endgameTotalCards: 24,
    endgameNodes: 4500,
    endgameTimeMs: 9,
    priorTiebreakWeight: 0.35,
  },
};

function selectSearchPool(
  candidates: ScoredCandidate[],
  hasPrevPlay: boolean,
  isEndgame: boolean,
  profile: SearchProfile,
): ScoredCandidate[] {
  const topScore = candidates[0].score;
  const window = isEndgame ? Math.max(profile.scoreWindow, 64) : profile.scoreWindow;
  const divWindow = isEndgame ? Math.max(profile.diversityWindow, 80) : profile.diversityWindow;

  const pool: ScoredCandidate[] = [];
  const added = new Set<ScoredCandidate>();

  const addCand = (c: ScoredCandidate) => {
    if (!added.has(c) && pool.length < profile.maxCandidates) {
      added.add(c);
      pool.push(c);
    }
  };

  // 1. Always include top candidates within scoreWindow
  for (const c of candidates) {
    if (c.score >= topScore - window) {
      addCand(c);
    }
    if (pool.length >= profile.maxCandidates) break;
  }

  // 2. Ensure strategic HandType diversity (so Minimax compares e.g. PAIR vs SINGLE vs STRAIGHT vs PASS)
  const seenTypes = new Set<HandType>();
  for (const c of pool) {
    if (c.pattern) seenTypes.add(c.pattern.type);
  }
  for (const c of candidates) {
    if (pool.length >= profile.maxCandidates) break;
    if (c.isPass || !c.pattern) continue;
    if (c.pattern.type === 'FOUR_WITH_TWO_SINGLES' || c.pattern.type === 'FOUR_WITH_TWO_PAIRS') {
      continue;
    }
    if (c.score < topScore - divWindow) break;
    if (!seenTypes.has(c.pattern.type)) {
      seenTypes.add(c.pattern.type);
      addCand(c);
    }
  }

  // 3. Always include PASS when following if within diversity window
  if (hasPrevPlay) {
    const passCand = candidates.find((c) => c.isPass);
    if (passCand && !added.has(passCand) && passCand.score >= topScore - divWindow) {
      if (pool.length < profile.maxCandidates) {
        addCand(passCand);
      } else {
        pool[pool.length - 1] = passCand;
      }
    }
  }

  return pool;
}

function hasDecisiveMargin(
  worldScores: number[][],
  samplesCompleted: number,
  minSamples: number,
): boolean {
  if (samplesCompleted < minSamples || worldScores.length < 2) return false;
  let best = -1;
  let second = -1;
  for (const arr of worldScores) {
    let sum = 0;
    for (let i = 0; i < samplesCompleted; i++) sum += arr[i];
    const avg = sum / samplesCompleted;
    if (avg > best) {
      second = best;
      best = avg;
    } else if (avg > second) {
      second = avg;
    }
  }
  return (best >= 0.96 && best - second >= 0.28) || best <= 0.03;
}

/**
 * Risk-Aware Belief-Space Minimax (PIMC) over sampled determinized worlds.
 * Combines exact endgame Alpha-Beta, depth-limited midgame Minimax with dynamic
 * opponent-aware value estimation, and CVaR-25 risk-sensitive aggregation.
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
  const myIsLandlord = seat === landlord;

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

  const fastMoves: FastMove[] = pool.map((c) =>
    c.isPass || !c.pattern ? PASS_FAST_MOVE : patternToFastMove(c.pattern),
  );

  const startTime = Date.now();
  const determinizedHands = sampleDeterminizedHands(state, seat, profile.sampleCount, rng);

  const worldScores: number[][] = Array.from({ length: pool.length }, () => []);
  let samplesCompleted = 0;

  const midDepth =
    totalCards <= 32 ? Math.min(6, profile.midgameDepth + 1) : profile.midgameDepth;

  for (let sIdx = 0; sIdx < determinizedHands.length; sIdx++) {
    if (sIdx > 0 && Date.now() - startTime >= profile.budgetMs) {
      break;
    }

    const fastSim = createFastState(
      determinizedHands[sIdx],
      seat,
      state.lastPlay,
      state.passCount,
      landlord,
    );
    const endTT = isEndgame ? new Map<bigint, EndgameTTEntry>() : undefined;
    const midTT = new Map<bigint, MidgameTTEntry>();

    const sampleProbs = new Array<number>(pool.length);
    let completedSample = true;

    for (let cIdx = 0; cIdx < pool.length; cIdx++) {
      if (sIdx > 0 && Date.now() - startTime >= profile.budgetMs) {
        completedSample = false;
        break;
      }

      const move = fastMoves[cIdx];
      const undo = applyFastMove(fastSim, move);

      let prob: number;
      if (fastSim.lens[seat] === 0) {
        prob = 1.0;
      } else if (isEndgame) {
        const solved = solveEndgameFast(fastSim, profile.endgameNodes, profile.endgameTimeMs, endTT);
        if (solved.outcome !== 0) {
          prob = (solved.outcome === 1) === myIsLandlord ? 1.0 : 0.0;
        } else {
          const v = searchMidgameMinimax(fastSim, 4, profile.midgameMaxNodes, profile.endgameTimeMs, midTT);
          prob = (myIsLandlord ? v + 1 : 1 - v) * 0.5;
        }
      } else {
        const v = searchMidgameMinimax(fastSim, midDepth, profile.midgameMaxNodes, 10, midTT);
        prob = (myIsLandlord ? v + 1 : 1 - v) * 0.5;
      }

      undoFastMove(fastSim, move, undo);
      sampleProbs[cIdx] = prob;
    }

    if (!completedSample) break;

    for (let cIdx = 0; cIdx < pool.length; cIdx++) {
      worldScores[cIdx].push(sampleProbs[cIdx]);
    }
    samplesCompleted += 1;

    if (hasDecisiveMargin(worldScores, samplesCompleted, profile.minSamples)) {
      break;
    }
  }

  let bestIdx = 0;
  let bestCombined = -1e9;
  const tailCount = Math.max(1, Math.floor(samplesCompleted * 0.25));

  for (let cIdx = 0; cIdx < pool.length; cIdx++) {
    const scores = worldScores[cIdx];
    const sorted = [...scores].sort((a, b) => a - b);
    let sum = 0;
    for (const v of sorted) sum += v;
    const mean = sum / Math.max(1, sorted.length);

    let tailSum = 0;
    for (let i = 0; i < Math.min(tailCount, sorted.length); i++) {
      tailSum += sorted[i];
    }
    const cvar25 = tailSum / Math.max(1, Math.min(tailCount, sorted.length));

    const riskAdjusted = 0.82 * mean + 0.18 * cvar25;
    const combined = riskAdjusted * 1000 + pool[cIdx].score * profile.priorTiebreakWeight;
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
