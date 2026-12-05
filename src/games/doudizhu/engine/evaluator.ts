import { Card, GameState, HandPattern, HandType, Rank, Seat } from './types';
import { findBeatingPlays } from './rules';
import { decomposeHand, HandDecomposition } from './decomposer';
import {
  ExternalCardCounts,
  computeExternalRemainingCounts,
  getExternalBombRanks,
  hasExternalRocket,
  hasOpponentBombOrRocketThreat,
  isBossPattern,
  isEffectiveBossPattern,
} from './cardCounter';
import { nextSeat } from './gameLoop';

export type AIDifficulty = 'casual' | 'intermediate' | 'master';
export type PlayerPosition = 'landlord' | 'landlord_down' | 'landlord_up';
export type FarmerDynamicRole = 'attacker' | 'support' | 'balanced';

export interface ChooseMoveOptions {
  matchMode?: 'standard' | 'puzzle' | 'replay-resume';
  openHand?: boolean;
}

export interface SearchCandidateStat {
  isPass: boolean;
  pattern: HandPattern | null;
  meanWinProb: number;
  meanUtility: number;
}

export interface AIMoveDecision {
  isPass: boolean;
  cards: Card[];
  pattern: HandPattern | null;
  score: number;
  usedEndgameSolver: boolean;
  solvedOutcome?: 'WIN' | 'LOSS' | 'UNKNOWN';
  usedNeuralModel?: boolean;
  neuralWinProb?: number;
  neuralObjective?: 'WP' | 'ADP';
  neuralRawQ?: number;
  usedNeuralSearch?: boolean;
  neuralSearchOverrodePrior?: boolean;
  searchMeanWinProb?: number;
  searchCvarWinProb?: number;
  searchMeanUtility?: number;
  searchAvgPlies?: number;
  searchCandidateStats?: SearchCandidateStat[];
}

export interface FarmerRoleAssessment {
  role: FarmerDynamicRole;
  teammateCards: number;
  myEffectiveTurns: number;
  teammateEffectiveTurns: number;
  teammateNearWin: boolean;
}

export interface ScoredCandidate {
  isPass: boolean;
  cards: Card[];
  pattern: HandPattern | null;
  score: number;
}

export interface SimState {
  hands: [Card[], Card[], Card[]];
  turn: Seat;
  lastPlay: { seat: Seat; pattern: HandPattern } | null;
  passCount: number;
  landlord: Seat;
}

const SINGLE_KICKER_PENALTY: Partial<Record<Rank, [base: number, underThreat: number]>> = {
  [Rank.BIG_JOKER]: [32, 40],
  [Rank.SMALL_JOKER]: [24, 30],
  [Rank.TWO]: [20, 26],
  [Rank.ACE]: [8, 8],
  [Rank.KING]: [2.5, 2.5],
};

const PAIR_KICKER_PENALTY: Partial<Record<Rank, [base: number, underThreat: number]>> = {
  [Rank.TWO]: [36, 48],
  [Rank.ACE]: [15, 15],
  [Rank.KING]: [5, 5],
};

const PAIR_KICKER_TYPES = new Set<HandType>([
  'TRIPLE_WITH_PAIR',
  'AIRPLANE_WITH_PAIRS',
  'FOUR_WITH_TWO_PAIRS',
]);

const KICKER_CARRYING_TYPES = new Set<HandType>([
  'TRIPLE_WITH_SINGLE',
  'TRIPLE_WITH_PAIR',
  'AIRPLANE_WITH_SINGLES',
  'AIRPLANE_WITH_PAIRS',
]);

export function getPlayerPosition(seat: Seat, landlordSeat: Seat): PlayerPosition {
  if (seat === landlordSeat) return 'landlord';
  if (seat === nextSeat(landlordSeat)) return 'landlord_down';
  return 'landlord_up';
}

export function getTeammateSeat(seat: Seat, landlordSeat: Seat): Seat | null {
  if (seat === landlordSeat) return null;
  const down = nextSeat(landlordSeat);
  const up = nextSeat(down);
  return seat === down ? up : down;
}

/**
 * Return true only when all three hands are legitimately public (puzzle mode,
 * explicit open-hand solver invocation, or all opponents activated Mingpai).
 */
export function isPerfectInformationGame(
  state: GameState,
  seat: Seat,
  options?: ChooseMoveOptions,
): boolean {
  if (options?.openHand) return true;
  if (options?.matchMode === 'puzzle' || state.matchMode === 'puzzle') return true;
  return ([0, 1, 2] as Seat[]).every((s) => s === seat || state.mingpaiSeats.includes(s));
}

