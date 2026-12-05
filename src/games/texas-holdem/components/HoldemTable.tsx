import React, { useEffect, useMemo, useState } from 'react';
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
import { PlayingCard } from '../../../shared/cards/PlayingCard';
import { ChipBalancePill, ChipStack, FullscreenButton } from '../../../shared/components';
import { TableEffects } from '../../../shared/effects/TableEffects';
import { isTextInputFocused } from '../../../shared/hooks/keyboard';
import { GameStageShell, StagePortal, useStage } from '../../../shared/stage';
import { bindInstantPress } from '../../../shared/utils/instantPress';
import { APP_VERSION } from '../../../shared/version';
import { usePlayerStore } from '../../../shared/store/playerStore';
import { AI_PERSONAS_BY_SEAT } from '../ai/personas';
import { calculateSidePots } from '../engine/sidePots';
import { ActionControlBar } from './ActionControlBar';
import { ActionTicker } from './ActionTicker';
import { CoachHudPanel } from './CoachHudPanel';
import { HandReviewModal } from './HandReviewModal';
import { OutsQuizModal } from './OutsQuizModal';
import { PlayerSeatNode } from './PlayerSeatNode';
import { PreflopRangeMatrix } from './PreflopRangeMatrix';
import { useHoldemGameStore } from '../store/holdemGameStore';
import { useHoldemProfileStore } from '../store/holdemProfileStore';
import { formatChipsOrBb } from '../utils/formatChips';

interface HoldemTableProps {
  onExitToLobby: () => void;
}

const SEAT_POSITIONS: Record<
  number,
  { posClass: string; betAlign: 'top' | 'bottom' | 'bottom-right' | 'left' | 'right' }
> = {
  0: { posClass: 'bottom-0 left-1/2 -translate-x-1/2 z-20', betAlign: 'top' },
  1: { posClass: 'bottom-[44px] left-1 z-10', betAlign: 'right' },
  2: { posClass: 'top-0 left-1 z-10', betAlign: 'right' },
  3: { posClass: 'top-0 left-1/2 -translate-x-1/2 z-20', betAlign: 'bottom-right' },
  4: { posClass: 'top-0 right-1 z-10', betAlign: 'left' },
  5: { posClass: 'bottom-[44px] right-1 z-10', betAlign: 'left' },
};

const STREET_TITLES: Record<string, string> = {
  preflop: '翻前',
  flop: '翻牌',
  turn: '转牌',
  river: '河牌',
  showdown: '摊牌结算',
};

