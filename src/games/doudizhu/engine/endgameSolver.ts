import { Card, GameState, HandPattern, Rank, Seat } from './types';
import { analyzeHand, findBeatingPlays } from './rules';
import { ExternalCardCounts, isEffectiveBossPattern } from './cardCounter';
import { nextSeat } from './gameLoop';
import { AIMoveDecision, SimState } from './evaluator';

type TTFlag = 'EXACT' | 'LOWER' | 'UPPER';

interface TTEntry {
  val: number;
  flag: TTFlag;
  depthRemaining: number;
}

const MAX_ALPHA_BETA_DEPTH = 34;

function getSimKey(sim: SimState): string {
  const lp = sim.lastPlay
    ? `${sim.lastPlay.seat}:${sim.lastPlay.pattern.type}:${sim.lastPlay.pattern.mainRank}:${sim.lastPlay.pattern.chainLength}:${sim.lastPlay.pattern.length}`
    : 'F';
  const h0 = sim.hands[0].map((c) => c.rank).join(',');
  const h1 = sim.hands[1].map((c) => c.rank).join(',');
  const h2 = sim.hands[2].map((c) => c.rank).join(',');
  return `${sim.turn}|${lp}|${sim.passCount}|${h0}/${h1}/${h2}`;
}

function buildExactOpponentCounts(sim: SimState): {
  oppCounts: ExternalCardCounts;
  maxOppCards: number;
} {
  const oppCounts = {
    [Rank.THREE]: 0,
    [Rank.FOUR]: 0,
    [Rank.FIVE]: 0,
    [Rank.SIX]: 0,
    [Rank.SEVEN]: 0,
    [Rank.EIGHT]: 0,
    [Rank.NINE]: 0,
    [Rank.TEN]: 0,
    [Rank.JACK]: 0,
    [Rank.QUEEN]: 0,
    [Rank.KING]: 0,
    [Rank.ACE]: 0,
    [Rank.TWO]: 0,
    [Rank.SMALL_JOKER]: 0,
    [Rank.BIG_JOKER]: 0,
  } as ExternalCardCounts;

  let maxOppCards = 0;
  const turnIsLandlord = sim.turn === sim.landlord;
  for (const s of [0, 1, 2] as Seat[]) {
    if (s === sim.turn) continue;
    const isOpp = turnIsLandlord ? s !== sim.landlord : s === sim.landlord;
    if (!isOpp) continue;
    const h = sim.hands[s];
    if (h.length > maxOppCards) maxOppCards = h.length;
    for (const c of h) {
      oppCounts[c.rank] += 1;
    }
  }

  return { oppCounts, maxOppCards };
}

function orderEndgameMoves(hand: Card[], prev: HandPattern | null): HandPattern[] {
  const moves = findBeatingPlays(hand, prev);
  return moves.sort((a, b) => {
    if (a.cards.length === hand.length) return -1;
    if (b.cards.length === hand.length) return 1;
    const aBomb = a.type === 'BOMB' || a.type === 'ROCKET' ? 1 : 0;
    const bBomb = b.type === 'BOMB' || b.type === 'ROCKET' ? 1 : 0;
    if (aBomb !== bBomb) return aBomb - bBomb;
    if (b.cards.length !== a.cards.length) return b.cards.length - a.cards.length;
    return b.mainRank - a.mainRank;
  });
}

function isForcedTwoTurnBossLock(
  hand: Card[],
  move: HandPattern,
  oppCounts: ExternalCardCounts,
  maxOppCards: number,
): boolean {
  if (!isEffectiveBossPattern(move, oppCounts, maxOppCards)) return false;
  const playedIds = new Set(move.cards.map((c) => c.id));
  const rem = hand.filter((c) => !playedIds.has(c.id));
  return rem.length === 0 || analyzeHand(rem).type !== 'INVALID';
}

/**
 * Exact Alpha-Beta Endgame Solver with bound-aware Transposition Table and Boss-Lock pruning.
 * Landlord maximizes (+1 = proven landlord win), Farmers minimize (-1 = proven farmer win).
 * Protected by strict node & wall-clock budgets so UI/worker remains instantaneous.
 */