export function canSeeSeatHand(
  state: GameState,
  observerSeat: Seat,
  targetSeat: Seat,
  options?: ChooseMoveOptions,
): boolean {
  if (targetSeat === observerSeat) return true;
  if (isPerfectInformationGame(state, observerSeat, options)) return true;
  return state.mingpaiSeats.includes(targetSeat);
}

/**
 * Dynamically classify a farmer as `attacker` or `support` strictly from public
 * observations unless the teammate's hand is legitimately visible.
 */
export function assessFarmerDynamicRole(
  state: GameState,
  seat: Seat,
  myDecomp: HandDecomposition,
  canSeeTeammate: boolean,
): FarmerRoleAssessment {
  const landlordSeat = state.landlordSeat ?? 0;
  const teammateSeat = getTeammateSeat(seat, landlordSeat);
  if (teammateSeat === null) {
    return {
      role: 'balanced',
      teammateCards: 99,
      myEffectiveTurns: myDecomp.effectiveTurns,
      teammateEffectiveTurns: 99,
      teammateNearWin: false,
    };
  }

  const teammateCards = state.hands[teammateSeat].length;
  const teammateNearWin = teammateCards <= 2;

  let teammateEffectiveTurns: number;
  let mateHandValue = 30;

  if (teammateCards === 0) {
    teammateEffectiveTurns = 0;
    mateHandValue = 100;
  } else if (canSeeTeammate) {
    const mateDecomp = decomposeHand(state.hands[teammateSeat]);
    teammateEffectiveTurns = mateDecomp.effectiveTurns;
    mateHandValue = mateDecomp.handValue;
  } else {
    teammateEffectiveTurns = teammateCards <= 2 ? 1 : Math.max(1, teammateCards / 2.35);

    if (
      state.bidHistory.some(
        (b) => b.seat === teammateSeat && (b.action === 'CALL' || b.action === 'GRAB'),
      )
    ) {
      teammateEffectiveTurns -= 0.7;
      mateHandValue += 6;
    }

    const mateDouble = state.doubleChoices[teammateSeat];
    if (mateDouble === 4) {
      teammateEffectiveTurns -= 1.1;
      mateHandValue += 10;
    } else if (mateDouble === 2) {
      teammateEffectiveTurns -= 0.6;
      mateHandValue += 5;
    }

    for (const move of state.moveHistory) {
      if (move.seat !== teammateSeat) continue;
      if (!move.isPass && move.pattern) {
        if (move.pattern.type === 'BOMB' || move.pattern.type === 'ROCKET' || move.pattern.length >= 5) {
          teammateEffectiveTurns -= 0.35;
          mateHandValue += 3;
        }
      } else if (move.isPass && move.lastPlayBefore?.seat === landlordSeat) {
        if (move.lastPlayBefore.pattern.mainRank <= Rank.QUEEN) {
          teammateEffectiveTurns += 0.45;
          mateHandValue -= 3;
        }
      }
    }
    teammateEffectiveTurns = Math.max(1, Math.min(teammateCards, teammateEffectiveTurns));
  }

  let role: FarmerDynamicRole = 'balanced';
  if (
    teammateNearWin ||
    teammateEffectiveTurns + 1.1 <= myDecomp.effectiveTurns ||
    (teammateCards + 3 <= state.hands[seat].length && myDecomp.effectiveTurns >= 4) ||
    (canSeeTeammate && mateHandValue >= myDecomp.handValue + 10)
  ) {
    role = 'support';
  } else if (
    myDecomp.effectiveTurns + 1.1 <= teammateEffectiveTurns ||
    (state.hands[seat].length + 3 <= teammateCards && myDecomp.controlValue >= 3.5) ||
    (canSeeTeammate && myDecomp.handValue >= mateHandValue + 10)
  ) {
    role = 'attacker';
  }

  return {
    role,
    teammateCards,
    myEffectiveTurns: myDecomp.effectiveTurns,
    teammateEffectiveTurns,
    teammateNearWin,
  };
}

