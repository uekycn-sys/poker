import React from 'react';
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
  minTopStage: number;
  counterOpen: boolean;
  onCloseCounter: () => void;
  modeLabel: string;
  tapDebug: { count: number; label: string } | null;
  onRecordTap: (label: string) => void;
}

export const TableDrawers: React.FC<TableDrawersProps> = React.memo(({
  minTopStage,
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

  const isHumanTurn = currentTurn === 0;

  return (
    <>
      {/* Collapsible Card Counter Popover */}
      <AnimatePresence>
        {counterOpen && matchMode !== 'puzzle' && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            style={{ top: minTopStage + 62 }}
            className="pointer-events-auto absolute left-1/2 z-50 -translate-x-1/2"
          >
            <CardCounterBar onClose={onCloseCounter} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Collapsible Secondary Tools Drawer (Win Rate, Audio, Voice, Fullscreen) */}
      <AnimatePresence>
        {toolsOpen && (
          <motion.div
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
            style={{
              right: 'max(122px, calc(var(--stage-safe-right, 0px) + 108px))',
              top: '20%',
            }}
            className="ddz-hud-glass pointer-events-auto absolute z-50 w-[300px] space-y-3 rounded-2xl p-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-base font-black text-amber-200">
                牌桌工具与胜率
                <span className="ml-2 font-mono text-[10px] text-sky-200/70">
                  {APP_VERSION}
                  {tapDebug ? ` · #${tapDebug.count}` : ''}
                </span>
              </span>
              <button
                type="button"
                {...bindInstantPress(() => setToolsOpen(false), () => onRecordTap('关闭工具'))}
                aria-label="关闭工具栏"
                className="ios-hit-extend flex h-11 w-11 items-center justify-center rounded-lg bg-white/10 text-amber-100 hover:bg-white/20 active:scale-95 cursor-pointer"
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
                onClick={toggleSfx}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border text-base font-black cursor-pointer ${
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
                onClick={toggleVoice}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border text-base font-black cursor-pointer ${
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

      {/* Translucent Non-Blocking AI Coach Card Docked in Upper-Center */}
      <AnimatePresence>
        {coachPanelOpen && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            style={{ top: minTopStage + 62 }}
            className="ddz-hud-glass pointer-events-auto absolute left-1/2 z-50 max-h-[120px] w-[440px] max-w-[calc(100%-290px)] -translate-x-1/2 overflow-y-auto rounded-2xl px-3.5 py-2 shadow-xl transition-colors"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-sm font-black text-amber-300">
                  <Brain className="h-4 w-4" /> AI 教练
                </span>
                {tapDebug && (
                  <span className="font-mono text-[10px] font-bold text-emerald-200/80">
                    #{tapDebug.count}
                  </span>
                )}
                {coachAdvice && (
                  <>
                    <span className="font-mono tabular-nums text-xs font-black text-sky-200">
                      胜率 {Math.round(coachAdvice.projectedWinRate)}%
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      {coachAdvice.tags.slice(0, 2).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md bg-sky-500/25 px-1.5 py-0.5 text-xs font-black text-sky-100"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {coachAdvice && !coachAdvice.isPass && isHumanTurn && phase === 'PLAYING' && (
                  <button
                    type="button"
                    onClick={selectCoachCards}
                    className="ios-hit-extend game-btn-emerald min-h-[38px] rounded-lg px-3 text-xs font-black cursor-pointer"
                  >
                    选中推荐牌
                  </button>
                )}
                <button
                  type="button"
                  onClick={requestLiveCoach}
                  className="ios-hit-extend inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-amber-400/20 px-2.5 text-xs font-black text-amber-200 hover:bg-amber-400/30 cursor-pointer"
                  title="重新分析当前局面"
                >
                  <RotateCcw className="h-3 w-3" /> 重析
                </button>
                <button
                  type="button"
                  onClick={toggleCoachPanel}
                  aria-label="收起教练"
                  className="ios-hit-extend flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {coachLoading ? (
              <div className="mt-1.5 text-xs text-sky-200/90 animate-pulse">
                正在推演最佳配合与残局算杀路径…
              </div>
            ) : coachAdvice ? (
              <p className="mt-1 text-xs leading-relaxed text-amber-50/95">
                {coachAdvice.reason}
              </p>
            ) : (
              <div className="mt-1 text-xs text-sky-200/85">
                轮到您出牌时将自动生成实时战术建议。
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
});
