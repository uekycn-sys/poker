import { Card, GameState, Rank, Seat } from './types';
import { matchPatternToBeat } from './rules';
import { nextSeat } from './gameLoop';
import { AIMoveDecision } from './evaluator';
import {
  FastMove,
  FastState,
  PASS_FAST_MOVE,
  applyFastMove,
  computeFastHash,
  createFastState,
  fastMoveToCards,
  generateFastMoves,
  undoFastMove,
} from './fastEngine';
import {
  evaluateFastPosition,
  isFastSinglePattern,
  isFastUnbeatableMove,
} from './valueModel';

type TTFlag = 'EXACT' | 'LOWER' | 'UPPER';

export interface EndgameTTEntry {
  val: number;
  flag: TTFlag;
  depthRemaining: number;
}

export interface MidgameTTEntry {
  val: number;
  flag: TTFlag;
  depth: number;
}

const MAX_ENDGAME_DEPTH = 38;

function getExactOpponentSummary(sim: FastState): {
  oppCounts: Uint8Array;
  maxOppCards: number;
  minOppCards: number;
} {
  const oppCounts = new Uint8Array(18);
  let maxOppCards = 0;
  let minOppCards = 99;
  const turnIsLandlord = sim.turn === sim.landlord;

  for (let s = 0; s < 3; s++) {
    if (s === sim.turn) continue;
    const isOpp = turnIsLandlord ? s !== sim.landlord : s === sim.landlord;
    if (!isOpp) continue;
    const len = sim.lens[s];
    if (len > maxOppCards) maxOppCards = len;
    if (len < minOppCards) minOppCards = len;
    const h = sim.hands[s];
    for (let r = Rank.THREE; r <= Rank.BIG_JOKER; r++) {
      oppCounts[r] += h[r];
    }
  }
  return { oppCounts, maxOppCards, minOppCards };
}

function orderEndgameFastMoves(
  sim: FastState,
  includeAllKickerVariants: boolean,
): FastMove[] {
  const hand = sim.hands[sim.turn];
  const len = sim.lens[sim.turn];
  const moves = generateFastMoves(hand, len, sim.lastPlay, includeAllKickerVariants);

  moves.sort((a, b) => {
    if (a.length === len) return -1;
    if (b.length === len) return 1;
    const aBomb = a.type === 'BOMB' || a.type === 'ROCKET' ? 1 : 0;
    const bBomb = b.type === 'BOMB' || b.type === 'ROCKET' ? 1 : 0;
    if (aBomb !== bBomb) return aBomb - bBomb;
    if (b.length !== a.length) return b.length - a.length;
    return b.mainRank - a.mainRank;
  });

  return moves;
}

function movePriorityScore(
  m: FastMove,
  hand: Uint8Array,
  handLen: number,
  isFreeLead: boolean,
  minOppCards: number,
  teammatePlayedLast: boolean,
): number {
  if (m.length === handLen) return 10000;

  let sc = m.length * 4;
  const isBomb = m.type === 'BOMB' || m.type === 'ROCKET';

  if (isBomb) {
    if (isFreeLead) sc -= 85;
    else if (minOppCards <= 2 && !teammatePlayedLast) sc += 32;
    else sc -= 48;
  } else if (m.type === 'FOUR_WITH_TWO_SINGLES' || m.type === 'FOUR_WITH_TWO_PAIRS') {
    sc -= 58;
  }

  // Penalize breaking quads or rocket in non-finishing moves
  if (!isBomb) {
    const d = m.deltas;
    for (let i = 0; i < d.length; i += 2) {
      const r = d[i];
      if (hand[r] === 4) sc -= 36;
      if (
        m.type === 'SINGLE' &&
        (r === Rank.SMALL_JOKER || r === Rank.BIG_JOKER) &&
        hand[Rank.SMALL_JOKER] === 1 &&
        hand[Rank.BIG_JOKER] === 1 &&
        minOppCards > 1
      ) {
        sc -= 40;
      }
    }
  }

  // Penalize high control kickers in non-finishing combo plays
  if (
    m.type === 'TRIPLE_WITH_SINGLE' ||
    m.type === 'TRIPLE_WITH_PAIR' ||
    m.type === 'AIRPLANE_WITH_SINGLES' ||
    m.type === 'AIRPLANE_WITH_PAIRS'
  ) {
    const d = m.deltas;
    for (let i = 0; i < d.length; i += 2) {
      const r = d[i];
      const isBody = r >= m.mainRank && r < m.mainRank + m.chainLength;
      if (!isBody && r >= Rank.TWO) {
        sc -= 38;
      }
    }
  }

  if (isFreeLead) {
    if (!isBomb && m.type !== 'SINGLE' && m.type !== 'PAIR') sc += 6;
    if ((m.type === 'SINGLE' || m.type === 'PAIR') && hand[m.mainRank] > m.length) {
      sc -= 14;
    }
    sc -= (m.mainRank - Rank.THREE) * 0.7;
    if (minOppCards === 1 && m.type === 'SINGLE') {
      sc += m.mainRank >= Rank.KING ? 24 + (m.mainRank - Rank.KING) * 4 : -40;
    }
  } else {
    if (teammatePlayedLast) sc -= 45;
    sc -= (m.mainRank - Rank.THREE) * 0.8;
  }

  return sc;
}

