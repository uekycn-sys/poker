import { Card, HandPattern, HandType, Rank, Seat } from './types';
import { sortCardsByRank } from './deck';
import { nextSeat } from './gameLoop';

export interface FastLastPlay {
  seat: Seat;
  type: HandType;
  mainRank: Rank;
  chainLength: number;
  length: number;
}

export interface FastMove {
  isPass: boolean;
  type: HandType;
  mainRank: Rank;
  chainLength: number;
  length: number;
  /** Flat pairs `[rank, count, rank, count, ...]`. Empty for PASS. */
  deltas: number[];
}

export interface FastState {
  hands: [Uint8Array, Uint8Array, Uint8Array];
  lens: [number, number, number];
  turn: Seat;
  lastPlay: FastLastPlay | null;
  passCount: number;
  landlord: Seat;
}

export interface FastUndo {
  prevTurn: Seat;
  prevLastPlay: FastLastPlay | null;
  prevPassCount: number;
}

export const PASS_FAST_MOVE: FastMove = {
  isPass: true,
  type: 'INVALID',
  mainRank: Rank.THREE,
  chainLength: 0,
  length: 0,
  deltas: [],
};

const TYPE_INDEX: Record<HandType, number> = {
  INVALID: 0,
  SINGLE: 1,
  PAIR: 2,
  TRIPLE: 3,
  TRIPLE_WITH_SINGLE: 4,
  TRIPLE_WITH_PAIR: 5,
  STRAIGHT: 6,
  PAIR_STRAIGHT: 7,
  AIRPLANE: 8,
  AIRPLANE_WITH_SINGLES: 9,
  AIRPLANE_WITH_PAIRS: 10,
  FOUR_WITH_TWO_SINGLES: 11,
  FOUR_WITH_TWO_PAIRS: 12,
  BOMB: 13,
  ROCKET: 14,
};

// Deterministic 64-bit Zobrist table generator (SplitMix64)
let zobristSeed = 0x9e3779b97f4a7c15n;
function nextZobrist64(): bigint {
  zobristSeed = (zobristSeed + 0x9e3779b97f4a7c15n) & 0xffffffffffffffffn;
  let z = zobristSeed;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & 0xffffffffffffffffn;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & 0xffffffffffffffffn;
  return (z ^ (z >> 31n)) & 0xffffffffffffffffn;
}

const Z_CARD: bigint[][][] = Array.from({ length: 3 }, () =>
  Array.from({ length: 18 }, () => Array.from({ length: 5 }, () => nextZobrist64())),
);
const Z_TURN: bigint[] = [nextZobrist64(), nextZobrist64(), nextZobrist64()];
const Z_PASS: bigint[] = [nextZobrist64(), nextZobrist64(), nextZobrist64()];
const Z_LAST_NONE: bigint = nextZobrist64();
const Z_LAST_SEAT: bigint[] = [nextZobrist64(), nextZobrist64(), nextZobrist64()];
const Z_LAST_TYPE: bigint[] = Array.from({ length: 15 }, () => nextZobrist64());
const Z_LAST_RANK: bigint[] = Array.from({ length: 18 }, () => nextZobrist64());
const Z_LAST_CHAIN: bigint[] = Array.from({ length: 14 }, () => nextZobrist64());
const Z_LAST_LEN: bigint[] = Array.from({ length: 22 }, () => nextZobrist64());

export function computeFastHash(sim: FastState): bigint {
  let h = Z_TURN[sim.turn] ^ Z_PASS[sim.passCount];
  for (let s = 0; s < 3; s++) {
    const hand = sim.hands[s];
    const zSeat = Z_CARD[s];
    for (let r = Rank.THREE; r <= Rank.BIG_JOKER; r++) {
      const c = hand[r];
      if (c > 0) h ^= zSeat[r][c];
    }
  }
  if (sim.lastPlay === null) {
    h ^= Z_LAST_NONE;
  } else {
    h ^=
      Z_LAST_SEAT[sim.lastPlay.seat] ^
      Z_LAST_TYPE[TYPE_INDEX[sim.lastPlay.type]] ^
      Z_LAST_RANK[sim.lastPlay.mainRank] ^
      Z_LAST_CHAIN[Math.min(13, sim.lastPlay.chainLength)] ^
      Z_LAST_LEN[Math.min(21, sim.lastPlay.length)];
  }
  return h;
}