export function extractKickerCards(pattern: HandPattern): Card[] {
  if (
    pattern.type === 'TRIPLE_WITH_SINGLE' ||
    pattern.type === 'TRIPLE_WITH_PAIR' ||
    pattern.type === 'FOUR_WITH_TWO_SINGLES' ||
    pattern.type === 'FOUR_WITH_TWO_PAIRS'
  ) {
    let bodyRemaining = pattern.type.startsWith('FOUR_') ? 4 : 3;
    const kickers: Card[] = [];
    for (const c of pattern.cards) {
      if (c.rank === pattern.mainRank && bodyRemaining > 0) {
        bodyRemaining--;
      } else {
        kickers.push(c);
      }
    }
    return kickers;
  }

  if (pattern.type === 'AIRPLANE_WITH_SINGLES' || pattern.type === 'AIRPLANE_WITH_PAIRS') {
    const bodyQuotas = new Map<Rank, number>();
    for (let i = 0; i < pattern.chainLength; i++) {
      bodyQuotas.set((pattern.mainRank + i) as Rank, 3);
    }
    const kickers: Card[] = [];
    for (const c of pattern.cards) {
      const quota = bodyQuotas.get(c.rank) ?? 0;
      if (quota > 0) {
        bodyQuotas.set(c.rank, quota - 1);
      } else {
        kickers.push(c);
      }
    }
    return kickers;
  }

  return [];
}

export function computeKickerCost(
  pattern: HandPattern,
  opponentHasBombThreat: boolean,
  isUnbeatableLock: boolean,
): number {
  const kickers = extractKickerCards(pattern);
  if (kickers.length === 0) return 0;

  const counts = new Map<Rank, number>();
  for (const c of kickers) {
    counts.set(c.rank, (counts.get(c.rank) ?? 0) + 1);
  }

  const isPair = PAIR_KICKER_TYPES.has(pattern.type);
  const table = isPair ? PAIR_KICKER_PENALTY : SINGLE_KICKER_PENALTY;
  const threatIdx = opponentHasBombThreat ? 1 : 0;

  let penalty = 0;
  for (const [rank, cnt] of counts.entries()) {
    const entry = table[rank];
    if (!entry) continue;
    const units = isPair ? Math.floor(cnt / 2) : cnt;
    penalty += units * entry[threatIdx];
  }

  return isUnbeatableLock ? penalty * 0.35 : penalty;
}

export function computeOpponentExternalCounts(
  state: GameState,
  seat: Seat,
  opponents: Seat[],
  options?: ChooseMoveOptions,
): ExternalCardCounts {
  const ext = computeExternalRemainingCounts(state.hands[seat], state.moveHistory);
  for (const s of [0, 1, 2] as Seat[]) {
    if (s === seat || opponents.includes(s)) continue;
    if (canSeeSeatHand(state, seat, s, options)) {
      for (const c of state.hands[s]) {
        ext[c.rank] = Math.max(0, ext[c.rank] - 1);
      }
    }
  }
  return ext;
}

function handHasPair(hand: Card[]): boolean {
  const counts = new Map<Rank, number>();
  for (const c of hand) {
    if (c.rank >= Rank.SMALL_JOKER) continue;
    const next = (counts.get(c.rank) ?? 0) + 1;
    if (next >= 2) return true;
    counts.set(c.rank, next);
  }
  return false;
}

function isStrongTeammatePlay(pattern: HandPattern): boolean {
  return (
    pattern.type === 'BOMB' ||
    pattern.type === 'ROCKET' ||
    pattern.length >= 4 ||
    (pattern.type === 'SINGLE' && pattern.mainRank >= Rank.JACK) ||
    (pattern.type === 'PAIR' && pattern.mainRank >= Rank.TEN) ||
    (pattern.type === 'TRIPLE' && pattern.mainRank >= Rank.NINE)
  );
}

interface PlayScoringContext {
  state: GameState;
  seat: Seat;
  hand: Card[];
  landlordSeat: Seat;
  pos: PlayerPosition;
  teammateSeat: Seat | null;
  prevPattern: HandPattern | null;
  prevSeat: Seat | null;
  minOpponentCards: number;
  maxOpponentCards: number;
  teammateCards: number;
  farmerRole: FarmerDynamicRole;
  hasPair: boolean;
  beforeDecomp: HandDecomposition;
  afterDecomp: HandDecomposition;
  pattern: HandPattern;
  difficulty: AIDifficulty;
  ext: ExternalCardCounts | null;
  opponentHasBombThreat: boolean;
  effectiveBoss: boolean;
  isUnbeatableLock: boolean;
}

