import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Brain, Megaphone, MicOff, RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { FullscreenButton } from '../../../shared/components';
import { usePlayerStore } from '../../../shared/store/playerStore';
import { bindInstantPress } from '../../../shared/utils/instantPress';
import { APP_VERSION } from '../../../shared/version';
import { useDoudizhuGameStore } from '../store/doudizhuGameStore';
import { CardCounterBar } from './CardCounterBar';
import { RoleEmblemIcon } from './RoleIcons';

interface TableDrawersProps {
  topHudBottom: number;
  minSideStage: number;
  counterOpen: boolean;
  onCloseCounter: () => void;
  modeLabel: string;
  tapDebug: { count: number; label: string } | null;
  onRecordTap: (label: string) => void;
}

export const TableDrawers: React.FC<TableDrawersProps> = React.memo(({
  topHudBottom,
  minSideStage,
  counterOpen,
  onCloseCounter,
  modeLabel,
  tapDebug,
  onRecordTap,
}) => {
  const {
    matchMode,
    phase,
    currentTurn,
    toolsOpen,
    liveWinRate,
    coachPanelOpen,
    coachAdvice,
    coachLoading,
    setToolsOpen,
    toggleCoachPanel,
    requestLiveCoach,
    selectCoachCards,
  } = useDoudizhuGameStore(
    useShallow((s) => ({
      matchMode: s.matchMode,
      phase: s.gameState.phase,
      currentTurn: s.gameState.currentTurn,
      toolsOpen: s.toolsPanelOpen,
      liveWinRate: s.liveWinRate,
      coachPanelOpen: s.coachPanelOpen,
      coachAdvice: s.coachAdvice,
      coachLoading: s.coachLoading,
      setToolsOpen: s.setToolsPanelOpen,
      toggleCoachPanel: s.toggleCoachPanel,
      requestLiveCoach: s.requestLiveCoach,
      selectCoachCards: s.selectCoachCards,
    })),
  );

  const { sfxEnabled, voiceEnabled, toggleSfx, toggleVoice } = usePlayerStore(
    useShallow((s) => ({
      sfxEnabled: s.sfxEnabled,
      voiceEnabled: s.voiceEnabled,
      toggleSfx: s.toggleSfx,
      toggleVoice: s.toggleVoice,
    })),
  );

  const [coachExpanded, setCoachExpanded] = useState(false);
  const isHumanTurn = currentTurn === 0;
  const drawerTop = topHudBottom + 7;

  useEffect(() => {
    if (coachPanelOpen && counterOpen) {
      onCloseCounter();
    }
  }, [coachPanelOpen, counterOpen, onCloseCounter]);

  return (
    <>
      {/* Collapsible Card Counter Popover */}
      <AnimatePresence>
        {counterOpen && matchMode !== 'puzzle' && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            style={{ top: drawerTop }}
            className="pointer-events-auto absolute left-1/2 z-[52] -translate-x-1/2"
          >
            <CardCounterBar onClose={onCloseCounter} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Collapsible Secondary Tools Drawer Anchored Under Top-Right [工具] */}
      <AnimatePresence>
        {toolsOpen && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            style={{
              right: `max(${minSideStage}px, var(--stage-safe-right, 0px))`,
              top: drawerTop,
            }}
            className="ddz-hud-glass pointer-events-auto absolute z-50 w-[300px] space-y-3 rounded-2xl p-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-base font-black text-amber-200">
                牌桌工具与胜率
                <span className="ml-2 font-mono text-[10px] text-sky-200/70">
                  {APP_VERSION}
                  {tapDebug ? ` · ${tapDebug.label}#${tapDebug.count}` : ''}
                </span>
              </span>
              <button
                type="button"
                {...bindInstantPress(() => setToolsOpen(false), () => onRecordTap('关闭工具'))}
                aria-label="关闭工具栏"
                className="ios-hit-extend ios-hit-square-36 flex h-9 w-9 touch-manipulation select-none items-center justify-center rounded-lg bg-white/10 text-amber-100 hover:bg-white/20 active:brightness-90 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-amber-400/25 bg-black/40 p-3">
              <div className="flex items-center justify-between text-sm font-black tabular-nums">
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <RoleEmblemIcon role="landlord" className="h-4 w-4" />
                  地主 {Math.round(liveWinRate.landlordWinRate)}%
                </span>
                <span className="inline-flex items-center gap-1 text-sky-300">
                  农民 {Math.round(liveWinRate.farmerWinRate)}%
                  <RoleEmblemIcon role="farmer" className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2 flex h-3 overflow-hidden rounded-full border border-amber-300/35 bg-slate-900">
                <div
                  className="h-full bg-gradient-to-r from-rose-500 via-amber-400 to-amber-500 transition-all duration-300"
                  style={{ width: `${liveWinRate.landlordWinRate}%` }}
                />
              </div>
              <div className="mt-2 text-xs font-bold text-amber-200/80">
                当前场次：{modeLabel}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                {...bindInstantPress(toggleSfx, () => onRecordTap('音效'))}
                className={`flex min-h-[42px] touch-manipulation select-none items-center justify-center gap-1.5 rounded-xl border text-base font-black cursor-pointer ${
                  sfxEnabled
                    ? 'border-sky-400/50 bg-sky-500/20 text-sky-100'
                    : 'border-white/15 bg-white/5 text-slate-300'
                }`}
              >
                {sfxEnabled ? <Volume2 className="h-4.5 w-4.5" /> : <VolumeX className="h-4.5 w-4.5" />}
                <span>音效</span>
              </button>
              <button
                type="button"
                {...bindInstantPress(toggleVoice, () => onRecordTap('语音'))}
                className={`flex min-h-[42px] touch-manipulation select-none items-center justify-center gap-1.5 rounded-xl border text-base font-black cursor-pointer ${
                  voiceEnabled
                    ? 'border-sky-400/50 bg-sky-500/20 text-sky-100'
                    : 'border-white/15 bg-white/5 text-slate-300'
                }`}
              >
                {voiceEnabled ? <Megaphone className="h-4.5 w-4.5" /> : <MicOff className="h-4.5 w-4.5" />}
                <span>语音</span>
              </button>
            </div>

            <div className="flex justify-center">
              <FullscreenButton showLabel className="w-full justify-center" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Compact AI Coach Overlay Docked in Sky Corridor Between Opponents Under Bottom Cards */}
      <div
        data-coach-overlay="true"
        aria-hidden={!coachPanelOpen}
        style={{
          top: drawerTop,
          width: 'clamp(280px, calc(40% - 76px), 430px)',
        }}
        className={`ddz-hud-glass-compact absolute left-1/2 z-[46] -translate-x-1/2 rounded-[12px] px-[10px] py-[6px] transition-[opacity,transform,visibility] duration-150 ease-out ${
          coachPanelOpen
            ? 'pointer-events-auto visible opacity-100 translate-y-0'
            : 'pointer-events-none invisible opacity-0 -translate-y-2 [&_*]:pointer-events-none'
        }`}
      >
        <div className="flex h-[24px] items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap">
            <span className="inline-flex shrink-0 items-center gap-1 text-[12px] font-black text-amber-300">
              <Brain className="h-3.5 w-3.5" /> AI 教练
            </span>
            {coachAdvice && (
              <>
                <span className="shrink-0 font-mono tabular-nums text-[11px] font-black text-sky-200">
                  胜率 {Math.round(coachAdvice.projectedWinRate)}%
                </span>
              </>
            )}
          </div>

          <div className="relative z-10 flex shrink-0 items-center gap-2 whitespace-nowrap">
            {coachAdvice && !coachAdvice.isPass && isHumanTurn && phase === 'PLAYING' && (
              <button
                type="button"
                tabIndex={coachPanelOpen ? 0 : -1}
                disabled={!coachPanelOpen}
                data-coach-btn="选中"
                {...bindInstantPress(selectCoachCards, () => onRecordTap('选中'))}
                className="ios-hit-extend ios-hit-compact ios-hit-coach-select game-btn-emerald flex h-[24px] min-w-[42px] touch-manipulation select-none items-center justify-center rounded-md px-2 text-[11px] font-black cursor-pointer"
              >
                选中
              </button>
            )}
            <button
              type="button"
              tabIndex={coachPanelOpen ? 0 : -1}
              disabled={!coachPanelOpen}
              data-coach-btn="重析"
              {...bindInstantPress(requestLiveCoach, () => onRecordTap('重析'))}
              className="ios-hit-extend ios-hit-compact inline-flex h-[24px] min-w-[56px] touch-manipulation select-none items-center justify-center gap-1 rounded-md bg-amber-400/20 px-2 text-[11px] font-black text-amber-200 hover:bg-amber-400/30 active:brightness-90 cursor-pointer"
              title="重新分析当前局面"
            >
              <RotateCcw className="h-3 w-3" /> 重析
            </button>
            <button
              type="button"
              tabIndex={coachPanelOpen ? 0 : -1}
              disabled={!coachPanelOpen}
              data-coach-btn="收起教练"
              {...bindInstantPress(toggleCoachPanel, () => onRecordTap('收起教练'))}
              aria-label="收起教练"
              className="ios-hit-extend ios-hit-compact ios-hit-compact-right flex h-[24px] w-[26px] touch-manipulation select-none items-center justify-center rounded-md text-slate-300 hover:bg-white/10 hover:text-white active:brightness-90 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {coachLoading ? (
          <div className="mt-[3px] truncate text-[12px] leading-[1.32] text-sky-200/90 animate-pulse">
            正在推演最佳配合与残局算杀路径…
          </div>
        ) : coachAdvice ? (
          <p
            onClick={() => setCoachExpanded((prev) => !prev)}
            title="点击展开或收起完整分析"
            className={`mt-[3px] cursor-pointer text-[12px] leading-[1.32] text-amber-50/95 ${
              coachExpanded ? '' : 'line-clamp-2'
            }`}
          >
            {coachAdvice.tags[0] && (
              <span className="mr-1.5 inline-block shrink-0 whitespace-nowrap rounded bg-sky-500/25 px-1.5 py-0.5 align-middle text-[10px] font-black leading-none text-sky-100">
                {coachAdvice.tags[0]}
              </span>
            )}
            {coachAdvice.reason}
          </p>
        ) : (
          <div className="mt-[3px] truncate text-[12px] leading-[1.32] text-sky-200/85">
            轮到您出牌时将自动生成实时战术建议。
          </div>
        )}
      </div>
    </>
  );
});