export function solveEndgameAlphaBeta(
  state: GameState,
  seat: Seat,
  maxNodes = 12000,
  maxTimeMs = 150,
  maxHandLimit = 10,
): AIMoveDecision | null {
  if (state.landlordSeat === null || state.phase !== 'PLAYING') return null;

  const landlord = state.landlordSeat;
  const maxHand = Math.max(state.hands[0].length, state.hands[1].length, state.hands[2].length);
  const totalCards = state.hands[0].length + state.hands[1].length + state.hands[2].length;
  if (maxHand > maxHandLimit || totalCards > 24) return null;

  const startTime = Date.now();
  let nodes = 0;
  let aborted = false;
  const tt = new Map<string, TTEntry>();

  const rootSim: SimState = {
    hands: [[...state.hands[0]], [...state.hands[1]], [...state.hands[2]]],
    turn: seat,
    lastPlay: state.lastPlay,
    passCount: state.passCount,
    landlord,
  };

  const alphabeta = (sim: SimState, alpha: number, beta: number, depth: number): number => {
    nodes++;
    if ((nodes & 255) === 0 && (nodes >= maxNodes || Date.now() - startTime >= maxTimeMs)) {
      aborted = true;
      return 0;
    }
    if (nodes >= maxNodes) {
      aborted = true;
      return 0;
    }

    if (sim.hands[sim.landlord].length === 0) return 1;
    const f1 = nextSeat(sim.landlord);
    const f2 = nextSeat(f1);
    if (sim.hands[f1].length === 0 || sim.hands[f2].length === 0) return -1;

    const depthRemaining = MAX_ALPHA_BETA_DEPTH - depth;
    if (depthRemaining <= 0) return 0;

    const alphaOrig = alpha;
    const betaOrig = beta;
    const key = getSimKey(sim);
    const cached = tt.get(key);
    if (cached && cached.depthRemaining >= depthRemaining) {
      if (cached.flag === 'EXACT') return cached.val;
      if (cached.flag === 'LOWER') alpha = Math.max(alpha, cached.val);
      else beta = Math.min(beta, cached.val);
      if (alpha >= beta) return cached.val;
    }

    const hand = sim.hands[sim.turn];
    const isMax = sim.turn === sim.landlord;
    const winVal = isMax ? 1 : -1;
    const moves = orderEndgameMoves(hand, sim.lastPlay?.pattern ?? null);

    // Quick 1-ply win check
    if (moves.length > 0 && moves[0].cards.length === hand.length) {
      tt.set(key, { val: winVal, flag: 'EXACT', depthRemaining });
      return winVal;
    }

    // 2-ply boss-lock check: unbeatable boss move followed by a single-turn remaining hand
    if (moves.length > 0) {
      const { oppCounts, maxOppCards } = buildExactOpponentCounts(sim);
      for (const m of moves) {
        if (isForcedTwoTurnBossLock(hand, m, oppCounts, maxOppCards)) {
          tt.set(key, { val: winVal, flag: 'EXACT', depthRemaining });
          return winVal;
        }
      }
    }

    let best = isMax ? -2 : 2;

    for (const move of moves) {
      const playedIds = new Set(move.cards.map((c) => c.id));
      const nextHands: [Card[], Card[], Card[]] = [
        sim.turn === 0 ? hand.filter((c) => !playedIds.has(c.id)) : sim.hands[0],
        sim.turn === 1 ? hand.filter((c) => !playedIds.has(c.id)) : sim.hands[1],
        sim.turn === 2 ? hand.filter((c) => !playedIds.has(c.id)) : sim.hands[2],
      ];

      const val = alphabeta(
        {
          hands: nextHands,
          turn: nextSeat(sim.turn),
          lastPlay: { seat: sim.turn, pattern: move },
          passCount: 0,
          landlord: sim.landlord,
        },
        alpha,
        beta,
        depth + 1,
      );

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
      const nextPass = sim.passCount + 1;
      const reset = nextPass >= 2;
      const passVal = alphabeta(
        {
          hands: sim.hands,
          turn: nextSeat(sim.turn),
          lastPlay: reset ? null : sim.lastPlay,
          passCount: reset ? 0 : nextPass,
          landlord: sim.landlord,
        },
        alpha,
        beta,
        depth + 1,
      );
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

  const targetWin = seat === landlord ? 1 : -1;
  const rootHand = rootSim.hands[seat];
  const rootMoves = orderEndgameMoves(rootHand, rootSim.lastPlay?.pattern ?? null);

  let bestRootMove: { isPass: boolean; cards: Card[]; pattern: HandPattern | null } | null = null;
  let allResolved = true;

  for (const move of rootMoves) {
    if (move.cards.length === rootHand.length) {
      return {
        isPass: false,
        cards: move.cards,
        pattern: move,
        score: 100000,
        usedEndgameSolver: true,
        solvedOutcome: 'WIN',
      };
    }

    if (!bestRootMove) {
      bestRootMove = { isPass: false, cards: move.cards, pattern: move };
    }

    const playedIds = new Set(move.cards.map((c) => c.id));
    const nextHands: [Card[], Card[], Card[]] = [
      seat === 0 ? rootHand.filter((c) => !playedIds.has(c.id)) : rootSim.hands[0],
      seat === 1 ? rootHand.filter((c) => !playedIds.has(c.id)) : rootSim.hands[1],
      seat === 2 ? rootHand.filter((c) => !playedIds.has(c.id)) : rootSim.hands[2],
    ];

    const val = alphabeta(
      {
        hands: nextHands,
        turn: nextSeat(seat),
        lastPlay: { seat, pattern: move },
        passCount: 0,
        landlord,
      },
      -1,
      1,
      1,
    );

    if (aborted) return null;
    if (val === targetWin) {
      return {
        isPass: false,
        cards: move.cards,
        pattern: move,
        score: 50000,
        usedEndgameSolver: true,
        solvedOutcome: 'WIN',
      };
    }
    if (val !== -targetWin) {
      allResolved = false;
    }
  }

  if (rootSim.lastPlay !== null) {
    if (!bestRootMove) {
      bestRootMove = { isPass: true, cards: [], pattern: null };
    }
    const nextPass = rootSim.passCount + 1;
    const reset = nextPass >= 2;
    const passVal = alphabeta(
      {
        hands: rootSim.hands,
        turn: nextSeat(seat),
        lastPlay: reset ? null : rootSim.lastPlay,
        passCount: reset ? 0 : nextPass,
        landlord,
      },
      -1,
      1,
      1,
    );
    if (!aborted && passVal === targetWin) {
      return {
        isPass: true,
        cards: [],
        pattern: null,
        score: 50000,
        usedEndgameSolver: true,
        solvedOutcome: 'WIN',
      };
    }
    if (aborted || passVal !== -targetWin) {
      allResolved = false;
    }
  }

  if (allResolved && bestRootMove) {
    return {
      ...bestRootMove,
      score: -50000,
      usedEndgameSolver: true,
      solvedOutcome: 'LOSS',
    };
  }

  return null;
}
