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
import {
  NeuralWarmupStatus,
  configureDouZeroBaseUrl,
  ensureDouZeroModel,
  warmupDouZeroModels,
} from './douzeroRegistry';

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
          await ensureDouZeroModel(getDouZeroRole(req.seat, req.state.landlordSeat), req.modelBaseUrl);
        }
        const result = chooseBestMove(req.state, req.seat, req.difficulty, Math.random, req.options);
        self.postMessage({ id: req.id, type: req.type, result } satisfies AIWorkerResponse);
        break;
      }
      case 'DECIDE_BID': {
        if (req.difficulty !== 'casual') {
          await ensureDouZeroModel('landlord', req.modelBaseUrl);
        }
        const result = decideBidAction(req.state, req.seat, req.difficulty);
        self.postMessage({ id: req.id, type: req.type, result } satisfies AIWorkerResponse);
        break;
      }
      case 'DECIDE_DOUBLE': {
        if (req.difficulty !== 'casual' && req.state.landlordSeat === req.seat) {
          await ensureDouZeroModel('landlord', req.modelBaseUrl);
        }
        const result = decideDoubleChoice(req.state, req.seat, req.difficulty);
        self.postMessage({ id: req.id, type: req.type, result } satisfies AIWorkerResponse);
        break;
      }
      case 'EVALUATE_WIN_RATE': {
        if (req.state.phase === 'PLAYING' && req.state.landlordSeat !== null) {
          await ensureDouZeroModel(
            getDouZeroRole(req.state.currentTurn, req.state.landlordSeat),
            req.modelBaseUrl,
          );
        }
        const result = evaluateWinRate(req.state, req.perspectiveSeat);
        self.postMessage({ id: req.id, type: req.type, result } satisfies AIWorkerResponse);
        break;
      }
      case 'COACH_ANALYZE': {
        if (req.state.landlordSeat !== null) {
          await Promise.all([
            ensureDouZeroModel(getDouZeroRole(req.seat, req.state.landlordSeat), req.modelBaseUrl),
            ensureDouZeroModel(
              getDouZeroRole(req.state.currentTurn, req.state.landlordSeat),
              req.modelBaseUrl,
            ),
          ]);
        }
        const result = analyzeCoachRecommendation(req.state, req.seat);
        self.postMessage({ id: req.id, type: req.type, result } satisfies AIWorkerResponse);
        break;
      }
      case 'ANALYZE_BLUNDERS': {
        if (req.state.landlordSeat !== null) {
          await ensureDouZeroModel(
            getDouZeroRole(req.targetSeat, req.state.landlordSeat),
            req.modelBaseUrl,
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
