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
  topClearanceStage: number;
  minSideStage: number;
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
  topClearanceStage,
  minSideStage,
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
      bottomRevealed:
        s.gameState.landlordSeat !== null &&
        s.gameState.phase !== 'IDLE' &&
        s.gameState.phase !== 'BIDDING',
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
    <header
      style={{
        paddingLeft: `max(${minSideStage}px, var(--stage-safe-left, 0px))`,
        paddingRight: `max(${minSideStage}px, var(--stage-safe-right, 0px))`,
        paddingTop: `${topClearanceStage}px`,
      }}
      className="pointer-events-none relative z-[45] grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2"
    >
      {/* Top-Left Grouped Navigation Capsule + Card Counter */}
      <div className="pointer-events-none flex shrink-0 items-center gap-2.5 justify-self-start whitespace-nowrap">
        <div className="ddz-hud-glass-compact pointer-events-auto flex h-[34px] items-center rounded-[10px]">
          <button
            type="button"
            data-hud-btn="大厅"
            {...bindInstantPress(onExitToLobby, () => onRecordTap('大厅'))}
            aria-label="返回大厅"
            title="返回大厅"
            className="ios-hit-extend ios-hit-hud ios-hit-group-left flex h-[34px] w-[44px] touch-manipulation select-none items-center justify-center rounded-l-[9px] text-amber-300 transition-colors hover:bg-white/10 active:brightness-90 cursor-pointer"
          >
            <Home className="h-3.5 w-3.5" />
          </button>
          <span aria-hidden="true" className="h-4 w-px shrink-0 bg-white/18" />
          <button
            type="button"
            data-hud-btn={matchMode === 'puzzle' ? '残局' : '专区'}
            {...bindInstantPress(
              matchMode === 'puzzle' ? openPuzzlesScreen : returnToHub,
              () => onRecordTap(matchMode === 'puzzle' ? '残局' : '专区'),
            )}
            title={matchMode === 'puzzle' ? '残局列表' : '斗地主专区'}
            className="ios-hit-extend ios-hit-hud ios-hit-group-right flex h-[34px] touch-manipulation select-none items-center gap-1 rounded-r-[9px] px-2.5 text-[12.5px] font-black text-white transition-colors hover:bg-white/10 active:brightness-90 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-sky-200" />
            <span>{matchMode === 'puzzle' ? '残局' : '专区'}</span>
          </button>
        </div>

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
            className={`ios-hit-extend ios-hit-hud pointer-events-auto flex h-[34px] touch-manipulation select-none items-center gap-1.5 rounded-[10px] px-2.5 text-[12.5px] font-black transition-colors active:brightness-90 cursor-pointer ${
              counterOpen
                ? 'border border-amber-200/80 bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 shadow-[0_2px_10px_rgba(245,158,11,0.35)]'
                : 'ddz-hud-glass-compact text-sky-50 hover:border-white/35'
            }`}
          >
            <ClipboardList className={`h-3.5 w-3.5 ${counterOpen ? 'text-slate-950' : 'text-amber-300'}`} />
            <span>记牌器</span>
          </button>
        )}
      </div>

      {/* Top-Center Bottom-Cards Dock (aligned with left/right HUD midline) */}
      <div className="pointer-events-none flex min-w-0 items-center justify-center justify-self-center">
        {matchMode === 'puzzle' && activePuzzle ? (
          <div className="ddz-hud-glass-compact pointer-events-none flex h-[34px] items-center gap-2 rounded-[10px] px-2.5">
            <span className="whitespace-nowrap text-[12px] font-black text-amber-100">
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
              className="ios-hit-extend ios-hit-hud-compact pointer-events-auto flex h-[24px] min-w-[58px] shrink-0 touch-manipulation select-none items-center justify-center gap-1 whitespace-nowrap rounded-md bg-white/12 px-2 text-[11.5px] font-black text-amber-100 hover:bg-white/22 active:brightness-90 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" /> 重置
            </button>
            <button
              type="button"
              data-hud-btn="解析"
              {...bindInstantPress(onTogglePuzzleHint, () => onRecordTap('解析'))}
              className="ios-hit-extend ios-hit-hud-compact pointer-events-auto flex h-[24px] min-w-[58px] shrink-0 touch-manipulation select-none items-center justify-center gap-1 whitespace-nowrap rounded-md bg-sky-500/30 px-2 text-[11.5px] font-black text-sky-100 hover:bg-sky-500/40 active:brightness-90 cursor-pointer"
            >
              <BookOpen className="h-3 w-3" /> {showPuzzleHint ? '收起' : '解析'}
            </button>
          </div>
        ) : (
          <div className="ddz-hud-glass-compact pointer-events-none flex h-[34px] shrink-0 items-center gap-1.5 rounded-[10px] px-2.5 whitespace-nowrap">
            <span className="text-[12px] font-black text-sky-100/90">底牌</span>
            <div className="flex items-center gap-1">
              {bottomCards.map((c) =>
                bottomRevealed ? (
                  <div
                    key={c.id}
                    className="relative h-[26px] w-[19px] shrink-0 overflow-hidden rounded-[3px] shadow"
                  >
                    <div className="origin-top-left scale-[0.395]">
                      <PlayingCard card={c} size="xs" />
                    </div>
                  </div>
                ) : (
                  <div
                    key={c.id}
                    className="relative flex h-[26px] w-[19px] shrink-0 items-center justify-center rounded-[3px] border border-sky-200/80 bg-gradient-to-b from-[#3c73cc] via-[#2b57a8] to-[#1a3a75] shadow"
                  >
                    <div className="h-[19px] w-[12px] rounded-[2px] border border-white/30 bg-sky-300/10" />
                  </div>
                ),
              )}
            </div>
          </div>
        )}
      </div>

      {/* Top-Right Single-Line Horizontal Dock: Coach + Auto-Play + Tools */}
      <div className="pointer-events-none flex shrink-0 items-center gap-2.5 justify-self-end whitespace-nowrap">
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
          className={`ios-hit-extend ios-hit-hud pointer-events-auto flex h-[34px] shrink-0 touch-manipulation select-none items-center justify-center gap-1 whitespace-nowrap rounded-[10px] px-2.5 text-[12.5px] font-black transition-colors active:brightness-90 cursor-pointer ${
            coachPanelOpen
              ? 'border border-amber-200/85 bg-gradient-to-b from-amber-400 to-orange-500 text-slate-950 shadow-[0_2px_10px_rgba(249,115,22,0.42)]'
              : 'ddz-hud-glass-compact text-amber-100 hover:border-white/35'
          }`}
        >
          <Brain className="h-3.5 w-3.5" />
          <span>教练</span>
        </button>

        <button
          type="button"
          data-hud-btn="托管"
          {...bindInstantPress(toggleAutoPlay, () => onRecordTap('托管'))}
          title={autoPlay ? '关闭自动托管（或点击任意手牌/按钮取消）' : '开启托管（轮到您时自动代打）'}
          className={`ios-hit-extend ios-hit-hud pointer-events-auto flex h-[34px] shrink-0 touch-manipulation select-none items-center justify-center gap-1 whitespace-nowrap rounded-[10px] px-2.5 text-[12.5px] font-black transition-colors active:brightness-90 cursor-pointer ${
            autoPlay
              ? 'border border-sky-300/85 bg-sky-500/85 text-white shadow-[0_2px_10px_rgba(14,165,233,0.4)]'
              : 'ddz-hud-glass-compact text-sky-50 hover:border-white/35'
          }`}
        >
          <Bot className={`h-3.5 w-3.5 ${autoPlay ? 'animate-pulse text-white' : 'text-sky-200'}`} />
          <span>{autoPlay ? '托管中' : '托管'}</span>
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
          className={`ios-hit-extend ios-hit-hud pointer-events-auto flex h-[34px] shrink-0 touch-manipulation select-none items-center justify-center gap-1 whitespace-nowrap rounded-[10px] px-2.5 text-[12.5px] font-black transition-colors active:brightness-90 cursor-pointer ${
            toolsOpen
              ? 'border border-amber-200/80 bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 shadow-[0_2px_10px_rgba(245,158,11,0.35)]'
              : 'ddz-hud-glass-compact text-amber-100 hover:border-white/35'
          }`}
        >
          <SlidersHorizontal className={`h-3.5 w-3.5 ${toolsOpen ? 'text-slate-950' : 'text-amber-300'}`} />
          <span>工具</span>
        </button>
      </div>
    </header>
  );
});