export function cardsToCounts(cards: Card[]): Uint8Array {
  const counts = new Uint8Array(18);
  for (const c of cards) {
    counts[c.rank] += 1;
  }
  return counts;
}

export function createFastState(
  hands: [Card[], Card[], Card[]],
  turn: Seat,
  lastPlay: { seat: Seat; pattern: HandPattern } | null,
  passCount: number,
  landlord: Seat,
): FastState {
  return {
    hands: [cardsToCounts(hands[0]), cardsToCounts(hands[1]), cardsToCounts(hands[2])],
    lens: [hands[0].length, hands[1].length, hands[2].length],
    turn,
    lastPlay: lastPlay
      ? {
          seat: lastPlay.seat,
          type: lastPlay.pattern.type,
          mainRank: lastPlay.pattern.mainRank,
          chainLength: lastPlay.pattern.chainLength,
          length: lastPlay.pattern.length,
        }
      : null,
    passCount,
    landlord,
  };
}

export function patternToFastMove(pattern: HandPattern): FastMove {
  const counts = cardsToCounts(pattern.cards);
  const deltas: number[] = [];
  for (let r = Rank.THREE; r <= Rank.BIG_JOKER; r++) {
    if (counts[r] > 0) {
      deltas.push(r, counts[r]);
    }
  }
  return {
    isPass: false,
    type: pattern.type,
    mainRank: pattern.mainRank,
    chainLength: pattern.chainLength,
    length: pattern.length,
    deltas,
  };
}

export function fastMoveToCards(move: FastMove, hand: Card[]): Card[] {
  if (move.isPass) return [];
  const pool = sortCardsByRank(hand);
  const used = new Set<string>();
  const picked: Card[] = [];
  for (let i = 0; i < move.deltas.length; i += 2) {
    const rank = move.deltas[i] as Rank;
    let need = move.deltas[i + 1];
    for (const c of pool) {
      if (need === 0) break;
      if (c.rank === rank && !used.has(c.id)) {
        used.add(c.id);
        picked.push(c);
        need--;
      }
    }
  }
  return picked;
}

export function applyFastMove(sim: FastState, move: FastMove): FastUndo {
  const undo: FastUndo = {
    prevTurn: sim.turn,
    prevLastPlay: sim.lastPlay,
    prevPassCount: sim.passCount,
  };

  if (move.isPass) {
    const nextPass = sim.passCount + 1;
    if (nextPass >= 2) {
      sim.lastPlay = null;
      sim.passCount = 0;
    } else {
      sim.passCount = nextPass;
    }
    sim.turn = nextSeat(sim.turn);
    return undo;
  }

  const hand = sim.hands[sim.turn];
  const d = move.deltas;
  for (let i = 0; i < d.length; i += 2) {
    hand[d[i]] -= d[i + 1];
  }
  sim.lens[sim.turn] -= move.length;
  sim.lastPlay = {
    seat: sim.turn,
    type: move.type,
    mainRank: move.mainRank,
    chainLength: move.chainLength,
    length: move.length,
  };
  sim.passCount = 0;
  sim.turn = nextSeat(sim.turn);
  return undo;
}

export function undoFastMove(sim: FastState, move: FastMove, undo: FastUndo): void {
  sim.turn = undo.prevTurn;
  sim.lastPlay = undo.prevLastPlay;
  sim.passCount = undo.prevPassCount;

  if (!move.isPass) {
    const hand = sim.hands[undo.prevTurn];
    const d = move.deltas;
    for (let i = 0; i < d.length; i += 2) {
      hand[d[i]] += d[i + 1];
    }
    sim.lens[undo.prevTurn] += move.length;
  }
}

function getChainCriticalMask(rem: Uint8Array): Uint8Array {
  const crit = new Uint8Array(18);
  let r: number = Rank.THREE;
  while (r <= Rank.ACE) {
    if (rem[r] >= 1) {
      let end: number = r;
      while (end + 1 <= Rank.ACE && rem[end + 1] >= 1) end++;
      if (end - r + 1 >= 5) {
        for (let k = r; k <= end; k++) {
          if (rem[k] === 1) crit[k] = 1;
        }
      }
      r = end + 1;
    } else {
      r++;
    }
  }
  r = Rank.THREE;
  while (r <= Rank.ACE) {
    if (rem[r] >= 2) {
      let end: number = r;
      while (end + 1 <= Rank.ACE && rem[end + 1] >= 2) end++;
      if (end - r + 1 >= 3) {
        for (let k = r; k <= end; k++) {
          if (rem[k] <= 2) crit[k] = 1;
        }
      }
      r = end + 1;
    } else {
      r++;
    }
  }
  return crit;
}

