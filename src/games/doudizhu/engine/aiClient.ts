import { BidAction, DoubleChoice, GameState, Seat } from './types';
import {
  AIDifficulty,
  AIMoveDecision,
  ChooseMoveOptions,
  chooseBestMove,
  decideBidAction,
  decideDoubleChoice,
} from './ai';
import {
  BlunderReport,
  CoachAdvice,
  WinRateEvaluation,
  analyzeCoachRecommendation,
  analyzeMatchBlunders,
  evaluateWinRate,
} from './coach';
import {
  NeuralWarmupStatus,
  getLoadedDouZeroRoles,
  isDouZeroReady,
  warmupDouZeroModels,
} from './douzeroRegistry';
import {
  createResilientWorkerClient,
  type WorkerRequestOptions,
} from '../../../shared/workers/resilientWorker';
import type { AIWorkerRequest, AIWorkerResponse } from './ai.worker';

export type DoudizhuAIRequestOptions = WorkerRequestOptions;

const WORKER_TIMEOUT_MS = 10000;

const workerClient = createResilientWorkerClient<AIWorkerRequest, AIWorkerResponse>(
  () => new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' }),
  WORKER_TIMEOUT_MS,
);

function getModelBaseUrl(): string {
  if (typeof window === 'undefined' || !window.location) return '';
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';
  return new URL(`${base}models/douzero/`, window.location.href).href;
}

let cachedWarmupStatus: NeuralWarmupStatus = {
  ready: false,
  loadedRoles: [],
  loadMs: 0,
};
let inflightWarmup: Promise<NeuralWarmupStatus> | null = null;
const warmupListeners = new Set<(status: NeuralWarmupStatus) => void>();

function notifyWarmupStatus(status: NeuralWarmupStatus): void {
  cachedWarmupStatus = status;
  for (const listener of warmupListeners) {
    listener(status);
  }
}

export function getNeuralWarmupStatus(): NeuralWarmupStatus {
  if (cachedWarmupStatus.ready) return cachedWarmupStatus;
  if (isDouZeroReady()) {
    return { ready: true, loadedRoles: getLoadedDouZeroRoles(), loadMs: cachedWarmupStatus.loadMs };
  }
  return cachedWarmupStatus;
}

export function subscribeNeuralWarmupStatus(
  listener: (status: NeuralWarmupStatus) => void,
): () => void {
  warmupListeners.add(listener);
  return () => {
    warmupListeners.delete(listener);
  };
}

export function warmupDoudizhuNeuralAI(): Promise<NeuralWarmupStatus> {
  if (cachedWarmupStatus.ready) {
    return Promise.resolve(cachedWarmupStatus);
  }
  if (inflightWarmup) return inflightWarmup;

  const modelBaseUrl = getModelBaseUrl();
  if (!modelBaseUrl) {
    return Promise.resolve(getNeuralWarmupStatus());
  }

  inflightWarmup = workerClient
    .call(
      (id) => ({ id, type: 'WARMUP', modelBaseUrl }),
      () => ({
        ready: isDouZeroReady(),
        loadedRoles: getLoadedDouZeroRoles(),
        loadMs: 0,
      }),
      { timeoutMs: 25000 },
    )
    .then(async (status) => {
      if (!status.ready && typeof Worker === 'undefined') {
        const direct = await warmupDouZeroModels(modelBaseUrl);
        notifyWarmupStatus(direct);
        return direct;
      }
      notifyWarmupStatus(status);
      return status;
    })
    .catch(() => getNeuralWarmupStatus())
    .finally(() => {
      inflightWarmup = null;
    });

  return inflightWarmup;
}

export function cancelDoudizhuAIRequests(): number {
  return workerClient.cancelPendingRequests({ terminateBusyWorker: true });
}

export function resetDoudizhuAIWorker(): void {
  workerClient.resetWorker();
}

export function requestAIMove(
  state: GameState,
  seat: Seat,
  difficulty: AIDifficulty = 'master',
  options?: ChooseMoveOptions,
  requestOptions?: DoudizhuAIRequestOptions,
): Promise<AIMoveDecision> {
  const modelBaseUrl = getModelBaseUrl();
  return workerClient.call(
    (id) => ({ id, type: 'CHOOSE_MOVE', state, seat, difficulty, options, modelBaseUrl }),
    () => chooseBestMove(state, seat, difficulty, Math.random, options),
    requestOptions,
  );
}

export function requestAIBid(
  state: GameState,
  seat: Seat,
  difficulty: AIDifficulty = 'master',
  requestOptions?: DoudizhuAIRequestOptions,
): Promise<BidAction> {
  const modelBaseUrl = getModelBaseUrl();
  return workerClient.call(
    (id) => ({ id, type: 'DECIDE_BID', state, seat, difficulty, modelBaseUrl }),
    () => decideBidAction(state, seat, difficulty),
    requestOptions,
  );
}

export function requestAIDouble(
  state: GameState,
  seat: Seat,
  difficulty: AIDifficulty = 'master',
  requestOptions?: DoudizhuAIRequestOptions,
): Promise<DoubleChoice> {
  const modelBaseUrl = getModelBaseUrl();
  return workerClient.call(
    (id) => ({ id, type: 'DECIDE_DOUBLE', state, seat, difficulty, modelBaseUrl }),
    () => decideDoubleChoice(state, seat, difficulty),
    requestOptions,
  );
}

export function requestWinRate(
  state: GameState,
  perspectiveSeat: Seat = 0,
  requestOptions?: DoudizhuAIRequestOptions,
): Promise<WinRateEvaluation> {
  const modelBaseUrl = getModelBaseUrl();
  return workerClient.call(
    (id) => ({ id, type: 'EVALUATE_WIN_RATE', state, perspectiveSeat, modelBaseUrl }),
    () => evaluateWinRate(state, perspectiveSeat),
    { supersedingKey: 'doudizhu-win-rate', ...requestOptions },
  );
}

export function requestCoachAdvice(
  state: GameState,
  seat: Seat = 0,
  requestOptions?: DoudizhuAIRequestOptions,
): Promise<CoachAdvice> {
  const modelBaseUrl = getModelBaseUrl();
  return workerClient.call(
    (id) => ({ id, type: 'COACH_ANALYZE', state, seat, modelBaseUrl }),
    () => analyzeCoachRecommendation(state, seat),
    { supersedingKey: 'doudizhu-coach', ...requestOptions },
  );
}

export function requestBlunders(
  state: GameState,
  targetSeat: Seat = 0,
  maxBlunders = 3,
  requestOptions?: DoudizhuAIRequestOptions,
): Promise<BlunderReport[]> {
  const modelBaseUrl = getModelBaseUrl();
  return workerClient.call(
    (id) => ({ id, type: 'ANALYZE_BLUNDERS', state, targetSeat, maxBlunders, modelBaseUrl }),
    () => analyzeMatchBlunders(state, targetSeat, maxBlunders),
    { supersedingKey: 'doudizhu-blunders', ...requestOptions },
  );
}
