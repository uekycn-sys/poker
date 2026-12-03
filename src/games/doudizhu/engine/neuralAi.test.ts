import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DouZeroModel,
  DouZeroRole,
  GameState,
  Rank,
  Seat,
  analyzeHand,
  applyBidAction,
  applyDoubleChoice,
  applyPassTurn,
  applyPlayCards,
  chooseBestMove,
  clearDouZeroModels,
  decideBidAction,
  decideDoubleChoice,
  evaluateWinRate,
  isDouZeroReady,
  parseCards,
  parseDouZeroModel,
  registerDouZeroModel,
  startNewMatch,
} from './index';

const ROLES: DouZeroRole[] = ['landlord', 'landlord_up', 'landlord_down'];

const loadedModels = new Map<DouZeroRole, DouZeroModel>();

async function readModelBytes(role: DouZeroRole): Promise<Uint8Array> {
  const fsModName = 'node:fs';
  const fsMod = (await import(/* @vite-ignore */ fsModName)) as {
    existsSync: (p: URL) => boolean;
    readFileSync: (p: URL) => Uint8Array;
  };
  const fileUrl = new URL(`../../../../public/models/douzero/${role}.df16`, import.meta.url);
  expect(fsMod.existsSync(fileUrl)).toBe(true);
  return fsMod.readFileSync(fileUrl);
}

function registerAllModels(): void {
  for (const role of ROLES) {
    const model = loadedModels.get(role);
    if (model) registerDouZeroModel(role, model);
  }
}

function makePlayingState(
  hands: [ReturnType<typeof parseCards>, ReturnType<typeof parseCards>, ReturnType<typeof parseCards>],
  landlordSeat: Seat,
  currentTurn: Seat,
  lastPlay: GameState['lastPlay'] = null,
): GameState {
  const base = startNewMatch(100, 0);
  return {
    ...base,
    phase: 'PLAYING',
    hands,
    landlordSeat,
    currentTurn,
    lastPlay,
    doubleChoices: [1, 1, 1],
  };
}