function scorePassPrior(
  state: GameState,
  pos: PlayerPosition,
  landlordSeat: Seat,
  teammateSeat: Seat | null,
  prevSeat: Seat | null,
  prevPattern: HandPattern | null,
  minOpponentCards: number,
  teammateCards: number,
  farmerRole: FarmerDynamicRole,
): number {
  let passScore = -6;

  if (teammateSeat !== null && prevSeat === teammateSeat && prevPattern) {
    const yieldToMate = teammateCards <= 5 || isStrongTeammatePlay(prevPattern) || farmerRole === 'support';
    passScore += yieldToMate ? (farmerRole === 'support' ? 66 : 58) : 20;
    if (state.passCount === 1) {
      passScore += farmerRole === 'attacker' ? 6 : 14;
    }
    return passScore;
  }

  if ((prevSeat === landlordSeat || pos === 'landlord') && minOpponentCards <= 2) {
    return passScore - (prevSeat === landlordSeat ? 48 : 42);
  }

  if (
    farmerRole === 'support' &&
    prevSeat === landlordSeat &&
    prevPattern &&
    (prevPattern.type === 'SINGLE' || prevPattern.type === 'PAIR') &&
    prevPattern.mainRank <= Rank.TEN
  ) {
    passScore -= 10;
  }

  return passScore;
}

function scoreHandProgression(ctx: PlayScoringContext): number {
  const { beforeDecomp, afterDecomp, prevPattern, pattern, difficulty } = ctx;
  const turnDiff = beforeDecomp.effectiveTurns - afterDecomp.effectiveTurns;
  const structWeight = difficulty === 'casual' ? 10 : 14;
  const valueWeight = difficulty === 'casual' ? 0.6 : 0.9;

  let s = turnDiff * structWeight + (afterDecomp.handValue - beforeDecomp.handValue) * valueWeight;
  if (prevPattern === null) {
    s += Math.min(pattern.cards.length, 6) * 2.2;
    s -= (pattern.mainRank - Rank.THREE) * 0.65;
  } else {
    s -= (pattern.mainRank - prevPattern.mainRank) * 0.95;
  }
  return s;
}

function scoreResourcePreservation(ctx: PlayScoringContext): number {
  const {
    pattern,
    prevPattern,
    prevSeat,
    teammateSeat,
    minOpponentCards,
    beforeDecomp,
    afterDecomp,
    difficulty,
    opponentHasBombThreat,
    isUnbeatableLock,
  } = ctx;

  let s = 0;

  if (difficulty === 'casual') {
    s -= computeKickerCost(pattern, false, false) * 0.5;
  } else {
    s -= computeKickerCost(pattern, opponentHasBombThreat, isUnbeatableLock);

    if (prevPattern === null && opponentHasBombThreat && afterDecomp.effectiveTurns >= 1) {
      const controlLost = beforeDecomp.controlValue - afterDecomp.controlValue;
      if (beforeDecomp.controlValue >= 2.5 && afterDecomp.controlValue < 1.2 && controlLost > 0) {
        s -= Math.min(18, controlLost * 3.0);
      }
      if (KICKER_CARRYING_TYPES.has(pattern.type) && pattern.mainRank >= Rank.ACE && controlLost >= 4.5) {
        s -= 10;
      }
    }
  }

  if (pattern.type === 'BOMB') {
    if (prevPattern === null) return s - 42;
    if (minOpponentCards > 4 && afterDecomp.effectiveTurns >= 3) return s - 44;
    if (minOpponentCards > 4 && afterDecomp.effectiveTurns > 2) return s - 36;
    if (minOpponentCards <= 2 && prevSeat !== teammateSeat) return s + 24;
    return s;
  }

  if (pattern.type === 'ROCKET') {
    if (prevPattern === null) return s - 48;
    if (minOpponentCards > 3 && afterDecomp.effectiveTurns >= 3) return s - 54;
    if (minOpponentCards > 3 && afterDecomp.effectiveTurns > 2) return s - 44;
    if (minOpponentCards <= 2 && prevSeat !== teammateSeat) return s + 26;
    return s;
  }

  if (beforeDecomp.bombCount > afterDecomp.bombCount) {
    s -= 44;
    if (
      (pattern.type === 'FOUR_WITH_TWO_SINGLES' || pattern.type === 'FOUR_WITH_TWO_PAIRS') &&
      !isUnbeatableLock
    ) {
      s -= afterDecomp.effectiveTurns >= 2 ? 22 : 14;
    }
  }
  if (beforeDecomp.hasRocket && !afterDecomp.hasRocket) {
    s -= minOpponentCards === 1 ? 12 : 48;
  }

  return s;
}