function buildDeltaSignature(deltas: number[]): string {
  const parts: string[] = [];
  for (let i = 0; i < deltas.length; i += 2) {
    parts.push(`${deltas[i]}x${deltas[i + 1]}`);
  }
  parts.sort();
  return parts.join(',');
}

function appendCombinedDeltas(bodyDeltas: number[], kickerDeltas: number[]): number[] {
  const merged = new Uint8Array(18);
  for (let i = 0; i < bodyDeltas.length; i += 2) merged[bodyDeltas[i]] += bodyDeltas[i + 1];
  for (let i = 0; i < kickerDeltas.length; i += 2) merged[kickerDeltas[i]] += kickerDeltas[i + 1];
  const out: number[] = [];
  for (let r = Rank.THREE; r <= Rank.BIG_JOKER; r++) {
    if (merged[r] > 0) out.push(r, merged[r]);
  }
  return out;
}

function pickSingleKickerDeltaVariants(
  rem: Uint8Array,
  remLen: number,
  k: number,
  forbiddenRank: number,
  includeAll: boolean,
): number[][] {
  if (remLen < k) return [];

  if (remLen === k) {
    if (forbiddenRank > 0 && rem[forbiddenRank] > 0) return [];
    const out: number[] = [];
    for (let r = Rank.THREE; r <= Rank.BIG_JOKER; r++) {
      if (rem[r] > 0) out.push(r, rem[r]);
    }
    return [out];
  }

  const hasRocket = rem[Rank.SMALL_JOKER] > 0 && rem[Rank.BIG_JOKER] > 0;
  const availRanks: number[] = [];
  for (let r = Rank.THREE; r <= Rank.BIG_JOKER; r++) {
    if (r === forbiddenRank || rem[r] === 0) continue;
    availRanks.push(r);
  }
  if (availRanks.length === 0) return [];

  const takeFromRankOrder = (order: number[]): number[] | null => {
    const picked = new Uint8Array(18);
    let need = k;
    for (const r of order) {
      let avail = rem[r];
      if (hasRocket && (r === Rank.SMALL_JOKER || r === Rank.BIG_JOKER)) {
        continue;
      }
      while (avail > 0 && need > 0) {
        picked[r] += 1;
        avail--;
        need--;
      }
      if (need === 0) break;
    }
    if (need > 0 && hasRocket) {
      for (const r of [Rank.SMALL_JOKER, Rank.BIG_JOKER]) {
        if (r !== forbiddenRank && rem[r] > picked[r] && need > 0) {
          picked[r] += 1;
          need--;
        }
      }
    }
    if (need > 0) return null;
    const out: number[] = [];
    for (let r = Rank.THREE; r <= Rank.BIG_JOKER; r++) {
      if (picked[r] > 0) out.push(r, picked[r]);
    }
    return out;
  };

  const variants: number[][] = [];
  const seen = new Set<string>();
  const addVariant = (d: number[] | null) => {
    if (!d) return;
    const sig = buildDeltaSignature(d);
    if (!seen.has(sig)) {
      seen.add(sig);
      variants.push(d);
    }
  };

  if (k === 1 && includeAll) {
    const sorted = [...availRanks].sort((a, b) => {
      const mA = rem[a] === 4 ? 4 : rem[a];
      const mB = rem[b] === 4 ? 4 : rem[b];
      if (mA !== mB) return mA - mB;
      return a - b;
    });
    for (const r of sorted) {
      addVariant([r, 1]);
      if (variants.length >= 6) break;
    }
    return variants;
  }

  const minimalOrder = [...availRanks].sort((a, b) => {
    if (rem[a] !== rem[b]) return rem[a] - rem[b];
    return a - b;
  });
  addVariant(takeFromRankOrder(minimalOrder));

  const crit = getChainCriticalMask(rem);
  const chainSafeOrder = [...availRanks].sort((a, b) => {
    if (crit[a] !== crit[b]) return crit[a] - crit[b];
    if (rem[a] !== rem[b]) return rem[a] - rem[b];
    return a - b;
  });
  addVariant(takeFromRankOrder(chainSafeOrder));

  if (includeAll || variants.length < 2) {
    const highShedOrder = [...availRanks].sort((a, b) => {
      if (rem[a] !== rem[b]) return rem[a] - rem[b];
      const ctrlA = a >= Rank.TWO ? 1 : 0;
      const ctrlB = b >= Rank.TWO ? 1 : 0;
      if (ctrlA !== ctrlB) return ctrlA - ctrlB;
      return b - a;
    });
    addVariant(takeFromRankOrder(highShedOrder));
  }

  return variants;
}