function makeSeededRng(seedInit: number): () => number {
  let s = seedInit >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('DouZero-WP FP16 Neural Network AI', () => {
  beforeAll(async () => {
    for (const role of ROLES) {
      const buf = await readModelBytes(role);
      expect(buf.byteLength).toBeLessThan(3.2 * 1024 * 1024);
      loadedModels.set(role, parseDouZeroModel(buf));
    }
    registerAllModels();
  });

  afterAll(() => {
    clearDouZeroModels();
  });

  it('loads all 3 .df16 models and produces bounded finite neural win probabilities', () => {
    expect(isDouZeroReady()).toBe(true);
    const state = makePlayingState(
      [
        parseCards('SJ BJ 2 2 A A K K Q Q J 10 9 8 7 6 5'),
        parseCards('3 4 5 6 7 8 9 10 J Q K A 2 3 4 5 6'),
        parseCards('3 4 5 6 7 8 9 10 J Q K A 7 8 9 10 J'),
      ],
      0,
      0,
    );
    const move = chooseBestMove(state, 0, 'master', makeSeededRng(1), { matchMode: 'standard' });
    expect(move.usedNeuralModel).toBe(true);
    expect(move.neuralWinProb).toBeDefined();
    expect(move.neuralWinProb!).toBeGreaterThan(0);
    expect(move.neuralWinProb!).toBeLessThan(1);

    const wr = evaluateWinRate(state, 0);
    expect(wr.landlordWinRate).toBeGreaterThan(50);
    expect(wr.landlordWinRate + wr.farmerWinRate).toBeCloseTo(100, 1);
  });

  it('never peeks at hidden opponent hands in standard mode when neural AI is active', () => {
    registerAllModels();
    const stateA = makePlayingState(
      [
        parseCards('SJ 2 A K Q J 10 9 8 7 6 5 4 3 3'),
        parseCards('BJ 2 2 A K Q J 10 9 8 7 6'),
        parseCards('2 A K Q J 10 9 8 7 6 5 4'),
      ],
      0,
      0,
    );
    const stateB: GameState = {
      ...stateA,
      hands: [
        [...stateA.hands[0]],
        parseCards('3 4 4 5 5 6 6 7 7 8 8 9'),
        parseCards('BJ 2 2 2 A A K K Q Q J J'),
      ],
    };

    const moveA = chooseBestMove(stateA, 0, 'master', makeSeededRng(777), { matchMode: 'standard' });
    const moveB = chooseBestMove(stateB, 0, 'master', makeSeededRng(777), { matchMode: 'standard' });

    expect(moveA.usedNeuralModel).toBe(true);
    expect(moveB.usedNeuralModel).toBe(true);
    expect(moveA.isPass).toBe(moveB.isPass);
    expect(moveA.pattern?.type).toBe(moveB.pattern?.type);
    expect(moveA.pattern?.mainRank).toBe(moveB.pattern?.mainRank);
    expect(moveA.cards.map((c) => c.id)).toEqual(moveB.cards.map((c) => c.id));
  });

  it('handles 1-turn finish, teammate cooperation, and alarm blocking cleanly', () => {
    registerAllModels();

    // 1-turn instant win
    const winState = makePlayingState(
      [parseCards('A A A 2 2'), parseCards('4 4 4 4 7 8'), parseCards('5 5 6 9 J Q')],
      0,
      0,
    );
    const winMove = chooseBestMove(winState, 0, 'master');
    expect(winMove.isPass).toBe(false);
    expect(winMove.cards).toHaveLength(5);

    // Teammate cooperation (pure neural, standard hidden-hand mode):
    // Build a full 54-card state where 39 cards were already played in moveHistory so otherHand = 12 cards
    const h0 = parseCards('4 5 6 7 8 9 10 J Q K');
    const h1 = parseCards('9 10');
    const h2 = parseCards('2 8 7');
    const lastA = parseCards('A');
    const usedIds = new Set([...h0, ...h1, ...h2, ...lastA].map((c) => c.id));
    const all54 = (() => {
      const m = startNewMatch(100, 0, makeSeededRng(42));
      return [...m.hands[0], ...m.hands[1], ...m.hands[2], ...m.bottomCards];
    })();
    const playedCards = all54.filter((c) => !usedIds.has(c.id));
    const coopBase = makePlayingState([h0, h1, h2], 0, 2, {
      seat: 1,
      pattern: analyzeHand(lastA),
    });
    const coopState: GameState = {
      ...coopBase,
      moveHistory: [
        {
          index: 0,
          seat: 0,
          isPass: false,
          cards: playedCards.slice(0, 10),
          pattern: null,
          handsSnapshot: [h0, h1, h2],
          lastPlayBefore: null,
          timestamp: 0,
        },
        {
          index: 1,
          seat: 1,
          isPass: false,
          cards: playedCards.slice(10, 24),
          pattern: null,
          handsSnapshot: [h0, h1, h2],
          lastPlayBefore: null,
          timestamp: 0,
        },
        {
          index: 2,
          seat: 2,
          isPass: false,
          cards: playedCards.slice(24),
          pattern: null,
          handsSnapshot: [h0, h1, h2],
          lastPlayBefore: null,
          timestamp: 0,
        },
        {
          index: 3,
          seat: 1,
          isPass: false,
          cards: lastA,
          pattern: analyzeHand(lastA),
          handsSnapshot: [h0, h1, h2],
          lastPlayBefore: null,
          timestamp: 0,
        },
      ],
    };
    const coopMove = chooseBestMove(coopState, 2, 'master', makeSeededRng(1), {
      matchMode: 'standard',
    });
    expect(coopMove.usedNeuralModel).toBe(true);
    expect(coopMove.isPass).toBe(true);

    // Alarm blocking: opponent has 1 card left, landlord should play highest single (2) over low single
    const alarmState = makePlayingState(
      [parseCards('3 4 K A 2'), parseCards('Q'), parseCards('5 6 7 8 9 10')],
      0,
      0,
    );
    const alarmMove = chooseBestMove(alarmState, 0, 'master');
    expect(alarmMove.isPass).toBe(false);
    expect(alarmMove.pattern?.type === 'SINGLE' && alarmMove.pattern.mainRank < Rank.KING).toBe(
      false,
    );
  });

  it('completes 15 full 3-AI neural matches with 0 illegal moves and <60ms average move time', { timeout: 30000 }, () => {
    registerAllModels();
    let totalMs = 0;
    let totalMoves = 0;

    for (let g = 0; g < 15; g++) {
      const rng = makeSeededRng(9000 + g * 131);
      let state = startNewMatch(100, (g % 3) as Seat, rng);

      let bidGuard = 0;
      while (state.phase === 'BIDDING') {
        expect(bidGuard++).toBeLessThan(30);
        const s = state.currentTurn;
        const bid = decideBidAction(state, s, 'master');
        state = applyBidAction(state, s, bid, rng);
      }

      let dblGuard = 0;
      while (state.phase === 'DOUBLING') {
        expect(dblGuard++).toBeLessThan(6);
        const s = state.currentTurn;
        const dbl = decideDoubleChoice(state, s, 'master');
        state = applyDoubleChoice(state, s, dbl);
      }

      let playGuard = 0;
      while (state.phase === 'PLAYING') {
        expect(playGuard++).toBeLessThan(200);
        const s = state.currentTurn;
        const t0 = performance.now();
        const move = chooseBestMove(state, s, 'master', rng, { matchMode: 'standard' });
        totalMs += performance.now() - t0;
        totalMoves++;

        if (move.isPass) {
          state = applyPassTurn(state, s);
        } else {
          state = applyPlayCards(state, s, move.cards);
        }
      }

      expect(state.phase).toBe('FINISHED');
      expect(state.settlement).not.toBeNull();
    }

    const avgMs = totalMs / Math.max(1, totalMoves);
    console.log(`[Neural Benchmark] 15 full games, ${totalMoves} moves, avg=${avgMs.toFixed(2)}ms/move`);
    expect(avgMs).toBeLessThan(60);
  });

  it('beats legacy PIMC AI decisively in a 16-deal (32-game) duplicate tournament', { timeout: 60000 }, () => {
    let neuralWins = 0;
    let legacyWins = 0;
    let neuralLandlordWins = 0;
    let neuralFarmerWins = 0;
    let neuralTotalBeans = 0;

    const deals = 16;
    for (let d = 0; d < deals; d++) {
      const dealRng = makeSeededRng(314159 + d * 7919);
      const initialDeal = startNewMatch(100, (d % 3) as Seat, dealRng);

      // Fixed fair landlord assignment per duplicate deal so both legs test identical hands
      let basePlaying = applyBidAction(initialDeal, initialDeal.currentTurn, 'CALL');
      basePlaying = applyBidAction(basePlaying, basePlaying.currentTurn, 'PASS');
      basePlaying = applyBidAction(basePlaying, basePlaying.currentTurn, 'PASS');
      basePlaying = applyDoubleChoice(basePlaying, basePlaying.currentTurn, 1);
      basePlaying = applyDoubleChoice(basePlaying, basePlaying.currentTurn, 1);
      basePlaying = applyDoubleChoice(basePlaying, basePlaying.currentTurn, 1);
      const landlord = basePlaying.landlordSeat!;

      // Leg 0: Neural = Landlord, Legacy PIMC = Farmers
      // Leg 1: Legacy PIMC = Landlord, Neural = Farmers
      for (let leg = 0; leg < 2; leg++) {
        const neuralIsLandlord = leg === 0;
        let state: GameState = {
          ...basePlaying,
          hands: [[...basePlaying.hands[0]], [...basePlaying.hands[1]], [...basePlaying.hands[2]]],
          moveHistory: [],
        };
        const rng = makeSeededRng(70000 + d * 17 + leg);
        let guard = 0;

        while (state.phase === 'PLAYING') {
          expect(guard++).toBeLessThan(200);
          const seat = state.currentTurn;
          const isNeuralTurn = neuralIsLandlord ? seat === landlord : seat !== landlord;
          if (isNeuralTurn) {
            registerAllModels();
          } else {
            clearDouZeroModels();
          }

          const move = chooseBestMove(state, seat, 'master', rng, { matchMode: 'standard' });
          state = move.isPass
            ? applyPassTurn(state, seat)
            : applyPlayCards(state, seat, move.cards);
        }

        const winnerIsLandlord = state.settlement!.winnerRole === 'landlord';
        const neuralWon = neuralIsLandlord ? winnerIsLandlord : !winnerIsLandlord;
        if (neuralWon) {
          neuralWins++;
          if (neuralIsLandlord) neuralLandlordWins++;
          else neuralFarmerWins++;
        } else {
          legacyWins++;
        }

        const landlordDelta = state.settlement!.beanDeltas[landlord];
        neuralTotalBeans += neuralIsLandlord ? landlordDelta : -landlordDelta;
      }
    }

    registerAllModels();
    const totalGames = deals * 2;
    const winRate = (neuralWins / totalGames) * 100;
    console.log(
      `[Duplicate Matchup: Neural vs Legacy PIMC] Neural ${neuralWins}-${legacyWins} (${winRate.toFixed(1)}%) | as Landlord ${neuralLandlordWins}/${deals}, as Farmer ${neuralFarmerWins}/${deals} | netBeans=${neuralTotalBeans}`,
    );

    expect(neuralWins).toBeGreaterThan(legacyWins);
  });
});
