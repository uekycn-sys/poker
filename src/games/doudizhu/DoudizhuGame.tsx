import React, { Suspense, lazy, useEffect } from 'react';
import { GameEntryProps } from '../types';
import { warmupDoudizhuNeuralAI } from './engine';
import { useDoudizhuGameStore } from './store/doudizhuGameStore';

const DoudizhuHub = lazy(() =>
  import('./components/DoudizhuHub').then((m) => ({ default: m.DoudizhuHub })),
);
const GameTable = lazy(() =>
  import('./components/GameTable').then((m) => ({ default: m.GameTable })),
);
const PuzzleLobby = lazy(() =>
  import('./components/PuzzleLobby').then((m) => ({ default: m.PuzzleLobby })),
);
const ReplayScreen = lazy(() =>
  import('./components/ReplayScreen').then((m) => ({ default: m.ReplayScreen })),
);

const ScreenFallback = (
  <div className="casino-room-bg fixed inset-0 flex items-center justify-center text-sm font-bold text-amber-200/80">
    正在进入牌桌…
  </div>
);

export const DoudizhuGame: React.FC<GameEntryProps> = ({ onExitToLobby, launchOptions }) => {
  const screen = useDoudizhuGameStore((s) => s.screen);
  const startMatch = useDoudizhuGameStore((s) => s.startMatch);
  const openPuzzlesScreen = useDoudizhuGameStore((s) => s.openPuzzlesScreen);
  const openReplayScreen = useDoudizhuGameStore((s) => s.openReplayScreen);
  const returnToHub = useDoudizhuGameStore((s) => s.returnToHub);
  const resetSession = useDoudizhuGameStore((s) => s.resetSession);

  useEffect(() => {
    if (screen === 'table') {
      void warmupDoudizhuNeuralAI();
    }
  }, [screen]);

  useEffect(() => {
    const view = launchOptions?.initialView;
    const stake = launchOptions?.initialStake;

    if (view === 'table') {
      startMatch(undefined, stake);
    } else if (view === 'puzzles') {
      openPuzzlesScreen();
    } else if (view === 'replay') {
      openReplayScreen();
    } else {
      returnToHub();
    }

    return () => {
      resetSession();
    };
  }, [
    launchOptions?.initialView,
    launchOptions?.initialStake,
    startMatch,
    openPuzzlesScreen,
    openReplayScreen,
    returnToHub,
    resetSession,
  ]);

  return (
    <Suspense fallback={ScreenFallback}>
      {screen === 'hub' && <DoudizhuHub onExitToLobby={onExitToLobby} />}
      {screen === 'table' && <GameTable onExitToLobby={onExitToLobby} />}
      {screen === 'puzzles' && <PuzzleLobby onExitToLobby={onExitToLobby} />}
      {screen === 'replay' && <ReplayScreen onExitToLobby={onExitToLobby} />}
    </Suspense>
  );
};
