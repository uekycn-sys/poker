import { Rank } from './types';
import { FastMove, FastState } from './fastEngine';
import { nextSeat } from './gameLoop';

export type FastGroupType =
  | 'ROCKET'
  | 'BOMB'
  | 'AIRPLANE'
  | 'PAIR_STRAIGHT'
  | 'STRAIGHT'
  | 'TRIPLE'
  | 'PAIR'
  | 'SINGLE';

export interface FastGroup {
  type: FastGroupType;
  mainRank: Rank;
  chainLength: number;
}

export interface FastDecomp {
  groups: FastGroup[];
  effectiveTurns: number;
  bombCount: number;
  hasRocket: boolean;
}

const DECOMP_CACHE = new Map<string, FastDecomp>();
const MAX_DECOMP_CACHE = 8000;

function countsKey(counts: Uint8Array): string {
  let s = '';
  for (let r = Rank.THREE; r <= Rank.BIG_JOKER; r++) {
    s += counts[r];
  }
  return s;
}

function scoreFastDecompStructure(groups: FastGroup[]): { decomp: FastDecomp; structScore: number } {
  if (groups.length === 0) {
    return {
      decomp: { groups: [], effectiveTurns: 0, bombCount: 0, hasRocket: false },
      structScore: 1000,
    };
  }

  let singles = 0;
  let pairs = 0;
  let nonCtrlSingles = 0;
  let nonCtrlPairs = 0;
  let triples = 0;
  const airplaneLens: number[] = [];
  let bombCount = 0;
  let hasRocket = false;
  let chainBonus = 0;
  let highCardPreservation = 0;

  for (const g of groups) {
    switch (g.type) {
      case 'ROCKET':
        hasRocket = true;
        highCardPreservation += 6.0;
        break;
      case 'BOMB':
        bombCount += 1;
        highCardPreservation += 4.5;
        break;
      case 'AIRPLANE':
        airplaneLens.push(g.chainLength);
        chainBonus += 2.2;
        break;
      case 'PAIR_STRAIGHT':
        chainBonus += 1.5;
        break;
      case 'STRAIGHT':
        chainBonus += 1.4;
        break;
      case 'TRIPLE':
        triples += 1;
        if (g.mainRank === Rank.TWO) highCardPreservation += 2.4;
        else if (g.mainRank === Rank.ACE) highCardPreservation += 1.2;
        break;
      case 'PAIR':
        pairs += 1;
        if (g.mainRank <= Rank.KING) nonCtrlPairs += 1;
        else highCardPreservation += 2.6;
        break;
      case 'SINGLE':
        singles += 1;
        if (g.mainRank <= Rank.ACE) nonCtrlSingles += 1;
        else if (g.mainRank === Rank.TWO) highCardPreservation += 1.4;
        else if (g.mainRank === Rank.SMALL_JOKER) highCardPreservation += 2.0;
        else highCardPreservation += 2.6;
        break;
    }
  }

  // Exact 1-turn finish (e.g. AAA+22) absorbs any kicker;
  // otherwise only non-control kickers (singles <= A, pairs <= K) count as absorbed.
  let absorbed = 0;
  const totalAirplaneKickers = airplaneLens.reduce((acc, k) => acc + k, 0);
  const isExactOneTurnCombo =
    (groups.length === 2 && triples === 1 && (singles === 1 || pairs === 1)) ||
    (airplaneLens.length === 1 &&
      groups.length === 1 + totalAirplaneKickers &&
      (singles === totalAirplaneKickers || pairs === totalAirplaneKickers));

  if (isExactOneTurnCombo) {
    absorbed = groups.length - 1;
  } else {
    let remS = nonCtrlSingles;
    let remP = nonCtrlPairs;
    for (const k of airplaneLens) {
      if (remS >= k) {
        remS -= k;
        absorbed += k;
      } else if (remP >= k) {
        remP -= k;
        absorbed += k;
      }
    }
    for (let i = 0; i < triples; i++) {
      if (remS >= 1) {
        remS -= 1;
        absorbed += 1;
      } else if (remP >= 1) {
        remP -= 1;
        absorbed += 1;
      }
    }
  }

  const effectiveTurns = Math.max(1, groups.length - absorbed);
  const structScore = -effectiveTurns * 5.5 + chainBonus + highCardPreservation;

  return {
    decomp: { groups, effectiveTurns, bombCount, hasRocket },
    structScore,
  };
}