function orderAndPruneMidgameMoves(
  sim: FastState,
  maxBranches: number,
  minOppCards: number,
): FastMove[] {
  const hand = sim.hands[sim.turn];
  const len = sim.lens[sim.turn];
  const isFreeLead = sim.lastPlay === null;
  const teammatePlayedLast =
    sim.lastPlay !== null &&
    sim.turn !== sim.landlord &&
    sim.lastPlay.seat !== sim.landlord;

  const rawMoves = generateFastMoves(hand, len, sim.lastPlay, false);

  const scored: Array<{ move: FastMove; prio: number }> = rawMoves.map((m) => ({
    move: m,
    prio: movePriorityScore(m, hand, len, isFreeLead, minOppCards, teammatePlayedLast),
  }));

  if (!isFreeLead) {
    let passPrio = -2;
    if (teammatePlayedLast) {
      passPrio = sim.passCount === 1 ? 35 : 22;
    } else if (minOppCards <= 2) {
      passPrio = -35;
    }
    scored.push({ move: PASS_FAST_MOVE, prio: passPrio });
  }

  scored.sort((a, b) => b.prio - a.prio);

  if (scored.length <= maxBranches) {
    return scored.map((s) => s.move);
  }

  const out = scored.slice(0, maxBranches).map((s) => s.move);
  if (!isFreeLead && !out.some((m) => m.isPass)) {
    out[out.length - 1] = PASS_FAST_MOVE;
  }
  return out;
}

/**
 * Exact Alpha-Beta Endgame Solver over compact `FastState` with in-place undo and 64-bit Zobrist TT.
 * Returns outcome +1 (Landlord proven win), -1 (Farmer proven win), or 0 (budget exceeded / unknown).
 */