function scoreFarmerCooperation(ctx: PlayScoringContext): number {
  const {
    pos,
    state,
    hand,
    landlordSeat,
    teammateSeat,
    prevPattern,
    prevSeat,
    teammateCards,
    farmerRole,
    hasPair,
    beforeDecomp,
    afterDecomp,
    pattern,
  } = ctx;

  if (pos === 'landlord') return 0;

  let s = 0;

  if (prevPattern === null) {
    if (teammateCards === 1) {
      return pattern.type === 'SINGLE' ? 138 - pattern.mainRank * 4.5 : -36;
    }
    if (teammateCards === 2) {
      if (pattern.type === 'PAIR') return 128 - pattern.mainRank * 4.5;
      return hasPair ? -22 : 0;
    }

    if (pos === 'landlord_up' || farmerRole === 'support') {
      const guardScale = farmerRole === 'support' ? 1.15 : 1.0;
      const rankCount = hand.filter((c) => c.rank === pattern.mainRank).length;
      const turnDiff = beforeDecomp.effectiveTurns - afterDecomp.effectiveTurns;
      const breaksStructure =
        turnDiff < 0 || beforeDecomp.bombCount > afterDecomp.bombCount || rankCount >= 3;
      const structScale = breaksStructure ? 0 : 1.0;

      const hasCleanGuardSingle = hand.some(
        (c) => c.rank >= Rank.JACK && c.rank <= Rank.ACE,
      );
      if (pattern.type === 'SINGLE') {
        if (pattern.mainRank >= Rank.JACK && pattern.mainRank <= Rank.ACE) {
          s += (28 + (pattern.mainRank - Rank.JACK) * 4) * guardScale * structScale;
        } else if (pattern.mainRank <= Rank.NINE) {
          const lowPenalty = hasCleanGuardSingle ? 26 + (Rank.TEN - pattern.mainRank) * 2 : 8;
          s -= lowPenalty * guardScale;
        }
      } else if (pattern.type === 'PAIR') {
        if (pattern.mainRank >= Rank.JACK && pattern.mainRank <= Rank.ACE) {
          s += (18 + (pattern.mainRank - Rank.JACK) * 3) * guardScale * structScale;
        } else if (pattern.mainRank <= Rank.SEVEN) {
          s -= (hasCleanGuardSingle ? 14 : 6) * guardScale;
        }
      }
    } else if (farmerRole === 'attacker' && pattern.cards.length >= 4) {
      s += 8;
    }
    return s;
  }

  if (prevSeat === landlordSeat && (farmerRole === 'support' || pos === 'landlord_up')) {
    if (
      pattern.type === 'SINGLE' &&
      prevPattern.mainRank <= Rank.TEN &&
      pattern.mainRank >= Rank.JACK &&
      pattern.mainRank <= Rank.ACE
    ) {
      s += 16;
    } else if (
      pattern.type === 'PAIR' &&
      prevPattern.mainRank <= Rank.NINE &&
      pattern.mainRank >= Rank.TEN &&
      pattern.mainRank <= Rank.ACE
    ) {
      s += 14;
    }
  }

  if (teammateSeat !== null && prevSeat === teammateSeat) {
    const yieldToMate = teammateCards <= 5 || isStrongTeammatePlay(prevPattern) || farmerRole === 'support';
    if (yieldToMate) {
      s -= farmerRole === 'support' ? 70 : 62;
    } else if (pattern.mainRank >= Rank.TWO && afterDecomp.effectiveTurns > 1) {
      s -= 32;
    }
    if (state.passCount === 1 && pattern.mainRank >= Rank.ACE && afterDecomp.effectiveTurns > 1) {
      s -= 24;
    }
  }

  return s;
}

function scoreOpponentThreat(ctx: PlayScoringContext): number {
  const { minOpponentCards, prevPattern, teammateSeat, teammateCards, hasPair, pattern } = ctx;
  if (prevPattern !== null) return 0;

  if (minOpponentCards === 1) {
    if (teammateSeat !== null && teammateCards === 1) return 0;
    if (pattern.type === 'SINGLE') {
      return pattern.mainRank >= Rank.KING
        ? 18 + (pattern.mainRank - Rank.KING) * 14
        : -75 + pattern.mainRank * 3.5;
    }
    return 28;
  }

  if (minOpponentCards === 2) {
    if (teammateSeat !== null && teammateCards === 2 && hasPair) return 0;
    if (pattern.type === 'PAIR') {
      return pattern.mainRank >= Rank.KING
        ? 14 + (pattern.mainRank - Rank.KING) * 6.5
        : -50 + pattern.mainRank * 2.5;
    }
  }

  return 0;
}

