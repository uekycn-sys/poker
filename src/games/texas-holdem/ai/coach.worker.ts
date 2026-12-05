import { HandState } from '../engine/types';
import { CoachAnalysis, analyzeCoachSpot } from './coach';
import { EquityResult, calculateEquity } from './equity';
import { AiPersona } from './personas';

export type HoldemCoachWorkerRequest =
  | {
      id: number;
      type: 'COACH_ANALYZE';
      state: HandState;
      heroSeat: number;
      personasBySeat: Record<number, AiPersona>;
      iterations?: number;
    }
  | {
      id: number;
      type: 'CALC_EQUITY';
      heroCards: HandState['players'][number]['holeCards'];
      boardCards: HandState['communityCards'];
      numOpponents: number;
      iterations?: number;
    };

export type HoldemCoachWorkerResponse =
  | { id: number; type: 'COACH_ANALYZE'; result: CoachAnalysis }
  | { id: number; type: 'CALC_EQUITY'; result: EquityResult }
  | { id: number; type: 'ERROR'; error: string };

/**
 * Isolated Worker dedicated exclusively to Texas Hold'em live GTO coach & equity calculations.
 * Never queued behind AI opponent decision turns.
 */
self.onmessage = (event: MessageEvent<HoldemCoachWorkerRequest>) => {
  const req = event.data;
  try {
    switch (req.type) {
      case 'COACH_ANALYZE': {
        const result = analyzeCoachSpot(
          req.state,
          req.heroSeat,
          req.personasBySeat,
          req.iterations ?? 1200,
        );
        self.postMessage({ id: req.id, type: req.type, result } satisfies HoldemCoachWorkerResponse);
        break;
      }
      case 'CALC_EQUITY': {
        const result = calculateEquity(
          req.heroCards,
          req.boardCards,
          req.numOpponents,
          req.iterations ?? 1200,
        );
        self.postMessage({ id: req.id, type: req.type, result } satisfies HoldemCoachWorkerResponse);
        break;
      }
    }
  } catch (err) {
    self.postMessage({
      id: req.id,
      type: 'ERROR',
      error: err instanceof Error ? err.message : String(err),
    } satisfies HoldemCoachWorkerResponse);
  }
};