export function solveEndgameFast(
  sim: FastState,
  maxNodes: number,
  maxTimeMs: number,
  sharedTT?: Map<bigint, EndgameTTEntry>,
): { outcome: 1 | -1 | 0; bestMove: FastMove | null; nodes: number } {
  const startTime = Date.now();
  let nodes = 0;
  let aborted = false;
  const tt = sharedTT ?? new Map<bigint, EndgameTTEntry>();
  const f1 = nextSeat(sim.landlord);
  const f2 = nextSeat(f1);

  const alphabeta = (alpha: number, beta: number, depth: number): number => {
    nodes++;
    if ((nodes & 255) === 0 && (nodes >= maxNodes || Date.now() - startTime >= maxTimeMs)) {
      aborted = true;
      return 0;
    }
    if (nodes >= maxNodes) {
      aborted = true;
      return 0;
    }

    if (sim.lens[sim.landlord] === 0) return 1;
    if (sim.lens[f1] === 0 || sim.lens[f2] === 0) return -1;

    const depthRemaining = MAX_ENDGAME_DEPTH - depth;
    if (depthRemaining <= 0) return 0;

    const alphaOrig = alpha;
    const betaOrig = beta;
    const key = computeFastHash(sim);
    const cached = tt.get(key);
    if (cached && cached.depthRemaining >= depthRemaining) {
      if (cached.flag === 'EXACT') return cached.val;
      if (cached.flag === 'LOWER') alpha = Math.max(alpha, cached.val);
      else beta = Math.min(beta, cached.val);
      if (alpha >= beta) return cached.val;
    }

    const len = sim.lens[sim.turn];
    const isMax = sim.turn === sim.landlord;
    const winVal = isMax ? 1 : -1;
    const moves = orderEndgameFastMoves(sim, true);

    if (moves.length > 0 && moves[0].length === len) {
      tt.set(key, { val: winVal, flag: 'EXACT', depthRemaining });
      return winVal;
    }

    if (moves.length > 0) {
      const { oppCounts, maxOppCards } = getExactOpponentSummary(sim);
      for (const m of moves) {
        if (isFastUnbeatableMove(m, oppCounts, maxOppCards)) {
          const undo = applyFastMove(sim, m);
          const actor = undo.prevTurn;
          const oneTurnLeft = isFastSinglePattern(sim.hands[actor], sim.lens[actor]);
          undoFastMove(sim, m, undo);
          if (oneTurnLeft) {
            tt.set(key, { val: winVal, flag: 'EXACT', depthRemaining });
            return winVal;
          }
        }
      }
    }

    let best = isMax ? -2 : 2;

    for (const move of moves) {
      const undo = applyFastMove(sim, move);
      const val = alphabeta(alpha, beta, depth + 1);
      undoFastMove(sim, move, undo);

      if (aborted) return 0;

      if (isMax) {
        if (val > best) best = val;
        if (best > alpha) alpha = best;
        if (best === 1 || alpha >= beta) break;
      } else {
        if (val < best) best = val;
        if (best < beta) beta = best;
        if (best === -1 || alpha >= beta) break;
      }
    }

    if (sim.lastPlay !== null && !(isMax ? best === 1 || alpha >= beta : best === -1 || alpha >= beta)) {
      const undo = applyFastMove(sim, PASS_FAST_MOVE);
      const passVal = alphabeta(alpha, beta, depth + 1);
      undoFastMove(sim, PASS_FAST_MOVE, undo);

      if (aborted) return 0;
      if (isMax) {
        if (passVal > best) best = passVal;
      } else {
        if (passVal < best) best = passVal;
      }
    }

    if (!aborted) {
      let flag: TTFlag = 'EXACT';
      if (best <= alphaOrig) flag = 'UPPER';
      else if (best >= betaOrig) flag = 'LOWER';
      tt.set(key, { val: best, flag, depthRemaining });
    }
    return best;
  };

  const rootTurn = sim.turn;
  const targetWin = rootTurn === sim.landlord ? 1 : -1;
  const rootLen = sim.lens[rootTurn];
  const rootMoves = orderEndgameFastMoves(sim, true);

  let fallbackMove: FastMove | null = rootMoves.length > 0 ? rootMoves[0] : sim.lastPlay ? PASS_FAST_MOVE : null;
  let allResolved = true;

  for (const move of rootMoves) {
    if (move.length === rootLen) {
      return { outcome: targetWin, bestMove: move, nodes };
    }

    const undo = applyFastMove(sim, move);
    const val = alphabeta(-1, 1, 1);
    undoFastMove(sim, move, undo);

    if (aborted) return { outcome: 0, bestMove: null, nodes };
    if (val === targetWin) {
      return { outcome: targetWin, bestMove: move, nodes };
    }
    if (val !== -targetWin) {
      allResolved = false;
    }
  }

  if (sim.lastPlay !== null) {
    const undo = applyFastMove(sim, PASS_FAST_MOVE);
    const passVal = alphabeta(-1, 1, 1);
    undoFastMove(sim, PASS_FAST_MOVE, undo);

    if (!aborted && passVal === targetWin) {
      return { outcome: targetWin, bestMove: PASS_FAST_MOVE, nodes };
    }
    if (aborted || passVal !== -targetWin) {
      allResolved = false;
    }
  }

  if (allResolved && fallbackMove) {
    return { outcome: (-targetWin) as 1 | -1, bestMove: fallbackMove, nodes };
  }

  return { outcome: 0, bestMove: null, nodes };
}

/**
 * Public Alpha-Beta Endgame Solver for open-hand / puzzle / full-Mingpai positions.
 */
export function solveEndgameAlphaBeta(
  state: GameState,
  seat: Seat,
  maxNodes = 25000,
  maxTimeMs = 150,
  maxHandLimit = 11,
): AIMoveDecision | null {
  if (state.landlordSeat === null || state.phase !== 'PLAYING') return null;

  const maxHand = Math.max(state.hands[0].length, state.hands[1].length, state.hands[2].length);
  const totalCards = state.hands[0].length + state.hands[1].length + state.hands[2].length;
  if (maxHand > maxHandLimit || totalCards > 26) return null;

  const sim = createFastState(
    state.hands,
    seat,
    state.lastPlay,
    state.passCount,
    state.landlordSeat,
  );
  const solved = solveEndgameFast(sim, maxNodes, maxTimeMs);
  if (solved.outcome === 0 || !solved.bestMove) return null;

  const targetWin = seat === state.landlordSeat ? 1 : -1;
  const isWin = solved.outcome === targetWin;
  const move = solved.bestMove;

  if (move.isPass) {
    return {
      isPass: true,
      cards: [],
      pattern: null,
      score: isWin ? 50000 : -50000,
      usedEndgameSolver: true,
      solvedOutcome: isWin ? 'WIN' : 'LOSS',
    };
  }

  const cards: Card[] = fastMoveToCards(move, state.hands[seat]);
  const pattern = matchPatternToBeat(cards, state.lastPlay?.pattern ?? null);
  if (!pattern) return null;

  return {
    isPass: false,
    cards,
    pattern,
    score: move.length === state.hands[seat].length ? 100000 : isWin ? 50000 : -50000,
    usedEndgameSolver: true,
    solvedOutcome: isWin ? 'WIN' : 'LOSS',
  };
}

