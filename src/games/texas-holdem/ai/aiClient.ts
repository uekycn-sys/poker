import { HandState, HoldemCard } from '../engine/types';
import { CoachAnalysis, analyzeCoachQuickFallback, evaluateEquityQuickFallback } from './coach';
import { AiDecision, decideAiAction } from './decision';
import { EquityResult } from './equity';
import { AiPersona } from './personas';
import {
  createResilientWorkerClient,
  type WorkerRequestOptions,
} from '../../../shared/workers/resilientWorker';
import type { HoldemWorkerRequest, HoldemWorkerResponse } from './ai.worker';
import type { HoldemCoachWorkerRequest, HoldemCoachWorkerResponse } from './coach.worker';

export type HoldemAIRequestOptions = WorkerRequestOptions;

const workerClient = createResilientWorkerClient<HoldemWorkerRequest, HoldemWorkerResponse>(
  () =>
    new Worker(new URL('./ai.worker.ts', import.meta.url), {
      type: 'module',
    }),
  12000,
);

const coachWorkerClient = createResilientWorkerClient<HoldemCoachWorkerRequest, HoldemCoachWorkerResponse>(
  () =>
    new Worker(new URL('./coach.worker.ts', import.meta.url), {
      type: 'module',
    }),
  3500,
);

export function cancelHoldemAIRequests(): number {
  return (
    workerClient.cancelPendingRequests({ terminateBusyWorker: true }) +
    coachWorkerClient.cancelPendingRequests({ terminateBusyWorker: false })
  );
}

export function resetHoldemAIWorker(): void {
  workerClient.resetWorker();
  coachWorkerClient.resetWorker();
}

export function requestAiDecision(
  state: HandState,
  seat: number,
  persona: AiPersona,
  iterations = 1000,
  requestOptions?: HoldemAIRequestOptions,
): Promise<AiDecision> {
  return workerClient.call(
    (id) => ({ id, type: 'DECIDE_AI', state, seat, persona, iterations }),
    // Never run heavy Monte Carlo on main thread on Worker timeout
    () => decideAiAction(state, seat, persona, { iterations: 12 }),
    requestOptions,
  );
}

export function requestCoachAnalysis(
  state: HandState,
  heroSeat: number,
  personasBySeat: Record<number, AiPersona>,
  iterations = 1200,
  requestOptions?: HoldemAIRequestOptions,
): Promise<CoachAnalysis> {
  return coachWorkerClient.call(
    (id) => ({ id, type: 'COACH_ANALYZE', state, heroSeat, personasBySeat, iterations }),
    () => analyzeCoachQuickFallback(state, heroSeat),
    { supersedingKey: 'holdem-coach', timeoutMs: 3500, ...requestOptions },
  );
}

export function requestEquity(
  heroCards: readonly HoldemCard[],
  boardCards: readonly HoldemCard[],
  numOpponents: number,
  iterations = 1200,
  requestOptions?: HoldemAIRequestOptions,
): Promise<EquityResult> {
  return coachWorkerClient.call(
    (id) => ({
      id,
      type: 'CALC_EQUITY',
      heroCards: [...heroCards],
      boardCards: [...boardCards],
      numOpponents,
      iterations,
    }),
    () => evaluateEquityQuickFallback(heroCards, boardCards),
    { supersedingKey: 'holdem-equity', timeoutMs: 3500, ...requestOptions },
  );
}
