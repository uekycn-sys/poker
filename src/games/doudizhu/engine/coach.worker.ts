import { GameState, Seat } from './types';
import {
  CoachAdvice,
  WinRateEvaluation,
  analyzeCoachRecommendation,
  evaluateWinRate,
} from './coach';

export type CoachWorkerRequest =
  | { id: number; type: 'EVALUATE_WIN_RATE'; state: GameState; perspectiveSeat: Seat }
  | { id: number; type: 'COACH_ANALYZE'; state: GameState; seat: Seat };

export type CoachWorkerResponse =
  | { id: number; type: 'EVALUATE_WIN_RATE'; result: WinRateEvaluation }
  | { id: number; type: 'COACH_ANALYZE'; result: CoachAdvice }
  | { id: number; type: 'ERROR'; error: string };

/**
 * Isolated lightweight worker dedicated exclusively to Doudizhu coach & win-rate queries.
 * Never loads 54MB DouZero weights or waits behind AI turn moves.
 */
self.onmessage = (event: MessageEvent<CoachWorkerRequest>) => {
  const req = event.data;
  try {
    switch (req.type) {
      case 'EVALUATE_WIN_RATE': {
        const result = evaluateWinRate(req.state, req.perspectiveSeat);
        self.postMessage({ id: req.id, type: req.type, result } satisfies CoachWorkerResponse);
        break;
      }
      case 'COACH_ANALYZE': {
        const result = analyzeCoachRecommendation(req.state, req.seat);
        self.postMessage({ id: req.id, type: req.type, result } satisfies CoachWorkerResponse);
        break;
      }
    }
  } catch (err) {
    self.postMessage({
      id: req.id,
      type: 'ERROR',
      error: err instanceof Error ? err.message : String(err),
    } satisfies CoachWorkerResponse);
  }
};
