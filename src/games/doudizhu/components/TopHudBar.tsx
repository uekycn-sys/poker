import React from 'react';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Brain,
  ClipboardList,
  Home,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { PlayingCard } from '../../../shared/cards/PlayingCard';
import { bindInstantPress } from '../../../shared/utils/instantPress';
import { useDoudizhuGameStore } from '../store/doudizhuGameStore';

interface TopHudBarProps {
  onExitToLobby: () => void;
  minTopStage: number;
  counterOpen: boolean;
  onToggleCounter: () => void;
  onCloseCounter: () => void;
  showPuzzleHint: boolean;
  onTogglePuzzleHint: () => void;
  onResetPuzzleHint: () => void;
  onRecordTap: (label: string) => void;
}

export const TopHudBar: React.FC<TopHudBarProps> = React.memo(({
  onExitToLobby,
  minTopStage,
  counterOpen,
  onToggleCounter,
  onCloseCounter,
  showPuzzleHint,
  onTogglePuzzleHint,
  onResetPuzzleHint,
  onRecordTap,
}) => {
  const {
    matchMode,
    activePuzzle,
    bottomCards,
    bottomRevealed,
    autoPlay,
    coachPanelOpen,
    toolsOpen,
    returnToHub,
    openPuzzlesScreen,
    resetActivePuzzle,
    setToolsOpen,
    toggleCoachPanel,
    toggleAutoPlay,
  } = useDoudizhuGameStore(
    useShallow((s) => ({
      matchMode: s.matchMode,
      activePuzzle: s.activePuzzle,
      bottomCards: s.gameState.bottomCards,
      bottomRevealed: s.gameState.landlordSeat !== null,
      autoPlay: s.autoPlay,
      coachPanelOpen: s.coachPanelOpen,
      toolsOpen: s.toolsPanelOpen,
      returnToHub: s.returnToHub,
      openPuzzlesScreen: s.openPuzzlesScreen,
      resetActivePuzzle: s.resetActivePuzzle,
      setToolsOpen: s.setToolsPanelOpen,
      toggleCoachPanel: s.toggleCoachPanel,
      toggleAutoPlay: s.toggleAutoPlay,
    })),
  );

  return (
    <>
      {/* Top Floating HUD Row (guarantees >= 38px CSS top clearance + full safe-area insets) */}
      <header
        style={{
          paddingLeft: 'max(14px, var(--stage-safe-left, 0px))',
          paddingRight: 'max(14px, var(--stage-safe-right, 0px))',
          paddingTop: `max(${minTopStage}px, var(--stage-safe-top, 0px))`,
        }}
        className="pointer-events-none relative z-[45] flex shrink-0 items-start justify-between gap-3"
      >
        {/* Left Navigation & Card Counter Toggle */}
        <div className="pointer-events-auto flex shrink-0 items-center gap-3 whitespace-nowrap">
          <button
            type="button"
            data-hud-btn="大厅"
            {...bindInstantPress(onExitToLobby, () => onRecordTap('大厅'))}
            title="返回大厅"
            className="ios-hit-extend ddz-hud-glass flex min-h-[54px] touch-manipulation select-none items-center gap-1.5 rounded-xl px-3.5 text-sm font-black text-sky-50 transition-colors active:scale-95 hover:border-amber-300/75 cursor-pointer"
          >
            <Home className="h-4 w-4 text-amber-300" />
            <span>大厅</span>
          </button>
          <button
            type="button"
            data-hud-btn={matchMode === 'puzzle' ? '残局' : '专区'}
            {...bindInstantPress(
              matchMode === 'puzzle' ? openPuzzlesScreen : returnToHub,
              () => onRecordTap(matchMode === 'puzzle' ? '残局' : '专区'),
            )}
            title={matchMode === 'puzzle' ? '残局列表' : '斗地主专区'}
            className="ios-hit-extend ddz-hud-glass flex min-h-[54px] touch-manipulation select-none items-center gap-1.5 rounded-xl px-3.5 text-sm font-black text-white transition-colors active:scale-95 hover:border-amber-300/75 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{matchMode === 'puzzle' ? '残局' : '专区'}</span>
          </button>
          {matchMode !== 'puzzle' && (
            <button
              type="button"
              data-hud-btn="记牌器"
              {...bindInstantPress(
                () => {
                  onToggleCounter();
                  setToolsOpen(false);
                },
                () => onRecordTap('记牌器'),
              )}
              aria-expanded={counterOpen}
              title="展开或收起记牌器"
              className={`ios-hit-extend flex min-h-[54px] touch-manipulation select-none items-center gap-1.5 rounded-xl px-3.5 text-sm font-black transition-colors active:scale-95 cursor-pointer ${
                counterOpen
                  ? 'game-btn-gold'
                  : 'ddz-hud-glass text-sky-50 hover:border-amber-300/75'
              }`}
            >
              <ClipboardList className="h-4 w-4 text-amber-300" />
              <span>记牌器</span>
            </button>
          )}
        </div>

        {/* Center Flush Bottom-Cards Dock */}
        <div className="pointer-events-auto flex min-w-0 items-center justify-center">
          {matchMode === 'puzzle' && activePuzzle ? (
            <div className="ddz-hud-glass flex h-[44px] items-center gap-2 rounded-2xl px-3">
              <span className="whitespace-nowrap text-sm font-black text-amber-100">
                残局 #{activePuzzle.number} · {activePuzzle.title}
              </span>
              <button
                type="button"
                data-hud-btn="重置"
                {...bindInstantPress(
                  () => {
                    onResetPuzzleHint();
                    resetActivePuzzle();
                  },
                  () => onRecordTap('重置'),
                )}
                className="ios-hit-extend flex min-h-[42px] shrink-0 touch-manipulation select-none items-center gap-1 whitespace-nowrap rounded-lg bg-white/10 px-3 text-xs font-black text-amber-100 hover:bg-white/20 active:scale-95 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" /> 重置
              </button>
              <button
                type="button"
                data-hud-btn="解析"
                {...bindInstantPress(onTogglePuzzleHint, () => onRecordTap('解析'))}
                className="ios-hit-extend flex min-h-[42px] shrink-0 touch-manipulation select-none items-center gap-1 whitespace-nowrap rounded-lg bg-sky-500/25 px-3 text-xs font-black text-sky-100 hover:bg-sky-500/35 active:scale-95 cursor-pointer"
              >
                <BookOpen className="h-3.5 w-3.5" /> {showPuzzleHint ? '收起' : '解析'}
              </button>
            </div>
          ) : (
            <div className="pointer-events-none flex h-[40px] shrink-0 items-center gap-2 rounded-2xl border border-sky-200/40 bg-[#1a3466]/95 px-3 shadow-[0_8px_20px_rgba(15,23,42,0.4)] whitespace-nowrap">
              <span className="text-xs font-black text-sky-100/90">底牌</span>
              <div className="flex items-center gap-1">
                {bottomCards.map((c) =>
                  bottomRevealed ? (
                    <div
                      key={c.id}
                      className="relative h-[32px] w-[24px] shrink-0 overflow-hidden rounded-[4px] shadow"
                    >
                      <div className="origin-top-left scale-[0.485]">
                        <PlayingCard card={c} size="xs" />
                      </div>
                    </div>
                  ) : (
                    <div
                      key={c.id}
                      className="relative flex h-[32px] w-[24px] shrink-0 items-center justify-center rounded-[4px] border border-sky-200/80 bg-gradient-to-b from-[#3c73cc] via-[#2b57a8] to-[#1a3a75] shadow"
                    >
                      <div className="h-[24px] w-[16px] rounded-[2px] border border-white/30 bg-sky-300/10" />
                    </div>
                  ),
                )}
              </div>
            </div>
          )}
        </div>

        {/* Balanced Right Spacer so Bottom-Cards Dock Stays Centered */}
        <div aria-hidden="true" className="hidden w-[220px] shrink-0 sm:block" />
      </header>

      {/* Right Upper-Middle Vertical Floating Dock: Auto-Play + Coach + Tools */}
      <div
        data-floating-dock="right"
        style={{
          right: 'max(16px, var(--stage-safe-right, 0px))',
          top: `max(22%, calc(${minTopStage}px + var(--stage-safe-top, 0px) + 64px))`,
        }}
        className="pointer-events-auto absolute z-[45] flex flex-col items-end gap-3"
      >
        <button
          type="button"
          data-hud-btn="托管"
          {...bindInstantPress(toggleAutoPlay, () => onRecordTap('托管'))}
          title={autoPlay ? '关闭自动托管（或点击任意手牌/按钮取消）' : '开启托管（轮到您时自动代打）'}
          className={`ios-hit-extend flex min-h-[54px] min-w-[92px] shrink-0 touch-manipulation select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-sm font-black transition-colors active:scale-95 cursor-pointer ${
            autoPlay
              ? 'border border-sky-300 bg-sky-500/80 text-white shadow'
              : 'ddz-hud-glass text-sky-50 hover:border-amber-300/75'
          }`}
        >
          <Bot className={`h-4 w-4 text-sky-200 ${autoPlay ? 'animate-pulse' : ''}`} />
          <span>{autoPlay ? '托管中' : '托管'}</span>
        </button>

        <button
          type="button"
          data-hud-btn="教练"
          {...bindInstantPress(
            () => {
              if (!coachPanelOpen) {
                onCloseCounter();
                setToolsOpen(false);
              }
              toggleCoachPanel();
            },
            () => onRecordTap('教练'),
          )}
          aria-expanded={coachPanelOpen}
          title="AI 教练出牌分析"
          className={`ios-hit-extend flex min-h-[54px] min-w-[92px] shrink-0 touch-manipulation select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-sm font-black transition-colors active:scale-95 cursor-pointer ${
            coachPanelOpen
              ? 'game-btn-gold'
              : 'ddz-hud-glass text-amber-100 hover:border-amber-300/75'
          }`}
        >
          <Brain className="h-4 w-4" />
          <span>教练</span>
        </button>

        <button
          type="button"
          data-hud-btn="工具"
          {...bindInstantPress(
            () => {
              setToolsOpen(!toolsOpen);
              onCloseCounter();
            },
            () => onRecordTap('工具'),
          )}
          aria-expanded={toolsOpen}
          title="设置、胜率与音效工具"
          className={`ios-hit-extend flex min-h-[54px] min-w-[92px] shrink-0 touch-manipulation select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-sm font-black transition-colors active:scale-95 cursor-pointer ${
            toolsOpen
              ? 'game-btn-gold'
              : 'ddz-hud-glass text-amber-100 hover:border-amber-300/75'
          }`}
        >
          <SlidersHorizontal className="h-4 w-4 text-amber-300" />
          <span>工具</span>
        </button>
      </div>
    </>
  );
});
