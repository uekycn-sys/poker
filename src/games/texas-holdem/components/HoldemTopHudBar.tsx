import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  BrainCircuit,
  Coins,
  Home,
  Megaphone,
  MicOff,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { ChipBalancePill, FullscreenButton } from '../../../shared/components';
import { usePlayerStore } from '../../../shared/store/playerStore';
import { bindInstantPress } from '../../../shared/utils/instantPress';
import { APP_VERSION } from '../../../shared/version';
import { useHoldemGameStore } from '../store/holdemGameStore';
import { useHoldemProfileStore } from '../store/holdemProfileStore';

const STREET_TITLES: Record<string, string> = {
  preflop: '翻前',
  flop: '翻牌',
  turn: '转牌',
  river: '河牌',
  showdown: '摊牌结算',
};

interface HoldemTopHudBarProps {
  onExitToLobby: () => void;
  minTopStage: number;
  toolsOpen: boolean;
  onToggleTools: () => void;
  onCloseTools: () => void;
  tapDebug: { count: number; label: string } | null;
  onRecordTap: (label: string) => void;
}

export const HoldemTopHudBar: React.FC<HoldemTopHudBarProps> = React.memo(({
  onExitToLobby,
  minTopStage,
  toolsOpen,
  onToggleTools,
  onCloseTools,
  tapDebug,
  onRecordTap,
}) => {
  const {
    smallBlind,
    bigBlind,
    handId,
    street,
    isBranchedReplay,
    openHub,
  } = useHoldemGameStore(
    useShallow((s) => ({
      smallBlind: s.handState?.smallBlind ?? s.smallBlind,
      bigBlind: s.handState?.bigBlind ?? s.bigBlind,
      handId: s.handState?.handId ?? s.handCount,
      street: s.handState?.street ?? 'preflop',
      isBranchedReplay: s.isBranchedReplay,
      openHub: s.openHub,
    })),
  );

  const {
    chips,
    lastChipDelta,
    sfxEnabled,
    voiceEnabled,
    toggleSfx,
    toggleVoice,
  } = usePlayerStore(
    useShallow((s) => ({
      chips: s.chips,
      lastChipDelta: s.lastChipDelta,
      sfxEnabled: s.sfxEnabled,
      voiceEnabled: s.voiceEnabled,
      toggleSfx: s.toggleSfx,
      toggleVoice: s.toggleVoice,
    })),
  );

  const {
    hudEnabled,
    outsQuizEnabled,
    displayInBb,
    trainingPoints,
    toggleHud,
    toggleOutsQuiz,
    toggleDisplayInBb,
  } = useHoldemProfileStore(
    useShallow((s) => ({
      hudEnabled: s.hudEnabled,
      outsQuizEnabled: s.outsQuizEnabled,
      displayInBb: s.displayInBb,
      trainingPoints: s.trainingPoints,
      toggleHud: s.toggleHud,
      toggleOutsQuiz: s.toggleOutsQuiz,
      toggleDisplayInBb: s.toggleDisplayInBb,
    })),
  );

  return (
    <>
      <header
        style={{
          paddingLeft: 'max(16px, var(--stage-safe-left, 0px))',
          paddingRight: 'max(16px, var(--stage-safe-right, 0px))',
          paddingTop: `max(${minTopStage}px, var(--stage-safe-top, 0px))`,
        }}
        className="pointer-events-none relative z-[45] flex w-full shrink-0 items-center justify-between gap-3"
      >
        <div className="pointer-events-auto flex shrink-0 items-center gap-2.5 whitespace-nowrap">
          <button
            type="button"
            data-hud-btn="专区"
            {...bindInstantPress(openHub, () => onRecordTap('专区'))}
            className="ios-hit-extend hud-glass inline-flex min-h-[54px] touch-manipulation select-none items-center gap-1.5 rounded-xl px-3.5 text-base font-black text-amber-100 transition-colors active:scale-95 hover:border-amber-300/60 cursor-pointer"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
            <span>专区</span>
          </button>
          <button
            type="button"
            data-hud-btn="大厅"
            {...bindInstantPress(onExitToLobby, () => onRecordTap('大厅'))}
            className="ios-hit-extend hud-glass inline-flex min-h-[54px] touch-manipulation select-none items-center gap-1.5 rounded-xl px-3.5 text-base font-black text-emerald-100 transition-colors active:scale-95 hover:border-amber-300/60 cursor-pointer"
          >
            <Home className="h-4.5 w-4.5" />
            <span>大厅</span>
          </button>

          <div className="pointer-events-none flex items-center gap-1.5">
            <span className="rounded-xl border border-amber-300/40 bg-amber-400/15 px-2.5 py-1.5 font-mono tabular-nums-strict text-sm font-black text-amber-200">
              {smallBlind}/{bigBlind}
            </span>
            <span className="rounded-xl border border-white/15 bg-black/50 px-2.5 py-1.5 text-sm font-black tabular-nums-strict text-emerald-200">
              #{handId} · {STREET_TITLES[street]}
            </span>
            {isBranchedReplay && (
              <span className="rounded-lg border border-sky-400/40 bg-sky-500/20 px-2.5 py-1 text-sm font-black text-sky-200">
                分支重演
              </span>
            )}
          </div>
        </div>

        <div className="pointer-events-auto flex shrink-0 items-center gap-2.5 whitespace-nowrap">
          <ChipBalancePill chips={chips} lastDelta={lastChipDelta} compact />

          <button
            type="button"
            data-hud-btn="筹码"
            {...bindInstantPress(toggleDisplayInBb, () => onRecordTap('筹码'))}
            className={`ios-hit-extend inline-flex min-h-[54px] shrink-0 touch-manipulation select-none items-center gap-1.5 rounded-xl border px-3 text-base font-black transition-colors active:scale-95 cursor-pointer ${
              displayInBb
                ? 'border-amber-300/75 bg-amber-400/25 text-amber-200 shadow'
                : 'hud-glass text-amber-100 hover:border-amber-300/50'
            }`}
            aria-label="切换筹码或 BB 显示"
            title="一键切换筹码数值 / 大盲倍数 (BB) 显示"
          >
            <Coins className="h-4.5 w-4.5 text-amber-300" />
            <span>{displayInBb ? 'BB' : '筹码'}</span>
          </button>

          <button
            type="button"
            data-hud-btn="GTO教练"
            {...bindInstantPress(
              () => {
                toggleHud();
                onCloseTools();
              },
              () => onRecordTap('GTO教练'),
            )}
            aria-expanded={hudEnabled}
            className={`ios-hit-extend inline-flex min-h-[54px] shrink-0 touch-manipulation select-none items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-base font-black transition-colors active:scale-95 cursor-pointer ${
              hudEnabled
                ? 'game-btn-gold'
                : 'hud-glass text-amber-100 hover:border-amber-300/50'
            }`}
          >
            <BrainCircuit className="h-4.5 w-4.5" />
            <span>GTO 教练</span>
          </button>

          <button
            type="button"
            data-hud-btn="工具"
            {...bindInstantPress(onToggleTools, () => onRecordTap('工具'))}
            aria-expanded={toolsOpen}
            className={`ios-hit-extend inline-flex min-h-[54px] shrink-0 touch-manipulation select-none items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-base font-black transition-colors active:scale-95 cursor-pointer ${
              toolsOpen
                ? 'game-btn-gold'
                : 'hud-glass text-amber-100 hover:border-amber-300/50'
            }`}
          >
            <SlidersHorizontal className="h-4.5 w-4.5 text-amber-300" />
            <span>工具</span>
          </button>
        </div>
      </header>

      {/* Collapsible Secondary Tools Drawer */}
      <AnimatePresence>
        {toolsOpen && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            style={{
              right: 'max(16px, var(--stage-safe-right, 0px))',
              top: minTopStage + 60,
            }}
            className="hud-glass pointer-events-auto absolute z-50 w-[290px] space-y-3 rounded-2xl p-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-base font-black text-amber-200">
                牌桌工具与盲测
                <span className="ml-2 font-mono text-[10px] text-emerald-200/70">
                  {APP_VERSION}
                  {tapDebug ? ` · #${tapDebug.count}` : ''}
                </span>
              </span>
              <button
                type="button"
                {...bindInstantPress(onCloseTools, () => onRecordTap('关闭工具'))}
                aria-label="关闭工具栏"
                className="ios-hit-extend flex h-11 w-11 items-center justify-center rounded-lg bg-white/10 text-amber-100 hover:bg-white/20 active:scale-95 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={toggleOutsQuiz}
              className={`flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3.5 text-base font-black transition cursor-pointer ${
                outsQuizEnabled
                  ? 'border-sky-300/75 bg-sky-500/25 text-sky-100'
                  : 'border-white/15 bg-white/5 text-slate-300'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-4.5 w-4.5 text-sky-300" /> Outs 盲测
              </span>
              <span className="font-mono tabular-nums-strict text-sm text-amber-300">
                {outsQuizEnabled ? '已开启' : '已关闭'} · {trainingPoints}分
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={toggleSfx}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border text-base font-black cursor-pointer ${
                  sfxEnabled
                    ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100'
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
                    ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100'
                    : 'border-white/15 bg-white/5 text-slate-300'
                }`}
              >
                {voiceEnabled ? <Megaphone className="h-4.5 w-4.5" /> : <MicOff className="h-4.5 w-4.5" />}
                <span>语音</span>
              </button>
            </div>

            <FullscreenButton showLabel className="w-full justify-center" />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
});
