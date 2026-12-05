import React, { useEffect, useMemo } from 'react';
import {
  ArrowUpCircle,
  Ban,
  Bot,
  ChevronsUp,
  Crown,
  Eye,
  Lightbulb,
  RotateCcw,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { formatPatternLabel, matchPatternToBeat } from '../engine';
import { isTextInputFocused } from '../../../shared/hooks/keyboard';
import { useDoudizhuGameStore } from '../store/doudizhuGameStore';
import { GoldenAlarmClock } from './RoleIcons';

const TurnAlarmClock: React.FC = React.memo(() => {
  const turnSecondsLeft = useDoudizhuGameStore((s) => s.turnSecondsLeft);
  return <GoldenAlarmClock seconds={turnSecondsLeft} urgent={turnSecondsLeft <= 5} size="sm" />;
});

export const HeroActionBar: React.FC = React.memo(() => {
  const {
    phase,
    currentTurn,
    firstCallerSeat,
    landlordSeat,
    mingpaiSeats,
    doubleChoice0,
    lastPlay,
    playCount0,
    hand0,
    matchMode,
    autoPlay,
    selectedCardIds,
    activeBlindQuizOpen,
    humanBid,
    humanMingpai,
    humanDouble,
    clearSelection,
    cycleHint,
    humanPlaySelected,
    humanPass,
    cancelAutoPlay,
  } = useDoudizhuGameStore(
    useShallow((s) => ({
      phase: s.gameState.phase,
      currentTurn: s.gameState.currentTurn,
      firstCallerSeat: s.gameState.firstCallerSeat,
      landlordSeat: s.gameState.landlordSeat,
      mingpaiSeats: s.gameState.mingpaiSeats,
      doubleChoice0: s.gameState.doubleChoices[0],
      lastPlay: s.gameState.lastPlay,
      playCount0: s.gameState.playCounts[0],
      hand0: s.gameState.hands[0],
      matchMode: s.matchMode,
      autoPlay: s.autoPlay,
      selectedCardIds: s.selectedCardIds,
      activeBlindQuizOpen: s.activeBlindQuiz !== null,
      humanBid: s.humanBid,
      humanMingpai: s.humanMingpai,
      humanDouble: s.humanDouble,
      clearSelection: s.clearSelection,
      cycleHint: s.cycleHint,
      humanPlaySelected: s.humanPlaySelected,
      humanPass: s.humanPass,
      cancelAutoPlay: s.cancelAutoPlay,
    })),
  );

  const selectedCards = useMemo(
    () => hand0.filter((c) => selectedCardIds.includes(c.id)),
    [hand0, selectedCardIds],
  );
  const matchedSelection = useMemo(() => {
    if (selectedCards.length === 0) return null;
    return matchPatternToBeat(selectedCards, lastPlay?.pattern ?? null);
  }, [selectedCards, lastPlay]);

  const isHumanTurn = currentTurn === 0;
  const waitTurnLabel =
    currentTurn === 1
      ? '轮到下家操作…'
      : currentTurn === 2
        ? '轮到上家操作…'
        : null;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (isTextInputFocused(e.target)) return;
      if (activeBlindQuizOpen || phase !== 'PLAYING') return;

      if (e.key === 'Escape') {
        if (selectedCardIds.length > 0) {
          e.preventDefault();
          clearSelection();
        }
        return;
      }

      if (!isHumanTurn) return;

      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (matchedSelection) {
          humanPlaySelected();
        }
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'h') {
        e.preventDefault();
        cycleHint();
      } else if (key === 'p' && lastPlay !== null) {
        e.preventDefault();
        humanPass();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeBlindQuizOpen,
    clearSelection,
    cycleHint,
    humanPass,
    humanPlaySelected,
    isHumanTurn,
    lastPlay,
    matchedSelection,
    phase,
    selectedCardIds.length,
  ]);

  return (
    <div className="pointer-events-none absolute inset-x-[18%] bottom-[154px] z-30 flex h-[42px] items-center justify-center [&>*]:pointer-events-auto">
      {phase === 'BIDDING' && isHumanTurn ? (
        <div className="flex items-center justify-center gap-2.5 whitespace-nowrap">
          <TurnAlarmClock />
          <button
            type="button"
            onClick={() => humanBid('PASS')}
            className="game-btn-slate inline-flex h-[42px] items-center gap-2 rounded-2xl px-5 text-lg font-black cursor-pointer"
          >
            <Ban className="h-5 w-5" />
            {firstCallerSeat === null ? '不叫' : '不抢'}
          </button>
          <button
            type="button"
            onClick={() => humanBid(firstCallerSeat === null ? 'CALL' : 'GRAB')}
            className="game-btn-gold inline-flex h-[42px] items-center gap-2 rounded-2xl px-6 text-lg font-black cursor-pointer"
          >
            <Crown className="h-5 w-5" />
            {firstCallerSeat === null ? '叫地主' : '抢地主 ×2'}
          </button>
          {!mingpaiSeats.includes(0) && (
            <button
              type="button"
              onClick={humanMingpai}
              className="game-btn-crimson inline-flex h-[42px] items-center gap-2 rounded-2xl px-5 text-lg font-black cursor-pointer"
            >
              <Eye className="h-5 w-5" /> 明牌 ×4
            </button>
          )}
        </div>
      ) : phase === 'DOUBLING' && isHumanTurn && doubleChoice0 === null ? (
        <div className="flex items-center justify-center gap-2.5 whitespace-nowrap">
          <TurnAlarmClock />
          <button
            type="button"
            onClick={() => humanDouble(1)}
            className="game-btn-slate inline-flex h-[42px] items-center gap-2 rounded-2xl px-5 text-lg font-black cursor-pointer"
          >
            <Ban className="h-5 w-5" /> 不加倍
          </button>
          <button
            type="button"
            onClick={() => humanDouble(2)}
            className="game-btn-gold inline-flex h-[42px] items-center gap-2 rounded-2xl px-5 text-lg font-black cursor-pointer"
          >
            <ChevronsUp className="h-5 w-5" /> 加倍 ×2
          </button>
          <button
            type="button"
            onClick={() => humanDouble(4)}
            className="game-btn-crimson inline-flex h-[42px] items-center gap-2 rounded-2xl px-5 text-lg font-black cursor-pointer"
          >
            <Sparkles className="h-5 w-5" /> 超级加倍 ×4
          </button>
        </div>
      ) : phase === 'PLAYING' && isHumanTurn ? (
        <div className="flex items-center justify-center gap-2 whitespace-nowrap">
          {autoPlay ? (
            <button
              type="button"
              onClick={cancelAutoPlay}
              className="inline-flex h-[42px] items-center gap-2 rounded-full border-2 border-sky-300/80 bg-sky-500/30 px-4 text-base font-black text-sky-100 shadow-lg hover:bg-sky-500/45 cursor-pointer"
              title="点击取消自动托管"
            >
              <Bot className="h-5 w-5 text-sky-300 animate-pulse" />
              <span>托管代打中 · 取消</span>
            </button>
          ) : (
            <TurnAlarmClock />
          )}

          {matchMode !== 'puzzle' &&
            landlordSeat === 0 &&
            playCount0 === 0 &&
            !mingpaiSeats.includes(0) && (
              <button
                type="button"
                onClick={humanMingpai}
                className="game-btn-crimson inline-flex h-[42px] items-center gap-1.5 rounded-2xl px-4 text-base font-black cursor-pointer"
                title="地主出第一手前明牌，倍数 ×2"
              >
                <Eye className="h-5 w-5" /> 明牌 ×2
              </button>
            )}

          {lastPlay !== null && (
            <button
              type="button"
              onClick={humanPass}
              className="game-btn-slate inline-flex h-[42px] items-center gap-1.5 rounded-2xl px-5 text-lg font-black cursor-pointer"
            >
              <SkipForward className="h-5 w-5" /> 不要
            </button>
          )}

          <button
            type="button"
            onClick={cycleHint}
            className="game-btn-sky inline-flex h-[42px] items-center gap-1.5 rounded-2xl px-5 text-lg font-black cursor-pointer"
          >
            <Lightbulb className="h-5 w-5" /> 提示
          </button>

          {selectedCardIds.length > 0 && (
            <button
              type="button"
              onClick={clearSelection}
              className="ddz-hud-glass inline-flex h-[42px] items-center gap-1.5 rounded-2xl px-4 text-base font-black text-amber-100 hover:border-amber-300/75 cursor-pointer"
            >
              <RotateCcw className="h-5 w-5" /> 重选
            </button>
          )}

          <button
            type="button"
            disabled={!matchedSelection}
            onClick={humanPlaySelected}
            className={`inline-flex h-[42px] items-center gap-2 rounded-2xl px-6 text-lg font-black transition ${
              matchedSelection
                ? 'game-btn-gold cursor-pointer'
                : 'cursor-not-allowed border border-white/20 bg-slate-900/65 text-white/45'
            }`}
          >
            <ArrowUpCircle className="h-5 w-5" />
            {matchedSelection ? `出牌 · ${formatPatternLabel(matchedSelection)}` : '出牌'}
          </button>
        </div>
      ) : (
        waitTurnLabel &&
        phase !== 'FINISHED' && (
          <div className="ddz-hud-glass rounded-full px-5 py-1 text-sm font-black text-sky-50">
            {waitTurnLabel}
          </div>
        )
      )}
    </div>
  );
});