function buildBaseFastGroups(counts: Uint8Array): FastGroup[] {
  const groups: FastGroup[] = [];
  for (let r = Rank.THREE; r <= Rank.BIG_JOKER; r++) {
    const c = counts[r];
    if (c === 0) continue;
    if (c === 4) {
      groups.push({ type: 'BOMB', mainRank: r as Rank, chainLength: 1 });
    } else if (c === 3) {
      groups.push({ type: 'TRIPLE', mainRank: r as Rank, chainLength: 1 });
    } else if (c === 2) {
      groups.push({ type: 'PAIR', mainRank: r as Rank, chainLength: 1 });
    } else {
      groups.push({ type: 'SINGLE', mainRank: r as Rank, chainLength: 1 });
    }
  }
  return groups;
}

/**
 * Optimal compact hand decomposer directly over `Uint8Array(18)` rank counts.
 */
export function fastDecompose(counts: Uint8Array, len: number): FastDecomp {
  if (len === 0) {
    return { groups: [], effectiveTurns: 0, bombCount: 0, hasRocket: false };
  }

  const key = countsKey(counts);
  const cached = DECOMP_CACHE.get(key);
  if (cached) return cached;

  const work = new Uint8Array(counts);
  const prefix: FastGroup[] = [];
  if (work[Rank.SMALL_JOKER] === 1 && work[Rank.BIG_JOKER] === 1) {
    prefix.push({ type: 'ROCKET', mainRank: Rank.BIG_JOKER, chainLength: 1 });
    work[Rank.SMALL_JOKER] = 0;
    work[Rank.BIG_JOKER] = 0;
  }

  const localMemo = new Map<string, FastGroup[]>();

  const solve = (state: Uint8Array, minStage: number, minRank: number): FastGroup[] => {
    const k = `${minStage}:${minRank}:${countsKey(state)}`;
    const hit = localMemo.get(k);
    if (hit) return hit;

    let best = buildBaseFastGroups(state);
    let bestScore = scoreFastDecompStructure([...prefix, ...best]).structScore;

    if (localMemo.size > 1500) {
      return best;
    }

    if (minStage <= 0) {
      const s0 = minStage === 0 ? Math.max(Rank.THREE, minRank) : Rank.THREE;
      for (let start = s0; start <= Rank.KING; start++) {
        if (state[start] < 3 || state[start + 1] < 3) continue;
        let maxLen = 2;
        while (start + maxLen <= Rank.ACE && state[start + maxLen] >= 3) maxLen++;
        for (let cl = maxLen; cl >= 2; cl--) {
          const next = new Uint8Array(state);
          for (let i = 0; i < cl; i++) next[start + i] -= 3;
          const tail = solve(next, 0, start);
          const cand: FastGroup[] = [
            { type: 'AIRPLANE', mainRank: start as Rank, chainLength: cl },
            ...tail,
          ];
          const sc = scoreFastDecompStructure([...prefix, ...cand]).structScore;
          if (sc > bestScore) {
            bestScore = sc;
            best = cand;
          }
        }
      }
    }

    if (minStage <= 1) {
      const s1 = minStage === 1 ? Math.max(Rank.THREE, minRank) : Rank.THREE;
      for (let start = s1; start <= Rank.QUEEN; start++) {
        if (state[start] < 2 || state[start + 1] < 2 || state[start + 2] < 2) continue;
        let maxLen = 3;
        while (start + maxLen <= Rank.ACE && state[start + maxLen] >= 2) maxLen++;
        for (let cl = maxLen; cl >= 3; cl--) {
          const next = new Uint8Array(state);
          for (let i = 0; i < cl; i++) next[start + i] -= 2;
          const tail = solve(next, 1, start);
          const cand: FastGroup[] = [
            { type: 'PAIR_STRAIGHT', mainRank: start as Rank, chainLength: cl },
            ...tail,
          ];
          const sc = scoreFastDecompStructure([...prefix, ...cand]).structScore;
          if (sc > bestScore) {
            bestScore = sc;
            best = cand;
          }
        }
      }
    }

    const s2 = minStage === 2 ? Math.max(Rank.THREE, minRank) : Rank.THREE;
    for (let start = s2; start <= Rank.TEN; start++) {
      let maxLen = 0;
      while (start + maxLen <= Rank.ACE && state[start + maxLen] >= 1) maxLen++;
      if (maxLen < 5) continue;
      for (let cl = maxLen; cl >= 5; cl--) {
        const next = new Uint8Array(state);
        for (let i = 0; i < cl; i++) next[start + i] -= 1;
        const tail = solve(next, 2, start);
        const cand: FastGroup[] = [
          { type: 'STRAIGHT', mainRank: start as Rank, chainLength: cl },
          ...tail,
        ];
        const sc = scoreFastDecompStructure([...prefix, ...cand]).structScore;
        if (sc > bestScore) {
          bestScore = sc;
          best = cand;
        }
      }
    }

    localMemo.set(k, best);
    return best;
  };

  const body = solve(work, 0, Rank.THREE);
  const finalResult = scoreFastDecompStructure([...prefix, ...body]).decomp;

  if (DECOMP_CACHE.size >= MAX_DECOMP_CACHE) {
    DECOMP_CACHE.clear();
  }
  DECOMP_CACHE.set(key, finalResult);
  return finalResult;
}