function scoreCardCountingBoss(ctx: PlayScoringContext): number {
  const {
    difficulty,
    ext,
    effectiveBoss,
    afterDecomp,
    prevPattern,
    pattern,
    maxOpponentCards,
    minOpponentCards,
  } = ctx;

  if (difficulty === 'casual' || ext === null) return 0;

  let s = 0;
  if (effectiveBoss && afterDecomp.effectiveTurns <= 1) {
    s += 95;
  } else if (
    effectiveBoss &&
    afterDecomp.effectiveTurns <= 2 &&
    prevPattern === null &&
    afterDecomp.controlValue >= 2.2
  ) {
    s += 36;
  } else if (
    prevPattern === null &&
    afterDecomp.effectiveTurns <= 1 &&
    computeKickerCost(pattern, false, false) === 0 &&
    isBossPattern(pattern, ext, false)
  ) {
    s += 38;
  }

  if (pattern.type === 'BOMB') {
    const higherExtBombs =
      maxOpponentCards >= 4 && getExternalBombRanks(ext).some((r) => r > pattern.mainRank);
    const extRocket = maxOpponentCards >= 2 && hasExternalRocket(ext);
    if ((higherExtBombs || extRocket) && minOpponentCards > 3 && afterDecomp.effectiveTurns > 2) {
      s -= 14;
    }
  }

  return s;
}

/**
 * Evaluate the tactical prior score of a candidate action (used both for search
 * move ordering / pruning and as a lightweight prior tie-breaker in PIMC).
 */
export function scoreMovePrior(
  state: GameState,
  seat: Seat,
  candidate: { isPass: boolean; pattern: HandPattern | null; cards: Card[] },
  difficulty: AIDifficulty,
  options?: ChooseMoveOptions,
): number {
  const hand = state.hands[seat];
  const landlordSeat = state.landlordSeat ?? 0;
  const pos = getPlayerPosition(seat, landlordSeat);
  const teammateSeat = getTeammateSeat(seat, landlordSeat);
  const prevPattern = state.lastPlay?.pattern ?? null;
  const prevSeat = state.lastPlay?.seat ?? null;
  const beforeDecomp = decomposeHand(hand);

  const opponents: Seat[] =
    pos === 'landlord' ? [nextSeat(landlordSeat), nextSeat(nextSeat(landlordSeat))] : [landlordSeat];
  const minOpponentCards = Math.min(...opponents.map((s) => state.hands[s].length));
  const maxOpponentCards = Math.max(...opponents.map((s) => state.hands[s].length));

  const canSeeMate =
    teammateSeat !== null && canSeeSeatHand(state, seat, teammateSeat, options);
  const farmerAssessment =
    pos === 'landlord'
      ? null
      : assessFarmerDynamicRole(state, seat, beforeDecomp, canSeeMate);
  const teammateCards = farmerAssessment?.teammateCards ?? 99;
  const farmerRole = farmerAssessment?.role ?? 'balanced';

  if (candidate.isPass) {
    return scorePassPrior(
      state,
      pos,
      landlordSeat,
      teammateSeat,
      prevSeat,
      prevPattern,
      minOpponentCards,
      teammateCards,
      farmerRole,
    );
  }

  const pattern = candidate.pattern!;
  if (pattern.cards.length === hand.length) {
    return 100000;
  }

  const playedIds = new Set(pattern.cards.map((c) => c.id));
  const remaining = hand.filter((c) => !playedIds.has(c.id));
  const afterDecomp = decomposeHand(remaining);

  let ext: ExternalCardCounts | null = null;
  let opponentHasBombThreat = false;
  let effectiveBoss = false;
  let isUnbeatableLock = false;

  if (difficulty !== 'casual') {
    ext = computeOpponentExternalCounts(state, seat, opponents, options);
    opponentHasBombThreat = hasOpponentBombOrRocketThreat(ext, maxOpponentCards);
    effectiveBoss = isEffectiveBossPattern(pattern, ext, maxOpponentCards);
    isUnbeatableLock = effectiveBoss && afterDecomp.effectiveTurns <= 1;
  }

  const ctx: PlayScoringContext = {
    state,
    seat,
    hand,
    landlordSeat,
    pos,
    teammateSeat,
    prevPattern,
    prevSeat,
    minOpponentCards,
    maxOpponentCards,
    teammateCards,
    farmerRole,
    hasPair: teammateCards === 2 ? handHasPair(hand) : false,
    beforeDecomp,
    afterDecomp,
    pattern,
    difficulty,
    ext,
    opponentHasBombThreat,
    effectiveBoss,
    isUnbeatableLock,
  };

  return (
    scoreHandProgression(ctx) +
    scoreResourcePreservation(ctx) +
    scoreFarmerCooperation(ctx) +
    scoreOpponentThreat(ctx) +
    scoreCardCountingBoss(ctx)
  );
}

