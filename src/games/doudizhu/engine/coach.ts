import { Card, GameState, HandPattern, RANK_LABELS, Rank, Seat } from './types';
import { applyPassTurn, applyPlayCards, nextSeat } from './gameLoop';
import { decomposeHand } from './decomposer';
import { findBeatingPlays } from './rules';
import {
  AIMoveDecision,
  chooseBestMove,
  generateCandidateMoves,
  getPlayerPosition,
  solveEndgameAlphaBeta,
} from './ai';
import {
  computeExternalRemainingCounts,
  hasOpponentBombOrRocketThreat,
  isBossPattern,
} from './cardCounter';
import { cardsToActiveBits, encodeDouZeroState, getDouZeroRole } from './douzeroEncoder';
import { douZeroQToWinProb, evaluateDouZeroCandidates } from './douzeroModel';
import { getLoadedDouZeroModel } from './douzeroRegistry';

export interface WinRateEvaluation {
  landlordWinRate: number;
  farmerWinRate: number;
  perspectiveWinRate: number;
  advantage: number;
}

export interface CoachAdvice {
  isPass: boolean;
  cards: Card[];
  pattern: HandPattern | null;
  reason: string;
  tags: string[];
  currentWinRate: number;
  projectedWinRate: number;
}

export interface BlunderReport {
  moveIndex: number;
  seat: Seat;
  actualIsPass: boolean;
  actualCards: Card[];
  actualPattern: HandPattern | null;
  bestIsPass: boolean;
  bestCards: Card[];
  bestPattern: HandPattern | null;
  winRateBefore: number;
  winRateAfterActual: number;
  winRateAfterBest: number;
  winRateDrop: number;
  reason: string;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

export function formatPatternLabel(pattern: HandPattern | null): string {
  if (!pattern) return '不要';
  const r = RANK_LABELS[pattern.mainRank];
  switch (pattern.type) {
    case 'SINGLE':
      return `单张 ${r}`;
    case 'PAIR':
      return `对子 ${r}${r}`;
    case 'TRIPLE':
      return `三张 ${r}`;
    case 'TRIPLE_WITH_SINGLE':
      return `三带一 (${r})`;
    case 'TRIPLE_WITH_PAIR':
      return `三带二 (${r})`;
    case 'STRAIGHT':
      return `${pattern.chainLength}连顺子 (${r}起)`;
    case 'PAIR_STRAIGHT':
      return `${pattern.chainLength}连对 (${r}起)`;
    case 'AIRPLANE':
    case 'AIRPLANE_WITH_SINGLES':
    case 'AIRPLANE_WITH_PAIRS':
      return `飞机 (${r}起)`;
    case 'FOUR_WITH_TWO_SINGLES':
    case 'FOUR_WITH_TWO_PAIRS':
      return `四带二 (${r})`;
    case 'BOMB':
      return `炸弹 ${r}`;
    case 'ROCKET':
      return '王炸';
    default:
      return '出牌';
  }
}

/**
 * Evaluate live win probabilities for Landlord vs Farmers from the current game state.
 */
export function evaluateWinRate(state: GameState, perspectiveSeat: Seat = 0): WinRateEvaluation {
  const landlord = state.landlordSeat ?? 0;
  const isLandlordPerspective = perspectiveSeat === landlord;

  if (state.phase === 'FINISHED' && state.settlement) {
    const landlordWinRate = state.settlement.winnerRole === 'landlord' ? 100 : 0;
    const farmerWinRate = 100 - landlordWinRate;
    return {
      landlordWinRate,
      farmerWinRate,
      perspectiveWinRate: isLandlordPerspective ? landlordWinRate : farmerWinRate,
      advantage: landlordWinRate - 50,
    };
  }

  // In endgame, leverage fast Alpha-Beta exact win/loss resolution for Chess.com-level accuracy
  const maxHand = Math.max(state.hands[0].length, state.hands[1].length, state.hands[2].length);
  const totalCards = state.hands[0].length + state.hands[1].length + state.hands[2].length;
  if (state.phase === 'PLAYING' && maxHand <= 7 && totalCards <= 18) {
    const solved = solveEndgameAlphaBeta(state, state.currentTurn, 4000, 35);
    if (solved && (solved.solvedOutcome === 'WIN' || solved.solvedOutcome === 'LOSS')) {
      const currentIsLandlord = state.currentTurn === landlord;
      const landlordWins =
        (currentIsLandlord && solved.solvedOutcome === 'WIN') ||
        (!currentIsLandlord && solved.solvedOutcome === 'LOSS');
      const landlordWinRate = landlordWins ? 97 : 3;
      const farmerWinRate = 100 - landlordWinRate;
      return {
        landlordWinRate,
        farmerWinRate,
        perspectiveWinRate: isLandlordPerspective ? landlordWinRate : farmerWinRate,
        advantage: landlordWinRate - 50,
      };
    }
  }

  // Neural win-rate evaluation via loaded DouZero-WP model
  if (state.phase === 'PLAYING' && state.landlordSeat !== null) {
    const actingSeat = state.currentTurn;
    const actingRole = getDouZeroRole(actingSeat, state.landlordSeat);
    const neuralModel = getLoadedDouZeroModel(actingRole);
    if (neuralModel) {
      const prevPattern = state.lastPlay?.pattern ?? null;
      const actionBits = generateCandidateMoves(state.hands[actingSeat], prevPattern).map((p) =>
        cardsToActiveBits(p.cards),
      );
      if (prevPattern !== null) {
        actionBits.push([]);
      }
      if (actionBits.length > 0) {
        const encoded = encodeDouZeroState(state, actingSeat, true);
        const qValues = evaluateDouZeroCandidates(
          neuralModel,
          encoded.z,
          encoded.xNoAction,
          actionBits,
        );
        let maxQ = -Infinity;
        for (let i = 0; i < qValues.length; i++) {
          if (qValues[i] > maxQ) maxQ = qValues[i];
        }
        const actingWinRate = clamp(
          douZeroQToWinProb(maxQ, neuralModel.objective, state.bombCount + state.rocketCount) * 100,
          2,
          98,
        );
        const landlordWinRate =
          Math.round((actingRole === 'landlord' ? actingWinRate : 100 - actingWinRate) * 10) / 10;
        const farmerWinRate = Math.round((100 - landlordWinRate) * 10) / 10;
        return {
          landlordWinRate,
          farmerWinRate,
          perspectiveWinRate: isLandlordPerspective ? landlordWinRate : farmerWinRate,
          advantage: Math.round((landlordWinRate - 50) * 10) / 10,
        };
      }
    }
  }

  return evaluateWinRateQuickFallback(state, perspectiveSeat);
}

/**
 * Pure <1ms heuristic win-rate estimation (no PIMC, no Alpha-Beta, safe as Worker-timeout fallback).
 */
export function evaluateWinRateQuickFallback(
  state: GameState,
  perspectiveSeat: Seat = 0,
): WinRateEvaluation {
  const landlord = state.landlordSeat ?? 0;
  const isLandlordPerspective = perspectiveSeat === landlord;

  if (state.phase === 'FINISHED' && state.settlement) {
    const landlordWinRate = state.settlement.winnerRole === 'landlord' ? 100 : 0;
    const farmerWinRate = 100 - landlordWinRate;
    return {
      landlordWinRate,
      farmerWinRate,
      perspectiveWinRate: isLandlordPerspective ? landlordWinRate : farmerWinRate,
      advantage: landlordWinRate - 50,
    };
  }

  const f1 = nextSeat(landlord);
  const f2 = nextSeat(f1);

  const dL = decomposeHand(state.hands[landlord]);
  const d1 = decomposeHand(state.hands[f1]);
  const d2 = decomposeHand(state.hands[f2]);

  const lControlBonus = state.currentTurn === landlord && state.lastPlay === null ? 4.5 : 0;
  const fControlBonus = state.currentTurn !== landlord && state.lastPlay === null ? 4.5 : 0;

  const lUrgency = state.hands[landlord].length <= 2 ? (3 - state.hands[landlord].length) * 6 : 0;
  const minFarmerLen = Math.min(state.hands[f1].length, state.hands[f2].length);
  const fUrgency = minFarmerLen <= 2 ? (3 - minFarmerLen) * 6 : 0;

  const landlordScore = dL.handValue + lControlBonus + lUrgency - state.hands[landlord].length * 0.5;
  const bestFarmer = Math.max(d1.handValue, d2.handValue);
  const supportFarmer = Math.min(d1.handValue, d2.handValue);
  const farmerScore =
    bestFarmer + (supportFarmer - 12) * 0.25 + fControlBonus + fUrgency - minFarmerLen * 0.5;

  const diff = landlordScore - farmerScore;
  const rawProb = sigmoid(diff / 12);
  const landlordWinRate = Math.round(clamp(rawProb * 100, 2, 98) * 10) / 10;
  const farmerWinRate = Math.round((100 - landlordWinRate) * 10) / 10;

  return {
    landlordWinRate,
    farmerWinRate,
    perspectiveWinRate: isLandlordPerspective ? landlordWinRate : farmerWinRate,
    advantage: Math.round((landlordWinRate - 50) * 10) / 10,
  };
}

function buildCoachExplanation(
  state: GameState,
  seat: Seat,
  decision: ReturnType<typeof chooseBestMove>,
): { reason: string; tags: string[] } {
  const landlordSeat = state.landlordSeat ?? 0;
  const pos = getPlayerPosition(seat, landlordSeat);
  const hand = state.hands[seat];
  const prevPlay = state.lastPlay;
  const label = formatPatternLabel(decision.pattern);
  const tags: string[] = [];

  if (!decision.isPass && decision.cards.length === hand.length) {
    tags.push('必胜收尾');
    return {
      reason: `推荐出${label}：一手出完直接锁定本局胜利。`,
      tags,
    };
  }

  if (decision.usedEndgameSolver && decision.solvedOutcome === 'WIN') {
    tags.push('残局算杀');
    const actionText = decision.isPass ? '不要' : `出${label}`;
    return {
      reason: `推荐${actionText}：残局推演确认此手为必胜算杀路线，可确保掌控最终牌权。`,
      tags,
    };
  }

  if (decision.isPass) {
    if (pos !== 'landlord' && prevPlay && prevPlay.seat !== landlordSeat) {
      tags.push('队友配合');
      const mateCards = state.hands[prevPlay.seat].length;
      return {
        reason: `推荐不要：队友牌权在手且仅剩 ${mateCards} 张，让出牌权避免内耗并保留大牌拦截地主。`,
        tags,
      };
    }
    if (prevPlay && generateCandidateMoves(hand, prevPlay.pattern).length === 0) {
      tags.push('要不起');
      return {
        reason: `推荐不要：当前手牌没有能压过${formatPatternLabel(prevPlay.pattern)}的牌型，只能选择过牌等待下一轮机会。`,
        tags,
      };
    }
    if (decision.usedNeuralSearch && (decision.searchMeanWinProb ?? 1) <= 0.05) {
      tags.push('止损过牌', '劣势防炸');
      return {
        reason:
          '推荐不要：多世界推演显示强行压牌仍难逆转且会放大翻倍风险，选择过牌劣势防炸止损，可最小化本局损失。',
        tags,
      };
    }
    const isLowWinStopLoss =
      (decision.neuralWinProb !== undefined && decision.neuralWinProb <= 0.1) ||
      (decision.neuralObjective === 'ADP' &&
        decision.neuralRawQ !== undefined &&
        decision.neuralRawQ <= -1.0) ||
      (decision.usedNeuralSearch &&
        decision.searchMeanWinProb !== undefined &&
        decision.searchMeanWinProb <= 0.1) ||
      (decision.usedEndgameSolver && decision.solvedOutcome === 'LOSS');
    if (isLowWinStopLoss) {
      tags.push('止损过牌', '劣势防炸');
      return {
        reason:
          '推荐不要：当前胜率处于明显劣势，强行压牌难以夺回牌权且易放大炸弹/翻倍风险，建议过牌劣势防炸止损。',
        tags,
      };
    }
    tags.push('保留牌力');
    return {
      reason: '推荐不要：当前强行压牌会拆散核心牌型或消耗控制牌，暂避锋芒等待反击时机。',
      tags,
    };
  }

  const pattern = decision.pattern!;

  const ext = computeExternalRemainingCounts(hand, state.moveHistory);
  const boss = isBossPattern(pattern, ext, true);
  const bossNoBomb = isBossPattern(pattern, ext, false);

  if (pos === 'landlord_up' && prevPlay === null) {
    const downSeat = nextSeat(landlordSeat);
    const downCards = state.hands[downSeat].length;
    if (downCards === 1 && pattern.type === 'SINGLE') {
      tags.push('送牌放行', '队友配合');
      return {
        reason: `推荐出${label}：地主下家队友仅剩 1 张单牌，主动放小单送队友走牌获胜。`,
        tags,
      };
    }
    if (downCards === 2 && pattern.type === 'PAIR') {
      tags.push('送牌放行', '队友配合');
      return {
        reason: `推荐出${label}：队友仅剩 2 张，优先送小对子助队友跑牌冲刺。`,
        tags,
      };
    }
    if (pattern.type === 'SINGLE' && pattern.mainRank >= Rank.JACK && pattern.mainRank <= Rank.ACE) {
      tags.push('守门顶牌');
      return {
        reason: `推荐出${label}：你是地主上家，需顶出大牌阻止地主顺过小单张。`,
        tags,
      };
    }
  }

  const oppSeats: Seat[] =
    pos === 'landlord' ? [nextSeat(landlordSeat), nextSeat(nextSeat(landlordSeat))] : [landlordSeat];
  const minOppCards = Math.min(...oppSeats.map((s) => state.hands[s].length));
  const maxOppCards = Math.max(...oppSeats.map((s) => state.hands[s].length));
  if (minOppCards <= 2) {
    tags.push(minOppCards === 1 ? '防报单' : '防报双');
    if (prevPlay === null && pattern.type !== 'SINGLE') {
      return {
        reason: `推荐出${label}：对手已报${minOppCards === 1 ? '单' : '双'}，改走复合牌型封堵对手出牌机会。`,
        tags,
      };
    }
    return {
      reason: `推荐出${label}：对手仅剩 ${minOppCards} 张牌，必须强势压制防止其逃脱。`,
      tags,
    };
  }

  if (pattern.type === 'BOMB' || pattern.type === 'ROCKET') {
    tags.push('抢占牌权');
    return {
      reason: `推荐出${label}：果断炸断对手节奏抢回先手牌权，同时提升本局倍数。`,
      tags,
    };
  }

  if (decision.usedNeuralSearch) {
    if (boss && (decision.searchCvarWinProb ?? 0) >= 0.99) {
      tags.push('必胜锁定', '无炸安全');
      return {
        reason: `推荐出${label}：记牌确认外面已无炸弹与王炸，此手无人能管，残局多世界推演全胜锁定胜局。`,
        tags,
      };
    }
    if (decision.neuralSearchOverrodePrior) {
      const bombThreat = hasOpponentBombOrRocketThreat(ext, maxOppCards);
      tags.push('残局推演', bombThreat ? '防炸最优' : '胜率最优');
      return {
        reason: bombThreat
          ? `推荐出${label}：结合记牌与多世界残局推演，此手在防范潜在炸弹时容错率最高（最坏情形胜率 ${Math.round((decision.searchCvarWinProb ?? 0) * 100)}%），综合胜率优于直接耗尽大牌。`
          : `推荐出${label}：多世界残局推演确认此手在后续攻防转换中综合胜率最高。`,
        tags,
      };
    }
  }

  if (boss) {
    tags.push('绝对牌权');
    return {
      reason: `推荐出${label}：记牌确认外面已无炸弹及更大同牌型，打出后可稳稳收回先手权。`,
      tags,
    };
  }

  if (pattern.cards.length >= 4) {
    tags.push('减少手数');
    return {
      reason: `推荐出${label}：高效消耗多张弱牌并大幅减少出牌手数，保持手牌结构完整。`,
      tags,
    };
  }

  if (bossNoBomb) {
    tags.push('抢占先手', '注意防炸');
    return {
      reason: `推荐出${label}：同牌型外面已无更大牌可压，可争取收回先手权（留意对手潜在炸弹）。`,
      tags,
    };
  }

  const playedIds = new Set(decision.cards.map((c) => c.id));
  const hasTwo = hand.some((c) => !playedIds.has(c.id) && c.rank === Rank.TWO);
  const hasJoker = hand.some((c) => !playedIds.has(c.id) && c.rank >= Rank.SMALL_JOKER);
  const controlText = hasTwo && hasJoker ? '2 与王牌' : hasTwo ? '2' : hasJoker ? '王牌' : '';
  tags.push('稳健推进');
  return {
    reason:
      controlText && pattern.mainRank < Rank.TWO
        ? `推荐出${label}：顺势推进手牌轮次，同时保留 ${controlText} 用于后续控场。`
        : `推荐出${label}：按当前最优牌序推进手牌轮次，保持手牌结构流畅。`,
    tags,
  };
}

/**
 * Provide live Master AI coach recommendation, tactical Chinese explanation, and projected win rate.
 */
export function analyzeCoachRecommendation(
  state: GameState,
  seat: Seat,
  rng: () => number = Math.random,
): CoachAdvice {
  const decision = chooseBestMove(state, seat, 'master', rng);
  const currentWinRate = evaluateWinRate(state, seat).perspectiveWinRate;

  let projectedWinRate = currentWinRate;
  try {
    const nextState = decision.isPass
      ? applyPassTurn(state, seat)
      : applyPlayCards(state, seat, decision.cards);
    projectedWinRate = evaluateWinRate(nextState, seat).perspectiveWinRate;
  } catch {
    projectedWinRate = currentWinRate;
  }

  const { reason, tags } = buildCoachExplanation(state, seat, decision);

  return {
    isPass: decision.isPass,
    cards: decision.cards,
    pattern: decision.pattern,
    reason,
    tags,
    currentWinRate,
    projectedWinRate,
  };
}

/**
 * Strictly <5ms deterministic rule-based coach fallback (never runs PIMC or Alpha-Beta on main thread).
 */
export function analyzeCoachQuickFallback(state: GameState, seat: Seat): CoachAdvice {
  const hand = state.hands[seat];
  const prevPattern = state.lastPlay?.pattern ?? null;
  const currentWinRate = evaluateWinRateQuickFallback(state, seat).perspectiveWinRate;
  const legalPlays = findBeatingPlays(hand, prevPattern);

  if (legalPlays.length === 0) {
    return {
      isPass: true,
      cards: [],
      pattern: null,
      reason: '极速规则建议：当前无大于上家的合法牌型，建议过牌保留手牌结构。',
      tags: ['极速规则建议', '过牌'],
      currentWinRate,
      projectedWinRate: currentWinRate,
    };
  }

  // Prefer finishing move first; otherwise prefer non-bomb/non-rocket with lowest mainRank (longest for leads)
  const finishMove = legalPlays.find((p) => p.cards.length === hand.length);
  const nonBomb = legalPlays.filter((p) => p.type !== 'BOMB' && p.type !== 'ROCKET');
  const pool = nonBomb.length > 0 ? nonBomb : legalPlays;
  const sorted = [...pool].sort((a, b) =>
    prevPattern === null
      ? b.cards.length - a.cards.length || a.mainRank - b.mainRank
      : a.mainRank - b.mainRank,
  );
  const chosen = finishMove ?? sorted[0];

  const isTeammateLead =
    prevPattern !== null &&
    state.lastPlay !== null &&
    state.landlordSeat !== null &&
    seat !== state.landlordSeat &&
    state.lastPlay.seat !== state.landlordSeat;
  const onlyHeavyPlay = nonBomb.length === 0 && !finishMove;

  if (prevPattern !== null && (onlyHeavyPlay || (isTeammateLead && chosen.mainRank >= Rank.ACE))) {
    return {
      isPass: true,
      cards: [],
      pattern: null,
      reason: isTeammateLead
        ? '极速规则建议：队友正在控场且手牌较大，建议顺牌过过节省大牌。'
        : '极速规则建议：仅剩炸弹/王炸可管，当前手牌不必强行拆炸，建议保留反手威慑。',
      tags: ['极速规则建议', '让牌'],
      currentWinRate,
      projectedWinRate: currentWinRate,
    };
  }

  const label = formatPatternLabel(chosen);
  return {
    isPass: false,
    cards: chosen.cards,
    pattern: chosen,
    reason: finishMove
      ? `极速规则建议：出${label}，一手走完直接获胜。`
      : prevPattern === null
        ? `极速规则建议：先手顺出${label}，优先清理手牌轮次。`
        : `极速规则建议：用较小成本${label}接管牌权并保持阵型完整。`,
    tags: ['极速规则建议'],
    currentWinRate,
    projectedWinRate: currentWinRate,
  };
}

function sameMove(
  aPass: boolean,
  aPattern: HandPattern | null,
  bPass: boolean,
  bPattern: HandPattern | null,
): boolean {
  if (aPass !== bPass) return false;
  if (aPass && bPass) return true;
  if (!aPattern || !bPattern) return false;
  return (
    aPattern.type === bPattern.type &&
    aPattern.mainRank === bPattern.mainRank &&
    aPattern.chainLength === bPattern.chainLength &&
    aPattern.length === bPattern.length
  );
}

interface BlunderEvaluation {
  shouldFlag: boolean;
  winRateBefore: number;
  winRateAfterActual: number;
  winRateAfterBest: number;
  winRateDrop: number;
}

function evaluateBlunderSameSource(
  preState: GameState,
  targetSeat: Seat,
  move: GameState['moveHistory'][number],
  best: AIMoveDecision,
): BlunderEvaluation {
  const landlord = preState.landlordSeat!;
  const handLen = preState.hands[targetSeat].length;
  const isOneTurnWin = !best.isPass && best.cards.length === handLen;
  const usedExactAlphaBeta = Boolean(best.usedEndgameSolver && best.solvedOutcome === 'WIN');

  if (isOneTurnWin || usedExactAlphaBeta) {
    const winRateBefore = evaluateWinRate(preState, targetSeat).perspectiveWinRate;
    const winRateAfterBest = isOneTurnWin ? 100 : 97;
    const afterActual = move.isPass
      ? applyPassTurn(preState, targetSeat)
      : applyPlayCards(preState, targetSeat, move.cards);

    let winRateAfterActual: number;
    if (afterActual.phase === 'FINISHED') {
      winRateAfterActual = evaluateWinRate(afterActual, targetSeat).perspectiveWinRate;
    } else {
      const solvedActual = solveEndgameAlphaBeta(afterActual, afterActual.currentTurn, 4000, 35);
      if (solvedActual && (solvedActual.solvedOutcome === 'WIN' || solvedActual.solvedOutcome === 'LOSS')) {
        const actingIsLandlord = afterActual.currentTurn === landlord;
        const landlordWins =
          (actingIsLandlord && solvedActual.solvedOutcome === 'WIN') ||
          (!actingIsLandlord && solvedActual.solvedOutcome === 'LOSS');
        winRateAfterActual = targetSeat === landlord ? (landlordWins ? 97 : 3) : landlordWins ? 3 : 97;
      } else {
        winRateAfterActual = evaluateWinRate(afterActual, targetSeat).perspectiveWinRate;
      }
    }

    const winRateDrop = Math.round((winRateAfterBest - winRateAfterActual) * 10) / 10;
    return {
      shouldFlag: winRateDrop >= 4,
      winRateBefore,
      winRateAfterActual,
      winRateAfterBest,
      winRateDrop,
    };
  }

  const role = getDouZeroRole(targetSeat, landlord);
  const neuralModel = getLoadedDouZeroModel(role);
  if (best.usedNeuralModel && neuralModel) {
    // Evaluate best and actual on the exact same preState & targetSeat perspective (never cross-seat).
    const encoded = encodeDouZeroState(preState, targetSeat, true);
    const qPair = evaluateDouZeroCandidates(neuralModel, encoded.z, encoded.xNoAction, [
      cardsToActiveBits(best.cards),
      cardsToActiveBits(move.cards),
    ]);
    const qBest = qPair[0];
    const qActual = qPair[1];
    const initBombs = preState.bombCount + preState.rocketCount;
    const qBestProb = douZeroQToWinProb(qBest, neuralModel.objective, initBombs);
    const qActualProb = douZeroQToWinProb(qActual, neuralModel.objective, initBombs);

    const bestStat = best.usedNeuralSearch
      ? best.searchCandidateStats?.find((s) => sameMove(s.isPass, s.pattern, best.isPass, best.pattern))
      : undefined;
    const actualStat = best.usedNeuralSearch
      ? best.searchCandidateStats?.find((s) => sameMove(s.isPass, s.pattern, move.isPass, move.pattern))
      : undefined;

    let bestWinProb: number;
    let actualWinProb: number;
    let adpExtraLoss = 0;

    if (bestStat && actualStat) {
      bestWinProb = bestStat.meanWinProb;
      actualWinProb = actualStat.meanWinProb;
      adpExtraLoss = neuralModel.objective === 'ADP' ? bestStat.meanUtility - actualStat.meanUtility : 0;
    } else if (best.usedNeuralSearch && best.neuralSearchOverrodePrior && best.searchMeanWinProb !== undefined) {
      bestWinProb = best.searchMeanWinProb;
      actualWinProb = qActualProb;
      adpExtraLoss = neuralModel.objective === 'ADP' ? qBest - qActual : 0;
    } else {
      bestWinProb = qBestProb;
      actualWinProb = qActualProb;
      adpExtraLoss = neuralModel.objective === 'ADP' ? qBest - qActual : 0;
    }

    const winRateAfterBest = Math.round(bestWinProb * 1000) / 10;
    const winRateAfterActual = Math.round(actualWinProb * 1000) / 10;
    const winRateDrop = Math.round((winRateAfterBest - winRateAfterActual) * 10) / 10;

    const isActualBomb =
      !move.isPass && (move.pattern?.type === 'BOMB' || move.pattern?.type === 'ROCKET');
    const isDeadLost = bestWinProb <= 0.05;
    if (isDeadLost) {
      if (isActualBomb && adpExtraLoss >= 0.4) {
        const qBestRate = Math.round(qBestProb * 1000) / 10;
        const qActualRate = Math.round(qActualProb * 1000) / 10;
        const qDrop = Math.round((qBestRate - qActualRate) * 10) / 10;
        const useSearchRates = winRateDrop >= qDrop;
        return {
          shouldFlag: true,
          winRateBefore: useSearchRates ? winRateAfterBest : qBestRate,
          winRateAfterActual: useSearchRates ? winRateAfterActual : qActualRate,
          winRateAfterBest: useSearchRates ? winRateAfterBest : qBestRate,
          winRateDrop: Math.max(winRateDrop, qDrop, 0),
        };
      }
      return {
        shouldFlag: false,
        winRateBefore: winRateAfterBest,
        winRateAfterActual,
        winRateAfterBest,
        winRateDrop,
      };
    }

    return {
      shouldFlag: winRateDrop >= 4,
      winRateBefore: winRateAfterBest,
      winRateAfterActual,
      winRateAfterBest,
      winRateDrop,
    };
  }

  // Non-neural heuristic fallback (only when DouZero models are not loaded)
  const winRateBefore = evaluateWinRate(preState, targetSeat).perspectiveWinRate;
  const afterActual = move.isPass
    ? applyPassTurn(preState, targetSeat)
    : applyPlayCards(preState, targetSeat, move.cards);
  const afterBest = best.isPass
    ? applyPassTurn(preState, targetSeat)
    : applyPlayCards(preState, targetSeat, best.cards);
  const winRateAfterActual = evaluateWinRate(afterActual, targetSeat).perspectiveWinRate;
  const winRateAfterBest = evaluateWinRate(afterBest, targetSeat).perspectiveWinRate;
  const winRateDrop = Math.round((winRateAfterBest - winRateAfterActual) * 10) / 10;

  return {
    shouldFlag: winRateDrop >= 4,
    winRateBefore,
    winRateAfterActual,
    winRateAfterBest,
    winRateDrop,
  };
}

/**
 * Inspect `state.moveHistory` from the perspective of `targetSeat` and surface the top 1..3 blunders.
 */
export function analyzeMatchBlunders(
  state: GameState,
  targetSeat: Seat = 0,
  maxBlunders = 3,
): BlunderReport[] {
  if (state.landlordSeat === null) return [];

  const reports: BlunderReport[] = [];

  for (let i = 0; i < state.moveHistory.length; i++) {
    const move = state.moveHistory[i];
    if (move.seat !== targetSeat) continue;

    const prevMove = i > 0 ? state.moveHistory[i - 1] : null;
    const inferredPassCount = move.lastPlayBefore === null ? 0 : prevMove?.isPass ? 1 : 0;

    const preState: GameState = {
      ...state,
      phase: 'PLAYING',
      hands: [
        [...move.handsSnapshot[0]],
        [...move.handsSnapshot[1]],
        [...move.handsSnapshot[2]],
      ],
      currentTurn: targetSeat,
      lastPlay: move.lastPlayBefore,
      passCount: inferredPassCount,
      moveHistory: state.moveHistory.slice(0, i),
      settlement: null,
    };

    const best = chooseBestMove(preState, targetSeat, 'master', Math.random, { openHand: true });
    if (sameMove(move.isPass, move.pattern, best.isPass, best.pattern)) {
      continue;
    }

    const evaluation = evaluateBlunderSameSource(preState, targetSeat, move, best);
    if (evaluation.shouldFlag) {
      const { reason } = buildCoachExplanation(preState, targetSeat, best);
      reports.push({
        moveIndex: move.index,
        seat: targetSeat,
        actualIsPass: move.isPass,
        actualCards: move.cards,
        actualPattern: move.pattern,
        bestIsPass: best.isPass,
        bestCards: best.cards,
        bestPattern: best.pattern,
        winRateBefore: evaluation.winRateBefore,
        winRateAfterActual: evaluation.winRateAfterActual,
        winRateAfterBest: evaluation.winRateAfterBest,
        winRateDrop: evaluation.winRateDrop,
        reason,
      });
    }
  }

  return reports.sort((a, b) => b.winRateDrop - a.winRateDrop).slice(0, maxBlunders);
}
