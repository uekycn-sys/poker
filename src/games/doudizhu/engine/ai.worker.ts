import { BidAction, DoubleChoice, GameState, Seat } from './types';
import { AIDifficulty, AIMoveDecision, ChooseMoveOptions, chooseBestMove, decideBidAction, decideDoubleChoice } from './ai';
import {
  BlunderReport,
  CoachAdvice,
  WinRateEvaluation,
  analyzeCoachRecommendation,
  analyzeMatchBlunders,
  evaluateWinRate,
} from './coach';
import { getDouZeroRole } from './douzeroEncoder';
import type { DouZeroRole } from './douzeroModel';
import {
  NeuralWarmupStatus,
  configureDouZeroBaseUrl,
  ensureDouZeroModel,
  getLoadedDouZeroModel,
  isDouZeroReady,
  warmupDouZeroModels,
} from './douzeroRegistry';

function waitBounded<T>(promise: Promise<T>, maxWaitMs: number): Promise<T | null> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, maxWaitMs);
    promise.then(
      (val) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(val);
        }
      },
      () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(null);
        }
      },
    );
  });
}

async function prepareRoleModelNonBlocking(
  role: DouZeroRole,
  baseUrl?: string,
  maxWaitMs = 2000,
): Promise<void> {
  if (baseUrl) configureDouZeroBaseUrl(baseUrl);
  if (!isDouZeroReady()) {
    void warmupDouZeroModels(baseUrl);
  }
  if (getLoadedDouZeroModel(role)) return;
  if (maxWaitMs <= 0) {
    void ensureDouZeroModel(role, baseUrl);
    return;
  }
  await waitBounded(ensureDouZeroModel(role, baseUrl), maxWaitMs);
}

export type AIWorkerRequest =
  | { id: number; type: 'WARMUP'; modelBaseUrl: string }
  | { id: number; type: 'CHOOSE_MOVE'; state: GameState; seat: Seat; difficulty: AIDifficulty; options?: ChooseMoveOptions; modelBaseUrl?: string }
  | { id: number; type: 'DECIDE_BID'; state: GameState; seat: Seat; difficulty: AIDifficulty; modelBaseUrl?: string }
  | { id: number; type: 'DECIDE_DOUBLE'; state: GameState; seat: Seat; difficulty: AIDifficulty; modelBaseUrl?: string }
  | { id: number; type: 'EVALUATE_WIN_RATE'; state: GameState; perspectiveSeat: Seat; modelBaseUrl?: string }
  | { id: number; type: 'COACH_ANALYZE'; state: GameState; seat: Seat; modelBaseUrl?: string }
  | { id: number; type: 'ANALYZE_BLUNDERS'; state: GameState; targetSeat: Seat; maxBlunders: number; modelBaseUrl?: string };

export type AIWorkerResponse =
  | { id: number; type: 'WARMUP'; result: NeuralWarmupStatus }
  | { id: number; type: 'CHOOSE_MOVE'; result: AIMoveDecision }
  | { id: number; type: 'DECIDE_BID'; result: BidAction }
  | { id: number; type: 'DECIDE_DOUBLE'; result: DoubleChoice }
  | { id: number; type: 'EVALUATE_WIN_RATE'; result: WinRateEvaluation }
  | { id: number; type: 'COACH_ANALYZE'; result: CoachAdvice }
  | { id: number; type: 'ANALYZE_BLUNDERS'; result: BlunderReport[] }
  | { id: number; type: 'ERROR'; error: string };

self.onmessage = async (event: MessageEvent<AIWorkerRequest>) => {
  const req = event.data;
  try {
    if (req.modelBaseUrl) {
      configureDouZeroBaseUrl(req.modelBaseUrl);
    }

    switch (req.type) {
      case 'WARMUP': {
        const result = await warmupDouZeroModels(req.modelBaseUrl);
        self.postMessage({ id: req.id, type: req.type, result } satisfies AIWorkerResponse);
        break;
      }
      case 'CHOOSE_MOVE': {
        if (req.state.landlordSeat !== null) {
          const role = getDouZeroRole(req.seat, req.state.landlordSeat);
          await prepareRoleModelNonBlocking(role, req.modelBaseUrl, 2000);
        }
        const result = chooseBestMove(req.state, req.seat, req.difficulty, Math.random, req.options);
        self.postMessage({ id: req.id, type: req.type, result } satisfies AIWorkerResponse);
        break;
      }
      case 'DECIDE_BID': {
        if (req.difficulty !== 'casual') {
          await prepareRoleModelNonBlocking('landlord', req.modelBaseUrl, 1800);
        }
        const result = decideBidAction(req.state, req.seat, req.difficulty);
        self.postMessage({ id: req.id, type: req.type, result } satisfies AIWorkerResponse);
        break;
      }
      case 'DECIDE_DOUBLE': {
        if (req.difficulty !== 'casual' && req.state.landlordSeat === req.seat) {
          await prepareRoleModelNonBlocking('landlord', req.modelBaseUrl, 1500);
        }
        const result = decideDoubleChoice(req.state, req.seat, req.difficulty);
        self.postMessage({ id: req.id, type: req.type, result } satisfies AIWorkerResponse);
        break;
      }
      case 'EVALUATE_WIN_RATE': {
        if (req.state.phase === 'PLAYING' && req.state.landlordSeat !== null) {
          await prepareRoleModelNonBlocking(
            getDouZeroRole(req.state.currentTurn, req.state.landlordSeat),
            req.modelBaseUrl,
            0,
          );
        }
        const result = evaluateWinRate(req.state, req.perspectiveSeat);
        self.postMessage({ id: req.id, type: req.type, result } satisfies AIWorkerResponse);
        break;
      }
      case 'COACH_ANALYZE': {
        if (req.state.landlordSeat !== null) {
          await prepareRoleModelNonBlocking(
            getDouZeroRole(req.seat, req.state.landlordSeat),
            req.modelBaseUrl,
            0,
          );
        }
        const result = analyzeCoachRecommendation(req.state, req.seat);
        self.postMessage({ id: req.id, type: req.type, result } satisfies AIWorkerResponse);
        break;
      }
      case 'ANALYZE_BLUNDERS': {
        if (req.state.landlordSeat !== null) {
          await prepareRoleModelNonBlocking(
            getDouZeroRole(req.targetSeat, req.state.landlordSeat),
            req.modelBaseUrl,
            3000,
          );
        }
        const result = analyzeMatchBlunders(req.state, req.targetSeat, req.maxBlunders);
        self.postMessage({ id: req.id, type: req.type, result } satisfies AIWorkerResponse);
        break;
      }
    }
  } catch (err) {
    self.postMessage({
      id: req.id,
      type: 'ERROR',
      error: err instanceof Error ? err.message : String(err),
    } satisfies AIWorkerResponse);
  }
};
