import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DouZeroModel,
  DouZeroRole,
  GameState,
  Rank,
  Seat,
  analyzeCoachRecommendation,
  analyzeHand,
  analyzeMatchBlunders,
  applyBidAction,
  applyDoubleChoice,
  applyPassTurn,
  applyPlayCards,
  chooseBestMove,
  clearDouZeroModels,
  createDeck,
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

function buildConservedMoveHistory(
  hands: [ReturnType<typeof parseCards>, ReturnType<typeof parseCards>, ReturnType<typeof parseCards>],
  landlordSeat: Seat,
  currentTurn: Seat,
  lastPlay: GameState['lastPlay'] = null,
  passCount = 0,
): GameState['moveHistory'] {
  const usedRanks = new Map<Rank, number>();
  for (const c of [...hands[0], ...hands[1], ...hands[2], ...(lastPlay?.pattern.cards ?? [])]) {
    usedRanks.set(c.rank, (usedRanks.get(c.rank) ?? 0) + 1);
  }
  const earlier: ReturnType<typeof parseCards> = [];
  for (const c of createDeck()) {
    const u = usedRanks.get(c.rank) ?? 0;
    if (u > 0) usedRanks.set(c.rank, u - 1);
    else earlier.push(c);
  }

  const initLen = (s: Seat): number => (s === landlordSeat ? 20 : 17);
  const need: [number, number, number] = [0, 1, 2].map((s) => {
    const seat = s as Seat;
    const lpLen = lastPlay && lastPlay.seat === seat ? lastPlay.pattern.cards.length : 0;
    return Math.max(0, initLen(seat) - hands[seat].length - lpLen);
  }) as [number, number, number];

  const pools: [ReturnType<typeof parseCards>, ReturnType<typeof parseCards>, ReturnType<typeof parseCards>] = [
    earlier.slice(0, need[0]),
    earlier.slice(need[0], need[0] + need[1]),
    earlier.slice(need[0] + need[1]),
  ];

  const history: GameState['moveHistory'] = [];
  const pushMove = (
    seat: Seat,
    isPass: boolean,
    cards: ReturnType<typeof parseCards>,
    pattern: GameState['moveHistory'][number]['pattern'],
  ) => {
    history.push({
      index: history.length,
      seat,
      isPass,
      cards,
      pattern,
      handsSnapshot: [hands[0], hands[1], hands[2]],
      lastPlayBefore: null,
      timestamp: 0,
    });
  };

  // Reserve last free-lead trick card for currentTurn when leading cleanly
  const reserveFreeLead = lastPlay === null && pools[currentTurn].length > 0;
  const freeLeadCard = reserveFreeLead ? pools[currentTurn].pop()! : null;

  let guard = 0;
  while ((pools[0].length > 0 || pools[1].length > 0 || pools[2].length > 0) && guard++ < 60) {
    for (let s = 0; s < 3; s++) {
      const seat = s as Seat;
      if (pools[seat].length > 0) {
        pushMove(seat, false, [pools[seat].shift()!], null);
      } else if (history.length > 0) {
        pushMove(seat, true, [], null);
      }
    }
  }

  if (lastPlay !== null) {
    pushMove(lastPlay.seat, false, lastPlay.pattern.cards, lastPlay.pattern);
    for (let p = 0; p < passCount; p++) {
      const passer = ((lastPlay.seat + 1 + p) % 3) as Seat;
      pushMove(passer, true, [], null);
    }
  } else {
    if (freeLeadCard) {
      pushMove(currentTurn, false, [freeLeadCard], null);
    }
    pushMove(((currentTurn + 1) % 3) as Seat, true, [], null);
    pushMove(((currentTurn + 2) % 3) as Seat, true, [], null);
  }

  return history;
}

