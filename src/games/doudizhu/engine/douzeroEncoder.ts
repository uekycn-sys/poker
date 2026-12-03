import { Card, GameState, Rank, Seat } from './types';
import { nextSeat } from './gameLoop';
import { DouZeroRole } from './douzeroModel';

/**
 * Determine DouZero role for `seat` given `landlordSeat`.
 * Turn order is 0 -> 1 -> 2 -> 0:
 * - landlord_down plays immediately AFTER landlord: `(landlord + 1) % 3`
 * - landlord_up plays immediately BEFORE landlord: `(landlord + 2) % 3`
 */
export function getDouZeroRole(seat: Seat, landlordSeat: Seat): DouZeroRole {
  if (seat === landlordSeat) return 'landlord';
  return seat === nextSeat(landlordSeat) ? 'landlord_down' : 'landlord_up';
}

function rankToColumn(rank: Rank): number {
  if (rank >= Rank.THREE && rank <= Rank.ACE) {
    return rank - Rank.THREE; // 0..11
  }
  if (rank === Rank.TWO) return 12;
  return -1;
}

/**
 * Encode cards into DouZero's 54-dim column-major unary representation:
 * - 13 normal ranks (3..A, 2) × 4 unary bits at `col * 4 + 0..count-1`
 * - index 52: Small Joker
 * - index 53: Big Joker
 */
export function cardsToArray54(cards: readonly Card[]): Float32Array {
  const out = new Float32Array(54);
  if (cards.length === 0) return out;

  const counts = new Uint8Array(13);
  for (let i = 0; i < cards.length; i++) {
    const rank = cards[i].rank;
    if (rank === Rank.SMALL_JOKER) {
      out[52] = 1;
    } else if (rank === Rank.BIG_JOKER) {
      out[53] = 1;
    } else {
      const col = rankToColumn(rank);
      if (col >= 0) counts[col]++;
    }
  }

  for (let col = 0; col < 13; col++) {
    const n = counts[col];
    const base = col * 4;
    if (n >= 1) out[base] = 1;
    if (n >= 2) out[base + 1] = 1;
    if (n >= 3) out[base + 2] = 1;
    if (n >= 4) out[base + 3] = 1;
  }
  return out;
}

/**
 * Same 54-dim encoding as `cardsToArray54`, returning only the sorted active bit indices
 * so dense1's action suffix can skip all zero entries.
 */
export function cardsToActiveBits(cards: readonly Card[]): number[] {
  if (cards.length === 0) return [];
  const counts = new Uint8Array(13);
  let hasSmall = false;
  let hasBig = false;

  for (let i = 0; i < cards.length; i++) {
    const rank = cards[i].rank;
    if (rank === Rank.SMALL_JOKER) {
      hasSmall = true;
    } else if (rank === Rank.BIG_JOKER) {
      hasBig = true;
    } else {
      const col = rankToColumn(rank);
      if (col >= 0) counts[col]++;
    }
  }

  const bits: number[] = [];
  for (let col = 0; col < 13; col++) {
    const n = Math.min(4, counts[col]);
    const base = col * 4;
    for (let k = 0; k < n; k++) {
      bits.push(base + k);
    }
  }
  if (hasSmall) bits.push(52);
  if (hasBig) bits.push(53);
  return bits;
}

function countsToArray54(rankCounts: Int8Array): Float32Array {
  const out = new Float32Array(54);
  for (let r = Rank.THREE; r <= Rank.TWO; r++) {
    const col = rankToColumn(r as Rank);
    const n = rankCounts[r];
    const base = col * 4;
    if (n >= 1) out[base] = 1;
    if (n >= 2) out[base + 1] = 1;
    if (n >= 3) out[base + 2] = 1;
    if (n >= 4) out[base + 3] = 1;
  }
  if (rankCounts[Rank.SMALL_JOKER] > 0) out[52] = 1;
  if (rankCounts[Rank.BIG_JOKER] > 0) out[53] = 1;
  return out;
}

function encodeOneHotLeft(count: number, maxCards: number): Float32Array {
  const out = new Float32Array(maxCards);
  if (count >= 1) {
    const idx = Math.min(count, maxCards) - 1;
    out[idx] = 1;
  }
  return out;
}