export function applyMoveToSim(
  sim: SimState,
  move: { isPass: boolean; cards: Card[]; pattern: HandPattern | null },
): SimState {
  if (move.isPass) {
    const nextPass = sim.passCount + 1;
    const reset = nextPass >= 2;
    return {
      hands: sim.hands,
      turn: nextSeat(sim.turn),
      lastPlay: reset ? null : sim.lastPlay,
      passCount: reset ? 0 : nextPass,
      landlord: sim.landlord,
    };
  }

  const playedIds = new Set(move.cards.map((c) => c.id));
  const nextHands: [Card[], Card[], Card[]] = [
    sim.turn === 0 ? sim.hands[0].filter((c) => !playedIds.has(c.id)) : sim.hands[0],
    sim.turn === 1 ? sim.hands[1].filter((c) => !playedIds.has(c.id)) : sim.hands[1],
    sim.turn === 2 ? sim.hands[2].filter((c) => !playedIds.has(c.id)) : sim.hands[2],
  ];

  return {
    hands: nextHands,
    turn: nextSeat(sim.turn),
    lastPlay: { seat: sim.turn, pattern: move.pattern! },
    passCount: 0,
    landlord: sim.landlord,
  };
}

/**
 * Evaluate Landlord vs Farmer win probability for a non-terminal simulation state.
 */
export function evaluateWorldWinProb(sim: SimState, perspectiveSeat: Seat): number {
  const landlord = sim.landlord;
  const f1 = nextSeat(landlord);
  const f2 = nextSeat(f1);

  if (sim.hands[landlord].length === 0) {
    return perspectiveSeat === landlord ? 1 : 0;
  }
  if (sim.hands[f1].length === 0 || sim.hands[f2].length === 0) {
    return perspectiveSeat === landlord ? 0 : 1;
  }

  const dL = decomposeHand(sim.hands[landlord]);
  const d1 = decomposeHand(sim.hands[f1]);
  const d2 = decomposeHand(sim.hands[f2]);

  const lControlBonus = sim.turn === landlord && sim.lastPlay === null ? 5.5 : 0;
  const fControlBonus = sim.turn !== landlord && sim.lastPlay === null ? 5.5 : 0;
  const lUrgency = sim.hands[landlord].length <= 2 ? (3 - sim.hands[landlord].length) * 7 : 0;
  const minFarmerLen = Math.min(sim.hands[f1].length, sim.hands[f2].length);
  const fUrgency = minFarmerLen <= 2 ? (3 - minFarmerLen) * 7 : 0;

  const landlordScore = dL.handValue + lControlBonus + lUrgency - sim.hands[landlord].length * 0.55;
  const bestFarmer = Math.max(d1.handValue, d2.handValue);
  const supportFarmer = Math.min(d1.handValue, d2.handValue);
  const farmerScore =
    bestFarmer + (supportFarmer - 12) * 0.25 + fControlBonus + fUrgency - minFarmerLen * 0.55;

  const diff = landlordScore - farmerScore;
  const landlordProb = 1 / (1 + Math.exp(-diff / 11));
  return perspectiveSeat === landlord ? landlordProb : 1 - landlordProb;
}

/**
 * Ultra-fast tactical rollout policy used inside full-game PIMC simulations.
 * Runs without `decomposeHand` per move so 30-ply playouts complete in microseconds.
 */