describe('DouZero-ADP FP16 Neural Network AI', () => {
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
    for (const role of ROLES) {
      expect(loadedModels.get(role)?.objective).toBe('ADP');
    }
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
    const h0 = parseCards('4 5 6 7 8 9 10 J Q K');
    const h1 = parseCards('9 10');
    const h2 = parseCards('2 8 7');
    const lastA = parseCards('A');
    const coopLastPlay = { seat: 1 as Seat, pattern: analyzeHand(lastA) };
    const coopBase = makePlayingState([h0, h1, h2], 0, 2, coopLastPlay);
    const coopState: GameState = {
      ...coopBase,
      moveHistory: buildConservedMoveHistory([h0, h1, h2], 0, 2, coopLastPlay, 0),
    };
    const coopMove = chooseBestMove(coopState, 2, 'master', makeSeededRng(1), {
      matchMode: 'standard',
    });
    expect(coopMove.usedNeuralModel).toBe(true);
    expect(coopMove.isPass).toBe(true);

    // Alarm blocking: opponent has 1 card left, landlord should play highest single (2) over low single
    const alarmHands: [
      ReturnType<typeof parseCards>,
      ReturnType<typeof parseCards>,
      ReturnType<typeof parseCards>,
    ] = [parseCards('3 4 K A 2'), parseCards('Q'), parseCards('5 6 7 8 9 10')];
    const alarmBase = makePlayingState(alarmHands, 0, 0);
    const alarmState: GameState = {
      ...alarmBase,
      moveHistory: buildConservedMoveHistory(alarmHands, 0, 0, null, 0),
    };
    const alarmMove = chooseBestMove(alarmState, 0, 'master', makeSeededRng(20261203), {
      matchMode: 'standard',
    });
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

  it('uses zero-rule neural belief-space search for bomb-risk endgames and coach explanations', () => {
    registerAllModels();

    const buildFullComplementState = (
      h0: ReturnType<typeof parseCards>,
      h1: ReturnType<typeof parseCards>,
      h2: ReturnType<typeof parseCards>,
      doubleChoices: GameState['doubleChoices'] = [4, 1, 2],
      lastPlay: GameState['lastPlay'] = null,
    ): GameState => {
      const base = makePlayingState([h0, h1, h2], 0, 0, lastPlay);
      return {
        ...base,
        doubleChoices,
        moveHistory: buildConservedMoveHistory([h0, h1, h2], 0, 0, lastPlay, 0),
      };
    };

    // 1. Screenshot #1: Landlord holds BJ J J 6 6 6 vs 9-card and 11-card opponents, 8888 external & 上家 x2
    const screenshot1State = buildFullComplementState(
      parseCards('BJ J J 6 6 6'),
      parseCards('A K Q 10 9 7 5 4 3'),
      parseCards('8 8 8 8 2 A K Q 9 5 4'),
      [4, 1, 2],
    );
    const origPerformanceNow = performance.now.bind(performance);
    let screenshot1Move: ReturnType<typeof chooseBestMove>;
    let swappedMove: ReturnType<typeof chooseBestMove>;
    const swappedState: GameState = {
      ...screenshot1State,
      hands: [
        [...screenshot1State.hands[0]],
        parseCards('8 8 8 8 A K Q 10 9'),
        parseCards('2 A K Q 9 7 5 4 4 3 5'),
      ],
    };
    // Freeze wall-clock during paired determinism check so CI jitter cannot cut off different sample counts.
    performance.now = () => 0;
    try {
      screenshot1Move = chooseBestMove(screenshot1State, 0, 'master', makeSeededRng(20261203), {
        matchMode: 'standard',
      });
      swappedMove = chooseBestMove(swappedState, 0, 'master', makeSeededRng(20261203), {
        matchMode: 'standard',
      });
    } finally {
      performance.now = origPerformanceNow;
    }
    expect(screenshot1Move.isPass).toBe(false);
    expect(screenshot1Move.usedNeuralModel).toBe(true);

    const screenshot1Coach = analyzeCoachRecommendation(screenshot1State, 0, makeSeededRng(20261203));
    expect(screenshot1Coach.isPass).toBe(false);

    // 2. Zero-peeking check: moving 8888 from seat 2 to seat 1 (same counts & moveHistory) yields identical move
    expect(swappedMove.pattern?.type).toBe(screenshot1Move.pattern?.type);
    expect(swappedMove.cards.map((c) => c.id)).toEqual(screenshot1Move.cards.map((c) => c.id));

    // 3. No-bomb contrast: when no external 4-of-a-kind or rocket remains, lock with BJ first
    const noBombState = buildFullComplementState(
      parseCards('BJ J J 6 6 6'),
      parseCards('A K Q 10 9 7 5 4 3'),
      parseCards('8 8 8 2 A K Q 10 9 5 4'),
      [4, 1, 1],
    );
    const noBombMove = chooseBestMove(noBombState, 0, 'master', makeSeededRng(20261203), {
      matchMode: 'standard',
    });
    expect(noBombMove.isPass).toBe(false);
    expect(noBombMove.pattern?.type).toBe('SINGLE');
    expect(noBombMove.pattern?.mainRank).toBe(Rank.BIG_JOKER);
    expect(noBombMove.usedNeuralSearch).toBe(true);
    expect(noBombMove.searchCvarWinProb).toBeGreaterThanOrEqual(0.99);

    // 4. Near-finish contrast: if an opponent has only 5 cards, search prefers BJ first
    const nearFinishState = buildFullComplementState(
      parseCards('BJ J J 6 6 6'),
      parseCards('A K Q 10 9'),
      parseCards('8 8 8 8 2 A K Q 9 5 4'),
      [4, 1, 2],
    );
    const nearFinishMove = chooseBestMove(nearFinishState, 0, 'master', makeSeededRng(20261203), {
      matchMode: 'standard',
    });
    expect(nearFinishMove.isPass).toBe(false);
    expect(nearFinishMove.pattern?.type).toBe('SINGLE');
    expect(nearFinishMove.pattern?.mainRank).toBe(Rank.BIG_JOKER);

    // 5. Screenshot #2 WITH external bomb: 2 2 2 A A 5 vs 10 and 16 cards with 8888 external
    const screenshot2BombState = buildFullComplementState(
      parseCards('2 2 2 A A 5'),
      parseCards('K Q J 10 9 7 6 4 3 3'),
      parseCards('8 8 8 8 BJ 2 A K Q J 10 9 7 6 4 3'),
      [4, 1, 1],
    );
    for (const diff of ['master', 'intermediate'] as const) {
      const mv = chooseBestMove(screenshot2BombState, 0, diff, makeSeededRng(20261203), {
        matchMode: 'standard',
      });
      expect(mv.isPass).toBe(false);
      expect(mv.pattern?.type).not.toBe('TRIPLE_WITH_PAIR');
      expect(['PAIR', 'TRIPLE_WITH_SINGLE']).toContain(mv.pattern?.type);
    }
    const screenshot2BombCoach = analyzeCoachRecommendation(
      screenshot2BombState,
      0,
      makeSeededRng(20261203),
    );
    expect(screenshot2BombCoach.isPass).toBe(false);
    expect(screenshot2BombCoach.pattern?.type).not.toBe('TRIPLE_WITH_PAIR');
    expect(['PAIR', 'TRIPLE_WITH_SINGLE']).toContain(screenshot2BombCoach.pattern?.type);

    // 5b. High-winrate saturated bomb-avoidance tiebreaker (all top candidates Q >= 0.90):
    //     Landlord holds 2 2 2 A A 5 vs 下家 10 cards and 上家 16 cards (with 3 3 3 3 bomb possible externally).
    //     Symmetric high-winrate saturation gating ensures BOTH master and intermediate run search and avoid 222+AA leaving single 5.
    const highWinSaturatedBombState = buildFullComplementState(
      parseCards('2 2 2 A A 5'),
      parseCards('K Q J 10 9 8 7 6 4 4'),
      parseCards('3 3 3 3 2 A A K Q J 10 9 8 7 6 4'),
      [4, 1, 1],
    );
    for (const diff of ['master', 'intermediate'] as const) {
      const mv = chooseBestMove(highWinSaturatedBombState, 0, diff, makeSeededRng(20261203), {
        matchMode: 'standard',
      });
      expect(mv.isPass).toBe(false);
      expect(mv.pattern?.type).not.toBe('TRIPLE_WITH_PAIR');
      expect(['PAIR', 'TRIPLE_WITH_SINGLE']).toContain(mv.pattern?.type);
    }
    const highWinSaturatedCoach = analyzeCoachRecommendation(
      highWinSaturatedBombState,
      0,
      makeSeededRng(20261203),
    );
    expect(highWinSaturatedCoach.isPass).toBe(false);
    expect(highWinSaturatedCoach.pattern?.type).not.toBe('TRIPLE_WITH_PAIR');
    expect(['PAIR', 'TRIPLE_WITH_SINGLE']).toContain(highWinSaturatedCoach.pattern?.type);

    // 6. Screenshot #2 WITHOUT external bomb/rocket: 222+AA is safe and Coach explains zero external bombs
    const screenshot2SafeState = buildFullComplementState(
      parseCards('2 2 2 A A 5'),
      parseCards('K Q J 10 9 8 7 6 4 3'),
      parseCards('BJ 2 A A K K Q Q J J 10 10 9 9 7 6'),
      [4, 1, 1],
    );
    const screenshot2SafeMove = chooseBestMove(screenshot2SafeState, 0, 'master', makeSeededRng(20261203), {
      matchMode: 'standard',
    });
    expect(screenshot2SafeMove.isPass).toBe(false);
    expect(['TRIPLE_WITH_PAIR', 'PAIR', 'TRIPLE_WITH_SINGLE']).toContain(
      screenshot2SafeMove.pattern?.type,
    );
    expect(screenshot2SafeMove.usedNeuralSearch).toBe(true);
    expect(screenshot2SafeMove.searchCvarWinProb).toBeGreaterThanOrEqual(0.99);

    const screenshot2SafeCoach = analyzeCoachRecommendation(
      screenshot2SafeState,
      0,
      makeSeededRng(20261203),
    );
    expect(screenshot2SafeCoach.reason).toContain('外面已无炸弹与王炸');

    // 7. Coach "要不起" explanation when holding J J 6 6 6 against 8 8 8 8 bomb
    const bombPattern = analyzeHand(parseCards('8 8 8 8'));
    const cantBeatState = buildFullComplementState(
      parseCards('J J 6 6 6'),
      parseCards('A K Q 10 9 7 5 4 3'),
      parseCards('2 A K Q 9 5 4'),
      [4, 1, 2],
      { seat: 2, pattern: bombPattern },
    );
    const cantBeatCoach = analyzeCoachRecommendation(cantBeatState, 0);
    expect(cantBeatCoach.isPass).toBe(true);
    expect(cantBeatCoach.tags).toContain('要不起');
    expect(cantBeatCoach.reason).not.toContain('强行压牌会拆散核心牌型');
  });

  it('never passes away an immediate 1-card loss when holding a non-bomb counterplay (报单防线)', () => {
    registerAllModels();

    const buildFollowState = (
      h0: ReturnType<typeof parseCards>,
      h1: ReturnType<typeof parseCards>,
      h2: ReturnType<typeof parseCards>,
      landlordSeat: Seat,
      currentTurn: Seat,
      lastPlayCards: ReturnType<typeof parseCards>,
      lastPlaySeat: Seat,
      passCount = 0,
    ): GameState => {
      const lastPattern = analyzeHand(lastPlayCards);
      const lastPlay: GameState['lastPlay'] = {
        seat: lastPlaySeat,
        pattern: lastPattern,
      };
      const base = makePlayingState([h0, h1, h2], landlordSeat, currentTurn, lastPlay);
      return {
        ...base,
        passCount,
        doubleChoices: [4, 1, 1],
        moveHistory: buildConservedMoveHistory(
          [h0, h1, h2],
          landlordSeat,
          currentTurn,
          lastPlay,
          passCount,
        ),
      };
    };

    const pairK = parseCards('K K');

    // 1. Exact screenshot scenarios: Landlord holds SJ 2 2 K K 10 vs 上家 (1 card left) playing K K
    const screenshotState = buildFollowState(
      parseCards('SJ 2 2 K K 10'),
      parseCards('BJ 2 2 A A Q J 9 8 7'),
      parseCards('A'),
      0,
      0,
      pairK,
      2,
      0,
    );
    const screenshotAltState = buildFollowState(
      parseCards('SJ 2 2 K K 10'),
      parseCards('BJ 2 2 A A A Q Q J 9'),
      parseCards('3'),
      0,
      0,
      pairK,
      2,
      0,
    );
    for (const st of [screenshotState, screenshotAltState]) {
      for (const diff of ['master', 'intermediate'] as const) {
        const mv = chooseBestMove(st, 0, diff, makeSeededRng(20261203), {
          matchMode: 'standard',
        });
        expect(mv.isPass).toBe(false);
        expect(mv.pattern?.type).toBe('PAIR');
        expect(mv.pattern?.mainRank).toBe(Rank.TWO);
        expect(mv.usedNeuralSearch).toBe(true);
      }
    }
    const screenshotCoach = analyzeCoachRecommendation(screenshotState, 0, makeSeededRng(20261203));
    expect(screenshotCoach.isPass).toBe(false);
    expect(screenshotCoach.pattern?.type).toBe('PAIR');
    expect(screenshotCoach.pattern?.mainRank).toBe(Rank.TWO);
    expect(screenshotCoach.tags).toContain('防报单');
    expect(screenshotCoach.reason).not.toContain('暂避锋芒');

    // 2. Zero-peeking check on the screenshot scenario (swapping hidden cards yields identical move)
    const swappedScreenshotState = buildFollowState(
      parseCards('SJ 2 2 K K 10'),
      parseCards('BJ 2 2 A Q J 9 8 7 6'),
      parseCards('3'),
      0,
      0,
      pairK,
      2,
      0,
    );
    const swappedMv = chooseBestMove(swappedScreenshotState, 0, 'master', makeSeededRng(20261203), {
      matchMode: 'standard',
    });
    expect(swappedMv.isPass).toBe(false);
    expect(swappedMv.pattern?.type).toBe('PAIR');
    expect(swappedMv.pattern?.mainRank).toBe(Rank.TWO);

    // 3. Larger hand (8 cards) in saturated-loss region triggers zero-rule search cleanly
    const largerHandState = buildFollowState(
      parseCards('SJ 2 2 K K 10 9 7'),
      parseCards('BJ 2 2 A A Q J 9 8 6'),
      parseCards('A'),
      0,
      0,
      pairK,
      2,
      0,
    );
    for (const diff of ['master', 'intermediate'] as const) {
      const mv = chooseBestMove(largerHandState, 0, diff, makeSeededRng(20261203), {
        matchMode: 'standard',
      });
      expect(mv.isPass).toBe(false);
      expect(mv.pattern?.type).toBe('PAIR');
      expect(mv.pattern?.mainRank).toBe(Rank.TWO);
    }
    const largerCoach = analyzeCoachRecommendation(largerHandState, 0, makeSeededRng(20261203));
    expect(largerCoach.isPass).toBe(false);
    expect(largerCoach.pattern?.type).toBe('PAIR');
    expect(largerCoach.pattern?.mainRank).toBe(Rank.TWO);

    // 4. Farmer perspectives vs 1-card Landlord playing K K:
    //    - landlord_down (passCount=0) when teammate landlord_up only has 1 card left
    //    - landlord_up (passCount=1) after teammate passed
    const farmerDownState = buildFollowState(
      parseCards('A'),
      parseCards('SJ 2 2 K K 10'),
      parseCards('3'),
      0,
      1,
      pairK,
      0,
      0,
    );
    const farmerDownMv = chooseBestMove(farmerDownState, 1, 'master', makeSeededRng(1), {
      matchMode: 'standard',
    });
    expect(farmerDownMv.isPass).toBe(false);
    expect(farmerDownMv.pattern?.type).toBe('PAIR');
    expect(farmerDownMv.pattern?.mainRank).toBe(Rank.TWO);

    const farmerUpState = buildFollowState(
      parseCards('A'),
      parseCards('BJ 2 2 A A Q J 9 8 7'),
      parseCards('SJ 2 2 K K 10'),
      0,
      2,
      pairK,
      0,
      1,
    );
    const farmerUpMv = chooseBestMove(farmerUpState, 2, 'master', makeSeededRng(1), {
      matchMode: 'standard',
    });
    expect(farmerUpMv.isPass).toBe(false);
    expect(farmerUpMv.pattern?.type).toBe('PAIR');
    expect(farmerUpMv.pattern?.mainRank).toBe(Rank.TWO);

    // 5. 报双 (2 cards left) scenario: Landlord holds SJ 2 2 K K 10 vs 上家 (2 cards) K K
    const alarmTwoState = buildFollowState(
      parseCards('SJ 2 2 K K 10'),
      parseCards('BJ 2 2 A A Q J 9 8'),
      parseCards('A 7'),
      0,
      0,
      pairK,
      2,
      0,
    );
    for (const diff of ['master', 'intermediate'] as const) {
      const mv = chooseBestMove(alarmTwoState, 0, diff, makeSeededRng(20261203), {
        matchMode: 'standard',
      });
      expect(mv.isPass).toBe(false);
      expect(mv.pattern?.type).toBe('PAIR');
      expect(mv.pattern?.mainRank).toBe(Rank.TWO);
    }

    // 6. Bomb-only dead-lost vs 1-card opponent: passes to avoid 2x bomb loss & Coach explains "止损过牌";
    //    Bomb-only winnable vs 1-card opponent: plays BOMB(4).
    const bombOnlyDeadState = buildFollowState(
      parseCards('4 4 4 4 9 7 5 3'),
      parseCards('BJ 2 2 A A Q J 9 8 7'),
      parseCards('A'),
      0,
      0,
      pairK,
      2,
      0,
    );
    const bombOnlyDeadMv = chooseBestMove(bombOnlyDeadState, 0, 'master', makeSeededRng(20261203), {
      matchMode: 'standard',
    });
    expect(bombOnlyDeadMv.isPass).toBe(true);
    const bombOnlyCoach = analyzeCoachRecommendation(bombOnlyDeadState, 0, makeSeededRng(20261203));
    expect(bombOnlyCoach.isPass).toBe(true);
    expect(bombOnlyCoach.tags).toContain('止损过牌');
    expect(bombOnlyCoach.tags).not.toContain('保留牌力');

    const bombOnlyWinState = buildFollowState(
      parseCards('4 4 4 4 10'),
      parseCards('BJ 2 2 A A Q J 9 8 7'),
      parseCards('A'),
      0,
      0,
      pairK,
      2,
      0,
    );
    const bombOnlyWinMv = chooseBestMove(bombOnlyWinState, 0, 'master', makeSeededRng(20261203), {
      matchMode: 'standard',
    });
    expect(bombOnlyWinMv.isPass).toBe(false);
    expect(bombOnlyWinMv.pattern?.type).toBe('BOMB');
  });

  it('uses same-source win-rate comparison in analyzeMatchBlunders and stop-loss coach copy in dead-lost endgames', () => {
    registerAllModels();

    // Screenshot regression: Landlord holds 2 K K K 10 9 5 5 vs Down (2 2 A A J 10 10 10 3 3)
    // and Up (BJ SJ A A K Q Q 9 7 7 6 5 4 4). Up played 3 3; Landlord plays 5 5.
    const h0 = parseCards('2 K K K 10 9 5 5');
    const h1 = parseCards('2 2 A A J 10 10 10 3 3');
    const h2 = parseCards('BJ SJ A A K Q Q 9 7 7 6 5 4 4');
    const pair33 = analyzeHand(parseCards('3 3'));

    // Build a realistic conserved earlier moveHistory where Landlord previously led Q Q
    // so DouZero prefers PASS over 55 here (reproducing the screenshot recommendation).
    const usedRanks = new Map<Rank, number>();
    for (const c of [...h0, ...h1, ...h2, ...pair33.cards]) {
      usedRanks.set(c.rank, (usedRanks.get(c.rank) ?? 0) + 1);
    }
    const earlierPool = createDeck().filter((c) => {
      const rem = usedRanks.get(c.rank) ?? 0;
      if (rem > 0) {
        usedRanks.set(c.rank, rem - 1);
        return false;
      }
      return true;
    });
    const takeRank = (rank: Rank): typeof h0[number] => {
      const idx = earlierPool.findIndex((c) => c.rank === rank);
      expect(idx).toBeGreaterThanOrEqual(0);
      return earlierPool.splice(idx, 1)[0];
    };
    const tailPairs = [takeRank(Rank.QUEEN), takeRank(Rank.QUEEN)];
    const preHistory: GameState['moveHistory'] = [];
    for (const card of earlierPool) {
      const idx = preHistory.length + 1;
      preHistory.push({
        index: preHistory.length,
        seat: (idx % 3) as Seat,
        isPass: false,
        cards: [card],
        pattern: null,
        handsSnapshot: [h0, h1, h2],
        lastPlayBefore: null,
        timestamp: 0,
      });
    }
    preHistory.push(
      {
        index: preHistory.length,
        seat: 0,
        isPass: false,
        cards: tailPairs,
        pattern: analyzeHand(tailPairs),
        handsSnapshot: [h0, h1, h2],
        lastPlayBefore: null,
        timestamp: 0,
      },
      {
        index: preHistory.length + 1,
        seat: 1,
        isPass: true,
        cards: [],
        pattern: null,
        handsSnapshot: [h0, h1, h2],
        lastPlayBefore: null,
        timestamp: 0,
      },
      {
        index: preHistory.length + 2,
        seat: 2,
        isPass: false,
        cards: pair33.cards,
        pattern: pair33,
        handsSnapshot: [h0, h1, [...h2, ...pair33.cards]],
        lastPlayBefore: null,
        timestamp: 0,
      },
    );

    const basePreState: GameState = {
      ...makePlayingState([h0, h1, h2], 0, 0, { seat: 2, pattern: pair33 }),
      passCount: 0,
      doubleChoices: [1, 1, 1],
      moveHistory: preHistory,
    };

    const coachAdvice = analyzeCoachRecommendation(basePreState, 0, makeSeededRng(20261203));
    expect(coachAdvice.isPass).toBe(true);
    expect(coachAdvice.tags).toContain('止损过牌');
    expect(coachAdvice.tags).not.toContain('保留牌力');
    expect(coachAdvice.reason).toContain('劣势防炸止损');
    expect(coachAdvice.reason).not.toContain('暂避锋芒');

    const pair55 = h0.filter((c) => c.rank === Rank.FIVE);
    const play55Idx = preHistory.length;
    const matchAfter55 = applyPlayCards(basePreState, 0, pair55);
    const blunders = analyzeMatchBlunders(matchAfter55, 0, 3);
    expect(blunders.some((b) => b.moveIndex === play55Idx)).toBe(false);

    // Dead-lost exception: playing an unnecessary BOMB in a <= 5% win-rate endgame with >= 0.4 ADP loss is still flagged
    const pairK = analyzeHand(parseCards('K K'));
    const deadH0 = parseCards('4 4 4 4 9 7 5 3');
    const deadH1 = parseCards('BJ 2 2 A A Q J 9 8 7');
    const deadH2 = parseCards('A');
    const deadPreHistory = buildConservedMoveHistory(
      [deadH0, deadH1, deadH2],
      0,
      0,
      { seat: 2, pattern: pairK },
      0,
    );
    const deadBombPre: GameState = {
      ...makePlayingState([deadH0, deadH1, deadH2], 0, 0, { seat: 2, pattern: pairK }),
      doubleChoices: [4, 1, 1],
      moveHistory: deadPreHistory,
    };
    const deadBombMoveIdx = deadPreHistory.length;
    const matchAfterDeadBomb = applyPlayCards(
      deadBombPre,
      0,
      deadBombPre.hands[0].filter((c) => c.rank === Rank.FOUR),
    );
    const deadBombBlunders = analyzeMatchBlunders(matchAfterDeadBomb, 0, 10);
    const flaggedDeadBomb = deadBombBlunders.find((b) => b.moveIndex === deadBombMoveIdx);
    expect(flaggedDeadBomb).toBeDefined();
    expect(flaggedDeadBomb!.winRateDrop).toBeGreaterThanOrEqual(0);
  });
});