function pickPairKickerDeltaVariants(
  rem: Uint8Array,
  k: number,
  includeAll: boolean,
): number[][] {
  const pairRanks: number[] = [];
  let totalPairs = 0;
  for (let r = Rank.THREE; r <= Rank.TWO; r++) {
    if (rem[r] >= 2) {
      pairRanks.push(r);
      totalPairs += Math.floor(rem[r] / 2);
    }
  }
  if (totalPairs < k) return [];

  const takePairs = (order: number[]): number[] | null => {
    const picked = new Uint8Array(18);
    let need = k;
    for (const r of order) {
      let availPairs = Math.floor(rem[r] / 2);
      while (availPairs > 0 && need > 0) {
        picked[r] += 2;
        availPairs--;
        need--;
      }
      if (need === 0) break;
    }
    if (need > 0) return null;
    const out: number[] = [];
    for (let r = Rank.THREE; r <= Rank.TWO; r++) {
      if (picked[r] > 0) out.push(r, picked[r]);
    }
    return out;
  };

  const variants: number[][] = [];
  const seen = new Set<string>();
  const addVariant = (d: number[] | null) => {
    if (!d) return;
    const sig = buildDeltaSignature(d);
    if (!seen.has(sig)) {
      seen.add(sig);
      variants.push(d);
    }
  };

  const multPrio = (c: number) => (c === 2 ? 0 : c === 3 ? 1 : 2);

  if (k === 1 && includeAll) {
    const sorted = [...pairRanks].sort((a, b) => {
      const mDiff = multPrio(rem[a]) - multPrio(rem[b]);
      return mDiff !== 0 ? mDiff : a - b;
    });
    for (const r of sorted) {
      addVariant([r, 2]);
      if (variants.length >= 5) break;
    }
    return variants;
  }

  const minimalOrder = [...pairRanks].sort((a, b) => {
    const mDiff = multPrio(rem[a]) - multPrio(rem[b]);
    return mDiff !== 0 ? mDiff : a - b;
  });
  addVariant(takePairs(minimalOrder));

  const crit = getChainCriticalMask(rem);
  const chainSafeOrder = [...pairRanks].sort((a, b) => {
    if (crit[a] !== crit[b]) return crit[a] - crit[b];
    const mDiff = multPrio(rem[a]) - multPrio(rem[b]);
    return mDiff !== 0 ? mDiff : a - b;
  });
  addVariant(takePairs(chainSafeOrder));

  if (includeAll) {
    const highShedOrder = [...pairRanks].sort((a, b) => {
      const mDiff = multPrio(rem[a]) - multPrio(rem[b]);
      if (mDiff !== 0) return mDiff;
      const twoDiff = (a === Rank.TWO ? 1 : 0) - (b === Rank.TWO ? 1 : 0);
      return twoDiff !== 0 ? twoDiff : b - a;
    });
    addVariant(takePairs(highShedOrder));
  }

  return variants;
}

/**
 * Generate all legal beating moves directly from compact rank counts `counts[3..17]`.
 * Zero `Card[]` / `Map` allocations; strictly matches `rules.ts` legality.
 */