function hasAnyQuad(counts: Uint8Array): boolean {
  for (let r = Rank.THREE; r <= Rank.TWO; r++) {
    if (counts[r] === 4) return true;
  }
  return false;
}

function hasHigherChainInCounts(
  counts: Uint8Array,
  minStart: number,
  chainLen: number,
  minPerRank: number,
): boolean {
  for (let start = minStart; start + chainLen - 1 <= Rank.ACE; start++) {
    let ok = true;
    for (let i = 0; i < chainLen; i++) {
      if (counts[start + i] < minPerRank) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

export interface DynamicHandEval {
  effectiveTurns: number;
  controlSum: number;
  universalControl: number;
  raceTurns: number;
}

/**
 * Evaluate a hand's effective turns and true control power dynamically against
 * the opponents' actual card distribution `oppCounts`.
 */
export function evaluateHandDynamic(
  myCounts: Uint8Array,
  myLen: number,
  oppCounts: Uint8Array,
  maxOppCards: number,
): DynamicHandEval {
  if (myLen === 0) {
    return { effectiveTurns: 0, controlSum: 0, universalControl: 0, raceTurns: 0 };
  }

  const decomp = fastDecompose(myCounts, myLen);
  const oppHasRocket =
    maxOppCards >= 2 && oppCounts[Rank.SMALL_JOKER] > 0 && oppCounts[Rank.BIG_JOKER] > 0;
  const oppBombThreat = (maxOppCards >= 4 && hasAnyQuad(oppCounts)) || oppHasRocket;

  let controlSum = 0;
  let universalControl = 0;
  let bombEquity = 0;
  let weakSinglePenalty = 0;

  for (const g of decomp.groups) {
    switch (g.type) {
      case 'ROCKET': {
        controlSum += 1.0;
        universalControl += 2.4;
        bombEquity += 1.2;
        break;
      }
      case 'BOMB': {
        let higherBombs = oppHasRocket ? 1 : 0;
        if (maxOppCards >= 4) {
          for (let r = g.mainRank + 1; r <= Rank.TWO; r++) {
            if (oppCounts[r] === 4) higherBombs++;
          }
        }
        controlSum += higherBombs === 0 ? 1.0 : 0.78;
        universalControl += 2.0;
        bombEquity += 1.0;
        break;
      }
      case 'SINGLE': {
        let higher = 0;
        for (let r = g.mainRank + 1; r <= Rank.BIG_JOKER; r++) {
          higher += oppCounts[r];
        }
        let c = higher === 0 ? 1.0 : higher === 1 ? 0.7 : higher === 2 ? 0.42 : higher <= 4 ? 0.18 : 0;
        if (oppBombThreat) c *= 0.85;
        controlSum += c;
        if (g.mainRank <= Rank.NINE && c === 0) {
          weakSinglePenalty += 0.08;
        }
        break;
      }
      case 'PAIR': {
        if (maxOppCards < 2) {
          controlSum += oppBombThreat ? 0.85 : 1.0;
          break;
        }
        let higherPairs = 0;
        for (let r = g.mainRank + 1; r <= Rank.TWO; r++) {
          if (oppCounts[r] >= 2) higherPairs++;
        }
        let c = higherPairs === 0 ? 1.0 : higherPairs === 1 ? 0.6 : higherPairs === 2 ? 0.28 : 0;
        if (oppBombThreat) c *= 0.85;
        controlSum += c;
        break;
      }
      case 'TRIPLE': {
        if (maxOppCards < 3) {
          controlSum += oppBombThreat ? 0.8 : 0.95;
          break;
        }
        let higherTriples = 0;
        for (let r = g.mainRank + 1; r <= Rank.TWO; r++) {
          if (oppCounts[r] >= 3) higherTriples++;
        }
        let c = higherTriples === 0 ? 0.95 : higherTriples === 1 ? 0.5 : 0;
        if (oppBombThreat) c *= 0.85;
        controlSum += c;
        break;
      }
      case 'STRAIGHT': {
        const beaten =
          maxOppCards >= g.chainLength &&
          hasHigherChainInCounts(oppCounts, g.mainRank + 1, g.chainLength, 1);
        let c = beaten ? 0.15 : 0.9;
        if (oppBombThreat) c *= 0.85;
        controlSum += c;
        break;
      }
      case 'PAIR_STRAIGHT': {
        const beaten =
          maxOppCards >= g.chainLength * 2 &&
          hasHigherChainInCounts(oppCounts, g.mainRank + 1, g.chainLength, 2);
        let c = beaten ? 0.15 : 0.9;
        if (oppBombThreat) c *= 0.85;
        controlSum += c;
        break;
      }
      case 'AIRPLANE': {
        const beaten =
          maxOppCards >= g.chainLength * 3 &&
          hasHigherChainInCounts(oppCounts, g.mainRank + 1, g.chainLength, 3);
        let c = beaten ? 0.15 : 0.9;
        if (oppBombThreat) c *= 0.85;
        controlSum += c;
        break;
      }
    }
  }

  // Lock bonus when controls cover all non-final turns; vulnerability penalty if multi-turn with zero control
  const controlLockAdjustment =
    decomp.effectiveTurns >= 2 && controlSum >= decomp.effectiveTurns - 1
      ? -0.45
      : decomp.effectiveTurns >= 2 && controlSum < 0.55
        ? 0.55
        : 0;

  const raceTurns =
    decomp.effectiveTurns -
    0.85 * controlSum -
    0.42 * universalControl -
    0.25 * bombEquity +
    weakSinglePenalty +
    controlLockAdjustment;

  return {
    effectiveTurns: decomp.effectiveTurns,
    controlSum,
    universalControl,
    raceTurns,
  };
}

/**
 * Evaluate a 3-player state from Landlord's perspective in [-1, +1].
 */
export function evaluateFastPosition(sim: FastState): number {
  const l = sim.landlord;
  const f1 = nextSeat(l);
  const f2 = nextSeat(f1);

  if (sim.lens[l] === 0) return 1.0;
  if (sim.lens[f1] === 0 || sim.lens[f2] === 0) return -1.0;

  const farmerUnion = new Uint8Array(18);
  for (let r = Rank.THREE; r <= Rank.BIG_JOKER; r++) {
    farmerUnion[r] = sim.hands[f1][r] + sim.hands[f2][r];
  }
  const maxFarmerLen = Math.max(sim.lens[f1], sim.lens[f2]);

  const lEval = evaluateHandDynamic(sim.hands[l], sim.lens[l], farmerUnion, maxFarmerLen);
  const f1Eval = evaluateHandDynamic(sim.hands[f1], sim.lens[f1], sim.hands[l], sim.lens[l]);
  const f2Eval = evaluateHandDynamic(sim.hands[f2], sim.lens[f2], sim.hands[l], sim.lens[l]);

  const lIsTurn = sim.turn === l;
  const lFreeLead = lIsTurn && sim.lastPlay === null;
  const fFreeLead = !lIsTurn && sim.lastPlay === null;

  const lTrickHold = sim.lastPlay !== null && sim.lastPlay.seat === l ? -0.22 : 0;
  const fTrickHold = sim.lastPlay !== null && sim.lastPlay.seat !== l ? -0.22 : 0;

  const lHasLead = lFreeLead || (sim.lastPlay !== null && sim.lastPlay.seat === l);
  const fHasLead = fFreeLead || (sim.lastPlay !== null && sim.lastPlay.seat !== l);
  const lUrgency =
    sim.lens[l] === 1
      ? lHasLead || lEval.controlSum >= 0.65
        ? -0.55
        : -0.18
      : sim.lens[l] === 2
        ? -0.25
        : 0;
  const f1Urgency =
    sim.lens[f1] === 1
      ? fHasLead || f1Eval.controlSum >= 0.65
        ? -0.55
        : -0.18
      : sim.lens[f1] === 2
        ? -0.25
        : 0;
  const f2Urgency =
    sim.lens[f2] === 1
      ? fHasLead || f2Eval.controlSum >= 0.65
        ? -0.55
        : -0.18
      : sim.lens[f2] === 2
        ? -0.25
        : 0;

  const lDist = lEval.raceTurns + (lFreeLead ? -0.85 : 0) + lTrickHold + lUrgency;
  const f1Dist = f1Eval.raceTurns + f1Urgency;
  const f2Dist = f2Eval.raceTurns + f2Urgency;

  const f1Leading = f1Dist <= f2Dist;
  const bestF = f1Leading ? f1Dist : f2Dist;
  const supportCtrl = f1Leading
    ? f2Eval.controlSum + f2Eval.universalControl
    : f1Eval.controlSum + f1Eval.universalControl;
  const fDist = bestF - 0.25 * supportCtrl + (fFreeLead ? -0.85 : 0) + fTrickHold;

  return Math.tanh((fDist - lDist) / 2.2);
}

/**
 * Exact check whether `move` cannot be beaten by any opponent holding `oppCounts`
 * with individual hand size at most `maxOppCards`.
 */
export function isFastUnbeatableMove(
  move: FastMove,
  oppCounts: Uint8Array,
  maxOppCards: number,
): boolean {
  if (move.isPass) return false;
  if (move.type === 'ROCKET') return true;

  const oppHasRocket =
    maxOppCards >= 2 && oppCounts[Rank.SMALL_JOKER] > 0 && oppCounts[Rank.BIG_JOKER] > 0;
  if (oppHasRocket) return false;

  if (move.type === 'BOMB') {
    if (maxOppCards < 4) return true;
    for (let r = move.mainRank + 1; r <= Rank.TWO; r++) {
      if (oppCounts[r] === 4) return false;
    }
    return true;
  }

  if (maxOppCards >= 4 && hasAnyQuad(oppCounts)) return false;
  if (maxOppCards < move.length) return true;

  switch (move.type) {
    case 'SINGLE':
      for (let r = move.mainRank + 1; r <= Rank.BIG_JOKER; r++) {
        if (oppCounts[r] > 0) return false;
      }
      return true;
    case 'PAIR':
      for (let r = move.mainRank + 1; r <= Rank.TWO; r++) {
        if (oppCounts[r] >= 2) return false;
      }
      return true;
    case 'TRIPLE':
    case 'TRIPLE_WITH_SINGLE':
    case 'TRIPLE_WITH_PAIR':
      for (let r = move.mainRank + 1; r <= Rank.TWO; r++) {
        if (oppCounts[r] >= 3) return false;
      }
      return true;
    case 'STRAIGHT':
      return !hasHigherChainInCounts(oppCounts, move.mainRank + 1, move.chainLength, 1);
    case 'PAIR_STRAIGHT':
      return !hasHigherChainInCounts(oppCounts, move.mainRank + 1, move.chainLength, 2);
    case 'AIRPLANE':
    case 'AIRPLANE_WITH_SINGLES':
    case 'AIRPLANE_WITH_PAIRS':
      return !hasHigherChainInCounts(oppCounts, move.mainRank + 1, move.chainLength, 3);
    case 'FOUR_WITH_TWO_SINGLES':
    case 'FOUR_WITH_TWO_PAIRS':
      return true;
    default:
      return false;
  }
}

/**
 * Fast allocation-free check whether `counts` (total `len`) forms a single legal Dou Dizhu pattern.
 */
export function isFastSinglePattern(counts: Uint8Array, len: number): boolean {
  if (len <= 1) return true;

  if (len === 2) {
    if (counts[Rank.SMALL_JOKER] === 1 && counts[Rank.BIG_JOKER] === 1) return true;
    for (let r = Rank.THREE; r <= Rank.TWO; r++) {
      if (counts[r] === 2) return true;
    }
    return false;
  }

  if (len === 3) {
    for (let r = Rank.THREE; r <= Rank.TWO; r++) {
      if (counts[r] === 3) return true;
    }
    return false;
  }

  if (len === 4) {
    for (let r = Rank.THREE; r <= Rank.TWO; r++) {
      if (counts[r] === 4 || counts[r] === 3) return true;
    }
    return false;
  }

  if (len === 5) {
    let has3 = false;
    let has2 = false;
    for (let r = Rank.THREE; r <= Rank.TWO; r++) {
      if (counts[r] === 3) has3 = true;
      else if (counts[r] === 2) has2 = true;
    }
    if (has3 && has2) return true;
  }

  if (len >= 5 && len <= 12 && counts[Rank.TWO] === 0 && counts[Rank.SMALL_JOKER] === 0 && counts[Rank.BIG_JOKER] === 0) {
    let first = -1;
    let last = -1;
    let allOne = true;
    for (let r = Rank.THREE; r <= Rank.ACE; r++) {
      if (counts[r] === 1) {
        if (first === -1) first = r;
        last = r;
      } else if (counts[r] > 1) {
        allOne = false;
        break;
      }
    }
    if (allOne && first !== -1 && last - first + 1 === len) return true;
  }

  if (len >= 6 && len % 2 === 0 && counts[Rank.TWO] === 0 && counts[Rank.SMALL_JOKER] === 0 && counts[Rank.BIG_JOKER] === 0) {
    const k = len / 2;
    let first = -1;
    let last = -1;
    let allTwo = true;
    for (let r = Rank.THREE; r <= Rank.ACE; r++) {
      if (counts[r] === 2) {
        if (first === -1) first = r;
        last = r;
      } else if (counts[r] !== 0) {
        allTwo = false;
        break;
      }
    }
    if (allTwo && first !== -1 && last - first + 1 === k) return true;
  }

  if (len >= 6 && len % 3 === 0 && counts[Rank.TWO] === 0 && counts[Rank.SMALL_JOKER] === 0 && counts[Rank.BIG_JOKER] === 0) {
    const k = len / 3;
    let first = -1;
    let last = -1;
    let allThree = true;
    for (let r = Rank.THREE; r <= Rank.ACE; r++) {
      if (counts[r] === 3) {
        if (first === -1) first = r;
        last = r;
      } else if (counts[r] !== 0) {
        allThree = false;
        break;
      }
    }
    if (allThree && first !== -1 && last - first + 1 === k) return true;
  }

  if (len >= 8 && len % 4 === 0) {
    const k = len / 4;
    for (let start = Rank.THREE; start + k - 1 <= Rank.ACE; start++) {
      let ok = true;
      for (let i = 0; i < k; i++) {
        if (counts[start + i] < 3) {
          ok = false;
          break;
        }
      }
      if (ok) return true;
    }
  }

  if (len >= 10 && len % 5 === 0 && counts[Rank.SMALL_JOKER] === 0 && counts[Rank.BIG_JOKER] === 0) {
    const k = len / 5;
    for (let start = Rank.THREE; start + k - 1 <= Rank.ACE; start++) {
      let ok = true;
      for (let i = 0; i < k; i++) {
        if (counts[start + i] < 3) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      let validKickers = true;
      for (let r = Rank.THREE; r <= Rank.TWO; r++) {
        const used = r >= start && r < start + k ? 3 : 0;
        if ((counts[r] - used) % 2 !== 0) {
          validKickers = false;
          break;
        }
      }
      if (validKickers) return true;
    }
  }

  if (len === 6) {
    for (let r = Rank.THREE; r <= Rank.TWO; r++) {
      if (counts[r] === 4) return true;
    }
  }
  if (len === 8 && counts[Rank.SMALL_JOKER] === 0 && counts[Rank.BIG_JOKER] === 0) {
    for (let r = Rank.THREE; r <= Rank.TWO; r++) {
      if (counts[r] !== 4) continue;
      let validPairs = true;
      for (let other = Rank.THREE; other <= Rank.TWO; other++) {
        if (other !== r && counts[other] % 2 !== 0) {
          validPairs = false;
          break;
        }
      }
      if (validPairs) return true;
    }
  }

  return false;
}