export function pickRolloutMove(
  sim: SimState,
): { isPass: boolean; cards: Card[]; pattern: HandPattern | null } {
  const hand = sim.hands[sim.turn];
  const prev = sim.lastPlay?.pattern ?? null;
  const prevSeat = sim.lastPlay?.seat ?? null;
  const moves = findBeatingPlays(hand, prev);

  if (moves.length === 0) {
    return { isPass: true, cards: [], pattern: null };
  }

  for (const m of moves) {
    if (m.cards.length === hand.length) {
      return { isPass: false, cards: m.cards, pattern: m };
    }
  }

  const isLandlord = sim.turn === sim.landlord;
  const teammate = isLandlord ? null : getTeammateSeat(sim.turn, sim.landlord);
  const teammateCards = teammate !== null ? sim.hands[teammate].length : 99;
  const minOppCards = isLandlord
    ? Math.min(sim.hands[nextSeat(sim.landlord)].length, sim.hands[nextSeat(nextSeat(sim.landlord))].length)
    : sim.hands[sim.landlord].length;
  const maxOppCards = isLandlord
    ? Math.max(sim.hands[nextSeat(sim.landlord)].length, sim.hands[nextSeat(nextSeat(sim.landlord))].length)
    : sim.hands[sim.landlord].length;

  let bestScore = -1e9;
  let bestMove: { isPass: boolean; cards: Card[]; pattern: HandPattern | null } = {
    isPass: false,
    cards: moves[0].cards,
    pattern: moves[0],
  };

  if (prev !== null) {
    let passScore = -4;
    if (teammate !== null && prevSeat === teammate) {
      passScore += teammateCards <= 4 || prev.mainRank >= Rank.JACK || prev.length >= 4 ? 48 : 15;
      if (sim.passCount === 1) passScore += 10;
    } else if (minOppCards <= 2 && prevSeat !== teammate) {
      passScore -= 42;
    }
    bestScore = passScore;
    bestMove = { isPass: true, cards: [], pattern: null };
  }

  const rankCounts = new Array<number>(18).fill(0);
  for (const c of hand) {
    rankCounts[c.rank] += 1;
  }
  const hasRocket = rankCounts[Rank.SMALL_JOKER] > 0 && rankCounts[Rank.BIG_JOKER] > 0;
  const oppBombThreat = maxOppCards >= 4;

  for (const m of moves) {
    let sc = m.cards.length * 4.2 - computeKickerCost(m, oppBombThreat, false) * 0.65;

    if (m.type === 'FOUR_WITH_TWO_SINGLES' || m.type === 'FOUR_WITH_TWO_PAIRS') {
      sc -= 42;
    } else if (m.type !== 'BOMB' && m.cards.some((c) => rankCounts[c.rank] === 4)) {
      sc -= 32;
    }

    if (
      m.type === 'SINGLE' &&
      hasRocket &&
      (m.mainRank === Rank.SMALL_JOKER || m.mainRank === Rank.BIG_JOKER) &&
      minOppCards > 1
    ) {
      sc -= 35;
    }

    if (prev === null) {
      sc -= (m.mainRank - Rank.THREE) * 0.7;
      if (teammate !== null && teammateCards === 1) {
        sc += m.type === 'SINGLE' ? 110 - m.mainRank * 4 : -25;
      } else if (teammate !== null && teammateCards === 2 && m.type === 'PAIR') {
        sc += 100 - m.mainRank * 4;
      } else if (!isLandlord && sim.turn === nextSeat(nextSeat(sim.landlord)) && m.type === 'SINGLE') {
        if (m.mainRank >= Rank.JACK && m.mainRank <= Rank.ACE && rankCounts[m.mainRank] < 3) sc += 20;
        else if (m.mainRank <= Rank.NINE) sc -= 18;
      }
      if (minOppCards === 1 && !(teammate !== null && teammateCards === 1) && m.type === 'SINGLE') {
        sc += m.mainRank >= Rank.KING ? 14 + (m.mainRank - Rank.KING) * 12 : -50;
      }
    } else {
      sc -= (m.mainRank - prev.mainRank) * 1.1;
      if (teammate !== null && prevSeat === teammate) {
        if (teammateCards <= 4 || prev.mainRank >= Rank.JACK || prev.length >= 4) {
          sc -= 50;
        } else if (m.mainRank >= Rank.TWO) {
          sc -= 25;
        }
      }
    }

    if (m.type === 'BOMB') {
      sc += prev !== null && minOppCards <= 2 && prevSeat !== teammate ? 22 : -36;
    } else if (m.type === 'ROCKET') {
      sc += prev !== null && minOppCards <= 2 && prevSeat !== teammate ? 24 : -42;
    }

    if (sc > bestScore) {
      bestScore = sc;
      bestMove = { isPass: false, cards: m.cards, pattern: m };
    }
  }

  return bestMove;
}