export function generateFastMoves(
  counts: Uint8Array,
  len: number,
  lastPlay: FastLastPlay | null,
  includeAllKickerVariants = false,
): FastMove[] {
  if (len === 0) return [];
  if (lastPlay && lastPlay.type === 'ROCKET') return [];

  const moves: FastMove[] = [];

  if (lastPlay === null) {
    for (let r = Rank.THREE; r <= Rank.BIG_JOKER; r++) {
      if (counts[r] >= 1) {
        moves.push({ isPass: false, type: 'SINGLE', mainRank: r as Rank, chainLength: 1, length: 1, deltas: [r, 1] });
      }
    }
    for (let r = Rank.THREE; r <= Rank.TWO; r++) {
      if (counts[r] >= 2) {
        moves.push({ isPass: false, type: 'PAIR', mainRank: r as Rank, chainLength: 1, length: 2, deltas: [r, 2] });
      }
    }
    for (let r = Rank.THREE; r <= Rank.TWO; r++) {
      if (counts[r] < 3) continue;
      counts[r] -= 3;
      const body = [r, 3];
      for (const kd of pickSingleKickerDeltaVariants(counts, len - 3, 1, r, includeAllKickerVariants)) {
        moves.push({
          isPass: false,
          type: 'TRIPLE_WITH_SINGLE',
          mainRank: r as Rank,
          chainLength: 1,
          length: 4,
          deltas: appendCombinedDeltas(body, kd),
        });
      }
      for (const kd of pickPairKickerDeltaVariants(counts, 1, includeAllKickerVariants)) {
        moves.push({
          isPass: false,
          type: 'TRIPLE_WITH_PAIR',
          mainRank: r as Rank,
          chainLength: 1,
          length: 5,
          deltas: appendCombinedDeltas(body, kd),
        });
      }
      counts[r] += 3;
      moves.push({ isPass: false, type: 'TRIPLE', mainRank: r as Rank, chainLength: 1, length: 3, deltas: body });
    }
    for (let start = Rank.THREE; start <= Rank.TEN; start++) {
      const deltas: number[] = [];
      let chainLen = 0;
      while (start + chainLen <= Rank.ACE && counts[start + chainLen] >= 1) {
        deltas.push(start + chainLen, 1);
        chainLen++;
        if (chainLen >= 5) {
          moves.push({
            isPass: false,
            type: 'STRAIGHT',
            mainRank: start as Rank,
            chainLength: chainLen,
            length: chainLen,
            deltas: [...deltas],
          });
        }
      }
    }
    for (let start = Rank.THREE; start <= Rank.QUEEN; start++) {
      const deltas: number[] = [];
      let k = 0;
      while (start + k <= Rank.ACE && counts[start + k] >= 2) {
        deltas.push(start + k, 2);
        k++;
        if (k >= 3) {
          moves.push({
            isPass: false,
            type: 'PAIR_STRAIGHT',
            mainRank: start as Rank,
            chainLength: k,
            length: k * 2,
            deltas: [...deltas],
          });
        }
      }
    }
    for (let start = Rank.THREE; start <= Rank.KING; start++) {
      const body: number[] = [];
      let k = 0;
      while (start + k <= Rank.ACE && counts[start + k] >= 3) {
        body.push(start + k, 3);
        k++;
        if (k >= 2) {
          for (let i = 0; i < k; i++) counts[start + i] -= 3;
          for (const kd of pickSingleKickerDeltaVariants(counts, len - k * 3, k, 0, includeAllKickerVariants)) {
            moves.push({
              isPass: false,
              type: 'AIRPLANE_WITH_SINGLES',
              mainRank: start as Rank,
              chainLength: k,
              length: k * 4,
              deltas: appendCombinedDeltas(body, kd),
            });
          }
          for (const kd of pickPairKickerDeltaVariants(counts, k, includeAllKickerVariants)) {
            moves.push({
              isPass: false,
              type: 'AIRPLANE_WITH_PAIRS',
              mainRank: start as Rank,
              chainLength: k,
              length: k * 5,
              deltas: appendCombinedDeltas(body, kd),
            });
          }
          for (let i = 0; i < k; i++) counts[start + i] += 3;
          moves.push({
            isPass: false,
            type: 'AIRPLANE',
            mainRank: start as Rank,
            chainLength: k,
            length: k * 3,
            deltas: [...body],
          });
        }
      }
    }
    for (let r = Rank.THREE; r <= Rank.TWO; r++) {
      if (counts[r] !== 4) continue;
      counts[r] -= 4;
      const body = [r, 4];
      for (const kd of pickSingleKickerDeltaVariants(counts, len - 4, 2, 0, false)) {
        moves.push({
          isPass: false,
          type: 'FOUR_WITH_TWO_SINGLES',
          mainRank: r as Rank,
          chainLength: 1,
          length: 6,
          deltas: appendCombinedDeltas(body, kd),
        });
        break;
      }
      for (const kd of pickPairKickerDeltaVariants(counts, 2, false)) {
        moves.push({
          isPass: false,
          type: 'FOUR_WITH_TWO_PAIRS',
          mainRank: r as Rank,
          chainLength: 1,
          length: 8,
          deltas: appendCombinedDeltas(body, kd),
        });
        break;
      }
      counts[r] += 4;
    }
  } else {
    const minRank = lastPlay.mainRank;
    const k = lastPlay.chainLength;

    switch (lastPlay.type) {
      case 'SINGLE': {
        for (let r = minRank + 1; r <= Rank.BIG_JOKER; r++) {
          if (counts[r] >= 1) {
            moves.push({ isPass: false, type: 'SINGLE', mainRank: r as Rank, chainLength: 1, length: 1, deltas: [r, 1] });
          }
        }
        break;
      }
      case 'PAIR': {
        for (let r = minRank + 1; r <= Rank.TWO; r++) {
          if (counts[r] >= 2) {
            moves.push({ isPass: false, type: 'PAIR', mainRank: r as Rank, chainLength: 1, length: 2, deltas: [r, 2] });
          }
        }
        break;
      }
      case 'TRIPLE': {
        for (let r = minRank + 1; r <= Rank.TWO; r++) {
          if (counts[r] >= 3) {
            moves.push({ isPass: false, type: 'TRIPLE', mainRank: r as Rank, chainLength: 1, length: 3, deltas: [r, 3] });
          }
        }
        break;
      }
      case 'TRIPLE_WITH_SINGLE': {
        for (let r = minRank + 1; r <= Rank.TWO; r++) {
          if (counts[r] < 3) continue;
          counts[r] -= 3;
          const body = [r, 3];
          for (const kd of pickSingleKickerDeltaVariants(counts, len - 3, 1, r, includeAllKickerVariants)) {
            moves.push({
              isPass: false,
              type: 'TRIPLE_WITH_SINGLE',
              mainRank: r as Rank,
              chainLength: 1,
              length: 4,
              deltas: appendCombinedDeltas(body, kd),
            });
          }
          counts[r] += 3;
        }
        break;
      }
      case 'TRIPLE_WITH_PAIR': {
        for (let r = minRank + 1; r <= Rank.TWO; r++) {
          if (counts[r] < 3) continue;
          counts[r] -= 3;
          const body = [r, 3];
          for (const kd of pickPairKickerDeltaVariants(counts, 1, includeAllKickerVariants)) {
            moves.push({
              isPass: false,
              type: 'TRIPLE_WITH_PAIR',
              mainRank: r as Rank,
              chainLength: 1,
              length: 5,
              deltas: appendCombinedDeltas(body, kd),
            });
          }
          counts[r] += 3;
        }
        break;
      }
      case 'STRAIGHT': {
        for (let start = minRank + 1; start + k - 1 <= Rank.ACE; start++) {
          let ok = true;
          const deltas: number[] = [];
          for (let i = 0; i < k; i++) {
            if (counts[start + i] < 1) {
              ok = false;
              break;
            }
            deltas.push(start + i, 1);
          }
          if (ok) {
            moves.push({ isPass: false, type: 'STRAIGHT', mainRank: start as Rank, chainLength: k, length: k, deltas });
          }
        }
        break;
      }
      case 'PAIR_STRAIGHT': {
        for (let start = minRank + 1; start + k - 1 <= Rank.ACE; start++) {
          let ok = true;
          const deltas: number[] = [];
          for (let i = 0; i < k; i++) {
            if (counts[start + i] < 2) {
              ok = false;
              break;
            }
            deltas.push(start + i, 2);
          }
          if (ok) {
            moves.push({ isPass: false, type: 'PAIR_STRAIGHT', mainRank: start as Rank, chainLength: k, length: k * 2, deltas });
          }
        }
        break;
      }
      case 'AIRPLANE': {
        for (let start = minRank + 1; start + k - 1 <= Rank.ACE; start++) {
          let ok = true;
          const deltas: number[] = [];
          for (let i = 0; i < k; i++) {
            if (counts[start + i] < 3) {
              ok = false;
              break;
            }
            deltas.push(start + i, 3);
          }
          if (ok) {
            moves.push({ isPass: false, type: 'AIRPLANE', mainRank: start as Rank, chainLength: k, length: k * 3, deltas });
          }
        }
        break;
      }
      case 'AIRPLANE_WITH_SINGLES': {
        for (let start = minRank + 1; start + k - 1 <= Rank.ACE; start++) {
          let ok = true;
          const body: number[] = [];
          for (let i = 0; i < k; i++) {
            if (counts[start + i] < 3) {
              ok = false;
              break;
            }
            body.push(start + i, 3);
          }
          if (!ok) continue;
          for (let i = 0; i < k; i++) counts[start + i] -= 3;
          for (const kd of pickSingleKickerDeltaVariants(counts, len - k * 3, k, 0, includeAllKickerVariants)) {
            moves.push({
              isPass: false,
              type: 'AIRPLANE_WITH_SINGLES',
              mainRank: start as Rank,
              chainLength: k,
              length: k * 4,
              deltas: appendCombinedDeltas(body, kd),
            });
          }
          for (let i = 0; i < k; i++) counts[start + i] += 3;
        }
        break;
      }
      case 'AIRPLANE_WITH_PAIRS': {
        for (let start = minRank + 1; start + k - 1 <= Rank.ACE; start++) {
          let ok = true;
          const body: number[] = [];
          for (let i = 0; i < k; i++) {
            if (counts[start + i] < 3) {
              ok = false;
              break;
            }
            body.push(start + i, 3);
          }
          if (!ok) continue;
          for (let i = 0; i < k; i++) counts[start + i] -= 3;
          for (const kd of pickPairKickerDeltaVariants(counts, k, includeAllKickerVariants)) {
            moves.push({
              isPass: false,
              type: 'AIRPLANE_WITH_PAIRS',
              mainRank: start as Rank,
              chainLength: k,
              length: k * 5,
              deltas: appendCombinedDeltas(body, kd),
            });
          }
          for (let i = 0; i < k; i++) counts[start + i] += 3;
        }
        break;
      }
      case 'FOUR_WITH_TWO_SINGLES': {
        for (let r = minRank + 1; r <= Rank.TWO; r++) {
          if (counts[r] !== 4) continue;
          counts[r] -= 4;
          for (const kd of pickSingleKickerDeltaVariants(counts, len - 4, 2, 0, false)) {
            moves.push({
              isPass: false,
              type: 'FOUR_WITH_TWO_SINGLES',
              mainRank: r as Rank,
              chainLength: 1,
              length: 6,
              deltas: appendCombinedDeltas([r, 4], kd),
            });
            break;
          }
          counts[r] += 4;
        }
        break;
      }
      case 'FOUR_WITH_TWO_PAIRS': {
        for (let r = minRank + 1; r <= Rank.TWO; r++) {
          if (counts[r] !== 4) continue;
          counts[r] -= 4;
          for (const kd of pickPairKickerDeltaVariants(counts, 2, false)) {
            moves.push({
              isPass: false,
              type: 'FOUR_WITH_TWO_PAIRS',
              mainRank: r as Rank,
              chainLength: 1,
              length: 8,
              deltas: appendCombinedDeltas([r, 4], kd),
            });
            break;
          }
          counts[r] += 4;
        }
        break;
      }
      case 'BOMB':
      case 'ROCKET':
      case 'INVALID':
        break;
    }
  }

  for (let r = Rank.THREE; r <= Rank.TWO; r++) {
    if (counts[r] === 4 && (!lastPlay || lastPlay.type !== 'BOMB' || r > lastPlay.mainRank)) {
      moves.push({ isPass: false, type: 'BOMB', mainRank: r as Rank, chainLength: 1, length: 4, deltas: [r, 4] });
    }
  }

  if (counts[Rank.SMALL_JOKER] === 1 && counts[Rank.BIG_JOKER] === 1) {
    moves.push({
      isPass: false,
      type: 'ROCKET',
      mainRank: Rank.BIG_JOKER,
      chainLength: 1,
      length: 2,
      deltas: [Rank.SMALL_JOKER, 1, Rank.BIG_JOKER, 1],
    });
  }

  return moves;
}