export const HoldemTable: React.FC<HoldemTableProps> = ({ onExitToLobby }) => {
  const { scale } = useStage();
  const minTopStage = Math.max(18, Math.ceil(30 / Math.max(0.25, scale)));
  const [tapDebug, setTapDebug] = useState<{ count: number; label: string } | null>(null);
  const [pressedBtn, setPressedBtn] = useState<string | null>(null);

  const recordTap = (label: string) => {
    setTapDebug((prev) => ({ count: (prev?.count ?? 0) + 1, label }));
    setPressedBtn(label);
    setTimeout(() => {
      setPressedBtn((cur) => (cur === label ? null : cur));
    }, 200);
  };

  const chips = usePlayerStore((s) => s.chips);
  const lastChipDelta = usePlayerStore((s) => s.lastChipDelta);
  const humanAvatarId = usePlayerStore((s) => s.avatarId);
  const sfxEnabled = usePlayerStore((s) => s.sfxEnabled);
  const voiceEnabled = usePlayerStore((s) => s.voiceEnabled);
  const toggleSfx = usePlayerStore((s) => s.toggleSfx);
  const toggleVoice = usePlayerStore((s) => s.toggleVoice);

  const hudEnabled = useHoldemProfileStore((s) => s.hudEnabled);
  const outsQuizEnabled = useHoldemProfileStore((s) => s.outsQuizEnabled);
  const displayInBb = useHoldemProfileStore((s) => s.displayInBb);
  const trainingPoints = useHoldemProfileStore((s) => s.trainingPoints);
  const toggleHud = useHoldemProfileStore((s) => s.toggleHud);
  const toggleOutsQuiz = useHoldemProfileStore((s) => s.toggleOutsQuiz);
  const toggleDisplayInBb = useHoldemProfileStore((s) => s.toggleDisplayInBb);

  const handState = useHoldemGameStore((s) => s.handState);
  const hudStats = useHoldemGameStore((s) => s.hudStats);
  const coachAnalysis = useHoldemGameStore((s) => s.coachAnalysis);
  const coachLoading = useHoldemGameStore((s) => s.coachLoading);
  const activeReview = useHoldemGameStore((s) => s.activeReview);
  const showReviewModal = useHoldemGameStore((s) => s.showReviewModal);
  const showMatrixModal = useHoldemGameStore((s) => s.showMatrixModal);
  const allInSpotlight = useHoldemGameStore((s) => s.allInSpotlight);
  const tableFx = useHoldemGameStore((s) => s.tableFx);
  const outsQuiz = useHoldemGameStore((s) => s.outsQuiz);
  const isFastForwarding = useHoldemGameStore((s) => s.isFastForwarding);
  const isBranchedReplay = useHoldemGameStore((s) => s.isBranchedReplay);

  const openHub = useHoldemGameStore((s) => s.openHub);
  const startNextHand = useHoldemGameStore((s) => s.startNextHand);
  const submitHeroAction = useHoldemGameStore((s) => s.submitHeroAction);
  const submitOutsQuizAnswer = useHoldemGameStore((s) => s.submitOutsQuizAnswer);
  const dismissOutsQuiz = useHoldemGameStore((s) => s.dismissOutsQuiz);
  const fastForwardHand = useHoldemGameStore((s) => s.fastForwardHand);
  const openReviewModal = useHoldemGameStore((s) => s.openReviewModal);
  const closeReviewModal = useHoldemGameStore((s) => s.closeReviewModal);
  const setShowMatrixModal = useHoldemGameStore((s) => s.setShowMatrixModal);
  const clearTableFx = useHoldemGameStore((s) => s.clearTableFx);
  const branchFromStreet = useHoldemGameStore((s) => s.branchFromStreet);

  const [toolsOpen, setToolsOpen] = useState(false);

  const livePots = useMemo(() => {
    if (!handState) return [];
    if (handState.showdown) return handState.showdown.pots;
    return calculateSidePots(
      handState.players.map((p) => ({
        seat: p.seat,
        totalCommitted: p.totalCommitted,
        folded: p.folded,
      })),
    );
  }, [handState]);

  const winningCardIdSet = useMemo(
    () => new Set(handState?.showdown?.winningCardIds ?? []),
    [handState?.showdown?.winningCardIds],
  );

  useEffect(() => {
    if (!handState) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (isTextInputFocused(e.target)) return;
      if (showReviewModal || Boolean(outsQuiz && outsQuiz.active)) return;

      if (e.key === 'Escape' && showMatrixModal) {
        e.preventDefault();
        setShowMatrixModal(false);
        return;
      }

      if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setShowMatrixModal(!showMatrixModal);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handState, outsQuiz, setShowMatrixModal, showMatrixModal, showReviewModal]);

  if (!handState) return null;

  const hero = handState.players.find((p) => p.seat === 0)!;
  const isHeroTurn = !handState.isHandOver && handState.activeSeat === 0;
  const isShowdown = handState.street === 'showdown';

  return (
    <GameStageShell theme="holdem">
      <div className="relative flex h-full w-full flex-col overflow-hidden">
        {/* All-in Dramatic Spotlight Overlay */}
        <AnimatePresence>
          {allInSpotlight && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="pointer-events-none absolute inset-0 z-30 bg-[radial-gradient(circle_at_50%_45%,transparent_18%,rgba(0,0,0,0.82)_75%)]"
            />
          )}
        </AnimatePresence>

        {/* Top Floating Casino HUD Bar (dynamically guarantees top >= 28px CSS on all scales) */}
        <header
          style={{
            paddingLeft: 'max(14px, min(var(--stage-safe-left, 0px), 110px))',
            paddingRight: 'max(18px, min(var(--stage-safe-right, 0px), 110px))',
            paddingTop: `max(${minTopStage}px, var(--stage-safe-top, 0px))`,
          }}
          className="relative z-40 flex w-full shrink-0 items-center justify-between gap-3"
        >
        <div className="flex shrink-0 items-center gap-2.5 whitespace-nowrap">
          <button
            type="button"
            {...bindInstantPress(openHub, () => recordTap('专区'))}
            className={`ios-hit-extend hud-glass inline-flex min-h-[50px] touch-manipulation select-none items-center gap-1.5 rounded-xl px-3.5 text-base font-black text-amber-100 transition-colors active:scale-95 hover:border-amber-300/60 cursor-pointer ${
              pressedBtn === '专区' ? 'ring-2 ring-amber-300/90 scale-95' : ''
            }`}
          >
            <ArrowLeft className="h-4.5 w-4.5" />
            <span>专区</span>
          </button>
          <button
            type="button"
            {...bindInstantPress(onExitToLobby, () => recordTap('大厅'))}
            className={`ios-hit-extend hud-glass inline-flex min-h-[50px] touch-manipulation select-none items-center gap-1.5 rounded-xl px-3.5 text-base font-black text-emerald-100 transition-colors active:scale-95 hover:border-amber-300/60 cursor-pointer ${
              pressedBtn === '大厅' ? 'ring-2 ring-amber-300/90 scale-95' : ''
            }`}
          >
            <Home className="h-4.5 w-4.5" />
            <span>大厅</span>
          </button>

          <div className="flex items-center gap-1.5">
            <span className="rounded-xl border border-amber-300/40 bg-amber-400/15 px-2.5 py-1.5 font-mono tabular-nums-strict text-sm font-black text-amber-200">
              {handState.smallBlind}/{handState.bigBlind}
            </span>
            <span className="rounded-xl border border-white/15 bg-black/50 px-2.5 py-1.5 text-sm font-black tabular-nums-strict text-emerald-200">
              #{handState.handId} · {STREET_TITLES[handState.street]}
            </span>
            {isBranchedReplay && (
              <span className="rounded-lg border border-sky-400/40 bg-sky-500/20 px-2.5 py-1 text-sm font-black text-sky-200">
                分支重演
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2.5 whitespace-nowrap">
          <ChipBalancePill chips={chips} lastDelta={lastChipDelta} compact />

          <button
            type="button"
            {...bindInstantPress(toggleDisplayInBb, () => recordTap('筹码'))}
            className={`ios-hit-extend inline-flex min-h-[50px] shrink-0 touch-manipulation select-none items-center gap-1.5 rounded-xl border px-3 text-base font-black transition-colors active:scale-95 cursor-pointer ${
              displayInBb
                ? 'border-amber-300/75 bg-amber-400/25 text-amber-200 shadow'
                : 'hud-glass text-amber-100 hover:border-amber-300/50'
            } ${pressedBtn === '筹码' ? 'ring-2 ring-amber-300/90 scale-95' : ''}`}
            aria-label="切换筹码或 BB 显示"
            title="一键切换筹码数值 / 大盲倍数 (BB) 显示"
          >
            <Coins className="h-4.5 w-4.5 text-amber-300" />
            <span>{displayInBb ? 'BB' : '筹码'}</span>
          </button>

          <button
            type="button"
            {...bindInstantPress(
              () => {
                toggleHud();
                setToolsOpen(false);
              },
              () => recordTap('GTO教练'),
            )}
            aria-expanded={hudEnabled}
            className={`ios-hit-extend inline-flex min-h-[50px] shrink-0 touch-manipulation select-none items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-base font-black transition-colors active:scale-95 cursor-pointer ${
              hudEnabled
                ? 'game-btn-gold'
                : 'hud-glass text-amber-100 hover:border-amber-300/50'
            } ${pressedBtn === 'GTO教练' ? 'ring-2 ring-amber-300/90 scale-95' : ''}`}
          >
            <BrainCircuit className="h-4.5 w-4.5" />
            <span>GTO 教练</span>
          </button>

          <button
            type="button"
            {...bindInstantPress(() => setToolsOpen((p) => !p), () => recordTap('工具'))}
            aria-expanded={toolsOpen}
            className={`ios-hit-extend inline-flex min-h-[50px] shrink-0 touch-manipulation select-none items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-base font-black transition-colors active:scale-95 cursor-pointer ${
              toolsOpen
                ? 'game-btn-gold'
                : 'hud-glass text-amber-100 hover:border-amber-300/50'
            } ${pressedBtn === '工具' ? 'ring-2 ring-amber-300/90 scale-95' : ''}`}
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
              right: 'max(18px, min(var(--stage-safe-right, 0px), 110px))',
              top: minTopStage + 56,
            }}
            className="hud-glass absolute z-45 w-[290px] space-y-3 rounded-2xl p-4 shadow-2xl"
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
                {...bindInstantPress(() => setToolsOpen(false), () => recordTap('关闭工具'))}
                aria-label="关闭工具栏"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-amber-100 hover:bg-white/20 cursor-pointer"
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

      {/* Main Arena: Full-Width 3D Oval Table + Overlay Coach HUD */}
      <div
        style={{
          paddingLeft: 'max(12px, min(var(--stage-safe-left, 0px), 44px))',
          paddingRight: 'max(12px, min(var(--stage-safe-right, 0px), 44px))',
        }}
        className="relative z-10 flex min-h-0 w-full flex-1 flex-col items-center justify-between gap-1.5 py-1"
      >
        {/* Stadium Table Container */}
        <div className="relative flex min-h-0 w-full flex-1 items-center justify-center">
          {/* Multi-Layer 3D Walnut -> Leather Armrest -> Brushed Brass -> Emerald Speed Cloth */}
          <div className="holdem-rail-outer absolute inset-x-[176px] top-[30px] bottom-[54px] rounded-[999px] p-[5px]">
            <div className="holdem-leather-rail relative h-full w-full rounded-[999px] p-[10px]">
              {/* Stitched Leather Inner Seam */}
              <div className="pointer-events-none absolute inset-[4px] rounded-[999px] border border-dashed border-amber-200/15" />

              <div className="holdem-brass-bezel relative h-full w-full rounded-[999px] p-[3px]">
                <div className="holdem-felt-surface relative flex h-full w-full flex-col items-center justify-center rounded-[999px]">
                  {/* Inner Gold Betting Line Oval */}
                  <div className="pointer-events-none absolute inset-3.5 rounded-[999px] border border-amber-300/20" />
                  <div className="pointer-events-none absolute inset-6 rounded-[999px] border border-dashed border-amber-200/10" />

                  {/* Pot & Side Pots Breakdown */}
                  <div className="relative z-10 mb-1 flex flex-col items-center gap-1">
                    <div className="flex items-center gap-2">
                      {handState.pot > 0 && (
                        <ChipStack
                          amount={handState.pot}
                          displayText={formatChipsOrBb(
                            handState.pot,
                            handState.bigBlind,
                            displayInBb,
                          )}
                          compact
                        />
                      )}
                      <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/50 bg-black/75 px-4 py-0.5 shadow-lg backdrop-blur">
                        <span className="text-base font-black text-amber-200/95">总底池</span>
                        <span className="font-mono tabular-nums-strict text-xl font-black text-amber-300">
                          {formatChipsOrBb(handState.pot, handState.bigBlind, displayInBb)}
                        </span>
                      </div>
                    </div>

                    {livePots.length > 1 && (
                      <div className="flex flex-wrap justify-center gap-1.5">
                        {livePots.map((pot) => (
                          <span
                            key={pot.id}
                            className="rounded-full border border-white/15 bg-black/75 px-2.5 py-0.5 font-mono tabular-nums-strict text-sm font-black text-emerald-200"
                          >
                            {pot.label}: {formatChipsOrBb(pot.amount, handState.bigBlind, displayInBb)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 5 Community Cards Recessed Wells */}
                  <div className="relative z-10 flex items-center justify-center gap-2">
                    {Array.from({ length: 5 }, (_, idx) => {
                      const card = handState.communityCards[idx];
                      if (!card) {
                        return (
                          <div
                            key={`slot-${idx}`}
                            className="h-[var(--card-md-h)] w-[var(--card-md-w)] rounded-[11px] border border-amber-200/18 bg-black/25 shadow-[inset_0_2px_6px_rgba(0,0,0,0.6)]"
                          />
                        );
                      }
                      const isWinCard = isShowdown && winningCardIdSet.has(card.id);
                      return (
                        <motion.div
                          key={card.id}
                          initial={{ opacity: 0, y: -10, rotateY: 75 }}
                          animate={{ opacity: 1, y: 0, rotateY: 0 }}
                          transition={{ duration: 0.25, delay: idx >= 3 ? 0.05 : idx * 0.06 }}
                          className={
                            isWinCard
                              ? 'rounded-[11px] ring-2 ring-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.95)] scale-105'
                              : isShowdown && winningCardIdSet.size > 0
                                ? 'opacity-65'
                                : ''
                          }
                        >
                          <PlayingCard card={card} size="md" selected={isWinCard} />
                        </motion.div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 6 Player Seats Positioned Around the Rail */}
          {handState.players.map((p) => {
            const persona = AI_PERSONAS_BY_SEAT[p.seat];
            const isWinner = handState.showdown?.winnerSeats.includes(p.seat) ?? false;
            const wonAmount = handState.showdown?.totalWonBySeat[p.seat] ?? 0;
            const evalLabel = handState.showdown?.evalsBySeat[p.seat]?.description;
            const seatPos = SEAT_POSITIONS[p.seat] ?? SEAT_POSITIONS[0];
            return (
              <div key={p.seat} className={`absolute ${seatPos.posClass}`}>
                <PlayerSeatNode
                  player={p}
                  bigBlind={handState.bigBlind}
                  displayInBb={displayInBb}
                  isDealer={handState.dealerSeat === p.seat}
                  isActive={!handState.isHandOver && handState.activeSeat === p.seat}
                  isShowdown={isShowdown}
                  isWinner={isWinner}
                  wonAmount={wonAmount}
                  winningCardIds={winningCardIdSet}
                  persona={persona}
                  hudStat={hudStats[p.seat]}
                  humanAvatarId={humanAvatarId}
                  handEvalLabel={evalLabel}
                  betAlign={seatPos.betAlign}
                  compactTopLayout={p.seat === 3}
                />
              </div>
            );
          })}

          {/* Collapsible Real-time Action Ticker (collapsed by default on mobile stage) */}
          <div className="pointer-events-none absolute bottom-0 left-1 z-25">
            <ActionTicker
              handState={handState}
              displayInBb={displayInBb}
              defaultOpen={false}
            />
          </div>

          {/* Floating Overlay GTO Coach HUD Drawer (strictly inside upper table arena, never blocks ActionControlBar) */}
          <AnimatePresence>
            {hudEnabled && (
              <motion.div
                initial={{ opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 24 }}
                className="absolute right-1 top-1 bottom-1 z-35"
              >
                <CoachHudPanel
                  hudEnabled={hudEnabled}
                  outsQuizLocked={Boolean(outsQuiz && !outsQuiz.result)}
                  loading={coachLoading}
                  analysis={coachAnalysis}
                  heroCards={hero.holeCards}
                  heroPosition={hero.position}
                  isPreflop={handState.street === 'preflop'}
                  bigBlind={handState.bigBlind}
                  displayInBb={displayInBb}
                  onOpenMatrix={() => setShowMatrixModal(true)}
                  onClose={toggleHud}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Bottom Casino Action Control Dock */}
        <div className="w-full shrink-0">
          <ActionControlBar
            handState={handState}
            isHeroTurn={isHeroTurn}
            displayInBb={displayInBb}
            shortcutsDisabled={
              showMatrixModal || showReviewModal || Boolean(outsQuiz && outsQuiz.active)
            }
            onAction={submitHeroAction}
            onNextHand={startNextHand}
            onOpenReview={openReviewModal}
            onFastForward={fastForwardHand}
            isFastForwarding={isFastForwarding}
          />
        </div>
      </div>
      </div>

      {/* 13x13 GTO Range Matrix Modal */}
      {showMatrixModal && (
        <StagePortal>
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
            <div className="max-h-[92%] w-full max-w-2xl overflow-y-auto">
              <PreflopRangeMatrix
                heroCards={hero.holeCards}
                initialPosition={hero.position}
                initialFacingRaise={handState.currentBet > handState.bigBlind}
                onClose={() => setShowMatrixModal(false)}
              />
            </div>
          </div>
        </StagePortal>
      )}

      {/* 8-Second Outs Blind Test Modal */}
      {outsQuiz && outsQuiz.active && (
        <OutsQuizModal
          quiz={outsQuiz}
          heroCards={hero.holeCards}
          boardCards={handState.communityCards}
          trainingPoints={trainingPoints}
          onSubmit={submitOutsQuizAnswer}
          onDismiss={dismissOutsQuiz}
        />
      )}

      {/* Post-Hand EV Review Modal */}
      {showReviewModal && activeReview && (
        <HandReviewModal
          review={activeReview}
          handState={handState}
          onBranchFromStreet={(snaps, st) => branchFromStreet(snaps, st)}
          onClose={closeReviewModal}
        />
      )}

      <TableEffects fx={tableFx} onComplete={clearTableFx} />

      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1.5 left-1/2 z-20 -translate-x-1/2 select-none font-mono text-[10px] font-bold text-white/50"
      >
        {APP_VERSION}
        {tapDebug ? ` · ${tapDebug.label}#${tapDebug.count}` : ''}
      </div>
    </GameStageShell>
  );
};