/**
 * Depth-limited Alpha-Beta Minimax with quiescence extension and dynamic evaluation
 * over a sampled `FastState`. Returns Landlord perspective value in [-1, +1].
 */
export function searchMidgameMinimax(
  sim: FastState,
  maxDepth: number,
  maxNodes: number,
  maxTimeMs: number,
  sharedTT: Map<bigint, MidgameTTEntry>,
): number {
  const startTime = Date.now();
  let nodes = 0;
  let aborted = false;
  const f1 = nextSeat(sim.landlord);
  const f2 = nextSeat(f1);

  const alphabeta = (
    depthRemaining: number,
    qDepth: number,
    alpha: number,
    beta: number,
  ): number => {
    nodes++;
    if (sim.lens[sim.landlord] === 0) return 1.0;
    if (sim.lens[f1] === 0 || sim.lens[f2] === 0) return -1.0;

    if ((nodes & 127) === 0 && (nodes >= maxNodes || Date.now() - startTime >= maxTimeMs)) {
      aborted = true;
      return evaluateFastPosition(sim);
    }
    if (nodes >= maxNodes) {
      aborted = true;
      return evaluateFastPosition(sim);
    }

    const inQuiescence = depthRemaining <= 0;
    const minCardCount = Math.min(sim.lens[0], sim.lens[1], sim.lens[2]);
    const shouldExtend =
      inQuiescence &&
      qDepth < 1 &&
      minCardCount <= 2 &&
      sim.lastPlay !== null;

    const effDepth = Math.max(0, depthRemaining);
    const alphaOrig = alpha;
    const betaOrig = beta;
    const key = computeFastHash(sim);
    const cached = sharedTT.get(key);
    if (cached && cached.depth >= effDepth && !inQuiescence) {
      if (cached.flag === 'EXACT') return cached.val;
      if (cached.flag === 'LOWER') alpha = Math.max(alpha, cached.val);
      else beta = Math.min(beta, cached.val);
      if (alpha >= beta) return cached.val;
    }

    if (inQuiescence && !shouldExtend) {
      const leafVal = evaluateFastPosition(sim);
      sharedTT.set(key, { val: leafVal, flag: 'EXACT', depth: 0 });
      return leafVal;
    }

    const isMax = sim.turn === sim.landlord;
    const { oppCounts, maxOppCards, minOppCards } = getExactOpponentSummary(sim);
    const maxBranches = inQuiescence ? 3 : depthRemaining >= 2 ? 5 : 6;
    const moves = orderAndPruneMidgameMoves(sim, maxBranches, minOppCards);
    const handLen = sim.lens[sim.turn];

    if (moves.length > 0 && !moves[0].isPass && moves[0].length === handLen) {
      const winVal = isMax ? 1.0 : -1.0;
      if (!inQuiescence) sharedTT.set(key, { val: winVal, flag: 'EXACT', depth: effDepth });
      return winVal;
    }

    // Immediate 2-turn boss lock check
    for (const m of moves) {
      if (!m.isPass && isFastUnbeatableMove(m, oppCounts, maxOppCards)) {
        const undo = applyFastMove(sim, m);
        const actor = undo.prevTurn;
        const oneTurnLeft = isFastSinglePattern(sim.hands[actor], sim.lens[actor]);
        undoFastMove(sim, m, undo);
        if (oneTurnLeft) {
          const winVal = isMax ? 0.995 : -0.995;
          if (!inQuiescence) sharedTT.set(key, { val: winVal, flag: 'EXACT', depth: effDepth });
          return winVal;
        }
      }
    }

    let best = isMax ? -2.0 : 2.0;
    const nextDepth = inQuiescence ? 0 : depthRemaining - 1;
    const nextQ = inQuiescence ? qDepth + 1 : 0;

    for (const move of moves) {
      const undo = applyFastMove(sim, move);
      const val = alphabeta(nextDepth, nextQ, alpha, beta);
      undoFastMove(sim, move, undo);

      if (isMax) {
        if (val > best) best = val;
        if (best > alpha) alpha = best;
      } else {
        if (val < best) best = val;
        if (best < beta) beta = best;
      }

      if (aborted || alpha >= beta) break;
    }

    if (!aborted && !inQuiescence) {
      let flag: TTFlag = 'EXACT';
      if (best <= alphaOrig) flag = 'UPPER';
      else if (best >= betaOrig) flag = 'LOWER';
      sharedTT.set(key, { val: best, flag, depth: effDepth });
    }

    return best;
  };

  return alphabeta(maxDepth, 0, -1.0, 1.0);
}