function encodeOneHotBomb(bombNum: number): Float32Array {
  const out = new Float32Array(15);
  const idx = Math.max(0, Math.min(14, bombNum));
  out[idx] = 1;
  return out;
}

function concatFloats(parts: Float32Array[], totalLen: number): Float32Array {
  const out = new Float32Array(totalLen);
  let off = 0;
  for (let i = 0; i < parts.length; i++) {
    out.set(parts[i], off);
    off += parts[i].length;
  }
  return out;
}

export interface EncodedDouZeroState {
  role: DouZeroRole;
  z: Float32Array; // [5 * 162 = 810]
  xNoAction: Float32Array; // 319 (landlord) or 430 (farmer)
}

/**
 * Encode `GameState` from `seat`'s perspective in strict alignment with DouZero's `env.py`.
 * When `perfectInfo` is false, opponent hands are inferred purely from `54 - myHand - playedCards`
 * (zero peeking at hidden opponent hands).
 */
export function encodeDouZeroState(
  state: GameState,
  seat: Seat,
  perfectInfo = false,
): EncodedDouZeroState {
  if (state.landlordSeat === null) {
    throw new Error('Cannot encode DouZero state without landlordSeat');
  }
  const landlord = state.landlordSeat;
  const role = getDouZeroRole(seat, landlord);
  const myHand = state.hands[seat];

  // Reconstruct played cards and last move per seat from public moveHistory
  const playedBySeat: [Card[], Card[], Card[]] = [[], [], []];
  const lastMoveBySeat: [Card[], Card[], Card[]] = [[], [], []];

  for (let i = 0; i < state.moveHistory.length; i++) {
    const m = state.moveHistory[i];
    if (m.isPass) {
      lastMoveBySeat[m.seat] = [];
    } else {
      lastMoveBySeat[m.seat] = m.cards;
      for (let k = 0; k < m.cards.length; k++) {
        playedBySeat[m.seat].push(m.cards[k]);
      }
    }
  }

  // Fallback for synthetic states constructed without moveHistory
  if (state.moveHistory.length === 0 && state.lastPlay !== null) {
    lastMoveBySeat[state.lastPlay.seat] = state.lastPlay.pattern.cards;
  }

  // Other hand union (zero peeking unless perfectInfo is true)
  let otherHandArr: Float32Array;
  if (perfectInfo) {
    const combined: Card[] = [];
    for (let s = 0; s < 3; s++) {
      if (s !== seat) {
        const h = state.hands[s];
        for (let k = 0; k < h.length; k++) combined.push(h[k]);
      }
    }
    otherHandArr = cardsToArray54(combined);
  } else if (state.moveHistory.length > 0 || state.hands[0].length + state.hands[1].length + state.hands[2].length === 54) {
    // Exact public complement: 54 - myHand - all played cards
    const remCounts = new Int8Array(18);
    for (let r = Rank.THREE; r <= Rank.TWO; r++) remCounts[r] = 4;
    remCounts[Rank.SMALL_JOKER] = 1;
    remCounts[Rank.BIG_JOKER] = 1;

    for (let k = 0; k < myHand.length; k++) {
      remCounts[myHand[k].rank]--;
    }
    for (let s = 0; s < 3; s++) {
      const p = playedBySeat[s];
      for (let k = 0; k < p.length; k++) {
        remCounts[p[k].rank]--;
      }
    }
    for (let r = Rank.THREE; r <= Rank.BIG_JOKER; r++) {
      if (remCounts[r] < 0) remCounts[r] = 0;
    }
    otherHandArr = countsToArray54(remCounts);
  } else {
    // Synthetic partial-deck unit-test state without moveHistory: use external counts excluding played cards
    const remCounts = new Int8Array(18);
    for (let r = Rank.THREE; r <= Rank.TWO; r++) remCounts[r] = 4;
    remCounts[Rank.SMALL_JOKER] = 1;
    remCounts[Rank.BIG_JOKER] = 1;
    for (let k = 0; k < myHand.length; k++) {
      remCounts[myHand[k].rank]--;
    }
    if (state.lastPlay && state.lastPlay.seat !== seat) {
      for (let k = 0; k < state.lastPlay.pattern.cards.length; k++) {
        remCounts[state.lastPlay.pattern.cards[k].rank]--;
      }
    }
    for (let r = Rank.THREE; r <= Rank.BIG_JOKER; r++) {
      if (remCounts[r] < 0) remCounts[r] = 0;
    }
    otherHandArr = countsToArray54(remCounts);
  }

  // Last non-pass action on table (empty when leading freely)
  const lastActionArr = cardsToArray54(state.lastPlay ? state.lastPlay.pattern.cards : []);

  // Encode z: last 15 moves in moveHistory, left-padded with [], reshaped into 5 * 162
  const z = new Float32Array(5 * 162);
  if (state.moveHistory.length > 0) {
    const startIdx = Math.max(0, state.moveHistory.length - 15);
    const avail = state.moveHistory.length - startIdx;
    const padOffset = 15 - avail;
    for (let i = 0; i < avail; i++) {
      const m = state.moveHistory[startIdx + i];
      if (!m.isPass && m.cards.length > 0) {
        const arr = cardsToArray54(m.cards);
        z.set(arr, (padOffset + i) * 54);
      }
    }
  } else if (state.lastPlay !== null) {
    // Synthetic mid-trick test state
    if (state.passCount === 1) {
      z.set(cardsToArray54(state.lastPlay.pattern.cards), 13 * 54);
    } else {
      z.set(cardsToArray54(state.lastPlay.pattern.cards), 14 * 54);
    }
  }

  const bombNumArr = encodeOneHotBomb(state.bombCount + state.rocketCount);
  const myHandArr = cardsToArray54(myHand);

  if (role === 'landlord') {
    const downSeat = nextSeat(landlord);
    const upSeat = nextSeat(downSeat);

    const xNoAction = concatFloats(
      [
        myHandArr, // 54
        otherHandArr, // 54
        lastActionArr, // 54
        cardsToArray54(playedBySeat[upSeat]), // 54: landlord_up_played
        cardsToArray54(playedBySeat[downSeat]), // 54: landlord_down_played
        encodeOneHotLeft(state.hands[upSeat].length, 17), // 17: landlord_up_cards_left
        encodeOneHotLeft(state.hands[downSeat].length, 17), // 17: landlord_down_cards_left
        bombNumArr, // 15
      ],
      319,
    );
    return { role, z, xNoAction };
  }

  const teammateSeat = nextSeat(landlord) === seat ? nextSeat(seat) : nextSeat(landlord);
  const xNoAction = concatFloats(
    [
      myHandArr, // 54
      otherHandArr, // 54
      cardsToArray54(playedBySeat[landlord]), // 54: landlord_played
      cardsToArray54(playedBySeat[teammateSeat]), // 54: teammate_played
      lastActionArr, // 54: last_action
      cardsToArray54(lastMoveBySeat[landlord]), // 54: last_landlord_action
      cardsToArray54(lastMoveBySeat[teammateSeat]), // 54: last_teammate_action
      encodeOneHotLeft(state.hands[landlord].length, 20), // 20: landlord_cards_left
      encodeOneHotLeft(state.hands[teammateSeat].length, 17), // 17: teammate_cards_left
      bombNumArr, // 15
    ],
    430,
  );

  return { role, z, xNoAction };
}

/**
 * Encode an opening 20-card landlord hand before any move is played (used for bidding & doubling).
 */
export function encodeOpeningLandlordState(landlord20Cards: readonly Card[]): {
  z: Float32Array;
  xNoAction: Float32Array;
} {
  const z = new Float32Array(5 * 162);
  const myHandArr = cardsToArray54(landlord20Cards);

  const remCounts = new Int8Array(18);
  for (let r = Rank.THREE; r <= Rank.TWO; r++) remCounts[r] = 4;
  remCounts[Rank.SMALL_JOKER] = 1;
  remCounts[Rank.BIG_JOKER] = 1;
  for (let k = 0; k < landlord20Cards.length; k++) {
    remCounts[landlord20Cards[k].rank]--;
  }
  const otherHandArr = countsToArray54(remCounts);

  const empty54 = new Float32Array(54);
  const left17 = encodeOneHotLeft(17, 17);
  const bomb0 = encodeOneHotBomb(0);

  const xNoAction = concatFloats(
    [
      myHandArr,
      otherHandArr,
      empty54,
      empty54,
      empty54,
      left17,
      left17,
      bomb0,
    ],
    319,
  );
  return { z, xNoAction };
}
