import React, { useEffect, useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  BrainCircuit,
  Coins,
  Home,
  Megaphone,
  MicOff,
  Sparkles,
  Volume2,
  VolumeX,
  ZoomIn,
} from 'lucide-react';
import { PlayingCard } from '../../../shared/cards/PlayingCard';
import { ChipBalancePill, ChipStack, FullscreenButton } from '../../../shared/components';
import { TableEffects } from '../../../shared/effects/TableEffects';
import { isTextInputFocused } from '../../../shared/hooks/keyboard';
import { GameStageShell, StagePortal } from '../../../shared/stage';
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
  1: { posClass: 'top-[37%] left-1 z-10', betAlign: 'right' },
  2: { posClass: 'top-[1%] left-1 z-10', betAlign: 'right' },
  3: { posClass: 'top-0 left-1/2 -translate-x-1/2 z-20', betAlign: 'bottom-right' },
  4: { posClass: 'top-[1%] right-1 z-10', betAlign: 'left' },
  5: { posClass: 'top-[37%] right-1 z-10', betAlign: 'left' },
};

const STREET_TITLES: Record<string, string> = {
  preflop: '翻前 Pre-Flop',
  flop: '翻牌 Flop',
  turn: '转牌 Turn',
  river: '河牌 River',
  showdown: '摊牌结算 Showdown',
};

export const HoldemTable: React.FC<HoldemTableProps> = ({ onExitToLobby }) => {
  const chips = usePlayerStore((s) => s.chips);
  const lastChipDelta = usePlayerStore((s) => s.lastChipDelta);
  const humanAvatarId = usePlayerStore((s) => s.avatarId);
  const sfxEnabled = usePlayerStore((s) => s.sfxEnabled);
  const voiceEnabled = usePlayerStore((s) => s.voiceEnabled);
  const largeCardFont = usePlayerStore((s) => s.largeCardFont);
  const toggleSfx = usePlayerStore((s) => s.toggleSfx);
  const toggleVoice = usePlayerStore((s) => s.toggleVoice);
  const toggleLargeCardFont = usePlayerStore((s) => s.toggleLargeCardFont);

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
    <GameStageShell theme="holdem" className="flex flex-col">
      {/* All-in Dramatic Spotlight Overlay inside 1280x720 Stage */}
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

      {/* Top Floating Casino HUD Bar */}
      <header className="relative z-20 flex h-[50px] w-full shrink-0 items-center justify-between gap-2 px-4 pt-1.5">
        <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
          <button
            type="button"
            onClick={openHub}
            className="hud-glass inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-sm font-bold text-amber-100 hover:border-amber-300/60 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>训练营</span>
          </button>
          <button
            type="button"
            onClick={onExitToLobby}
            className="hud-glass inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-sm font-bold text-emerald-100 hover:border-amber-300/60 cursor-pointer"
          >
            <Home className="h-4 w-4" />
            <span>大厅</span>
          </button>

          <div className="flex items-center gap-1.5 text-xs">
            <span className="rounded-xl border border-amber-300/40 bg-amber-400/15 px-2.5 py-1.5 font-mono tabular-nums-strict font-black text-amber-200">
              6-Max · {handState.smallBlind}/{handState.bigBlind}
            </span>
            <span className="rounded-xl border border-white/10 bg-black/45 px-2.5 py-1.5 font-bold tabular-nums-strict text-emerald-200">
              第 #{handState.handId} 手 · {STREET_TITLES[handState.street]}
            </span>
            {isBranchedReplay && (
              <span className="rounded-lg border border-sky-400/40 bg-sky-500/20 px-2.5 py-1 text-xs font-black text-sky-200">
                分支重演
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
          <ChipBalancePill chips={chips} lastDelta={lastChipDelta} compact />

          <button
            type="button"
            onClick={toggleDisplayInBb}
            className={`inline-flex shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1.5 text-sm font-black transition cursor-pointer ${
              displayInBb
                ? 'border-amber-300/75 bg-amber-400/25 text-amber-200 shadow'
                : 'hud-glass text-amber-100 hover:border-amber-300/50'
            }`}
            aria-label="切换筹码或 BB 显示"
            title="一键切换筹码数值 / 大盲倍数 (BB) 显示"
          >
            <Coins className="h-4 w-4 text-amber-300" />
            <span>{displayInBb ? 'BB' : '筹码'}</span>
          </button>

          <button
            type="button"
            onClick={toggleOutsQuiz}
            className={`inline-flex shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1.5 text-sm font-black transition cursor-pointer ${
              outsQuizEnabled
                ? 'border-sky-300/75 bg-sky-500/25 text-sky-100 shadow'
                : 'hud-glass text-slate-300 hover:border-amber-300/50'
            }`}
            title="开启后在翻牌/转牌听牌时弹窗进行 8 秒 Outs 盲测"
          >
            <Sparkles className="h-4 w-4" />
            <span>Outs</span>
            <span className="rounded bg-black/45 px-1.5 font-mono tabular-nums-strict text-xs text-amber-300">
              {trainingPoints}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleHud}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-sm font-black transition cursor-pointer ${
              hudEnabled
                ? 'game-btn-gold'
                : 'hud-glass text-slate-300 hover:border-amber-300/50'
            }`}
          >
            <BrainCircuit className="h-4 w-4" />
            <span>GTO HUD</span>
          </button>

          <button
            type="button"
            onClick={toggleSfx}
            className={`hud-glass inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-sm font-bold cursor-pointer ${
              sfxEnabled ? 'text-emerald-200' : 'text-slate-400'
            }`}
            aria-label="音效开关"
            title="音效开关"
          >
            {sfxEnabled ? (
              <Volume2 className="h-4 w-4 text-emerald-300" />
            ) : (
              <VolumeX className="h-4 w-4 text-slate-400" />
            )}
            <span>音效</span>
          </button>
          <button
            type="button"
            onClick={toggleVoice}
            className={`hud-glass inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-sm font-bold cursor-pointer ${
              voiceEnabled ? 'text-emerald-200' : 'text-slate-400'
            }`}
            aria-label="语音开关"
            title="语音开关"
          >
            {voiceEnabled ? (
              <Megaphone className="h-4 w-4 text-emerald-300" />
            ) : (
              <MicOff className="h-4 w-4 text-slate-400" />
            )}
            <span>语音</span>
          </button>
          <button
            type="button"
            onClick={toggleLargeCardFont}
            className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-sm font-bold cursor-pointer ${
              largeCardFont
                ? 'border border-amber-300/70 bg-amber-400/20 text-amber-200'
                : 'hud-glass text-amber-100'
            }`}
            aria-label="大字模式"
            title="适老大字清晰模式"
          >
            <ZoomIn className="h-4 w-4 text-amber-300" />
            <span>大字</span>
          </button>
          <FullscreenButton compact showLabel />
        </div>
      </header>

      {/* Main Arena: Full-Width 3D Oval Table + Optional 310px Coach HUD */}
      <div className="relative z-10 flex min-h-0 w-full flex-1 items-stretch gap-3 px-4 py-1.5">
        {/* Left/Center Poker Table Column */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-between gap-1.5">
          {/* Stadium Table Container — fills full dynamic stage width */}
          <div className="relative flex min-h-0 w-full flex-1 items-center justify-center">
            {/* Multi-Layer 3D Walnut -> Leather Armrest -> Brushed Brass -> Emerald Speed Cloth */}
            <div className="holdem-rail-outer relative h-[68%] w-[78%] rounded-[999px] p-[6px]">
              <div className="holdem-leather-rail relative h-full w-full rounded-[999px] p-[12px]">
                {/* Stitched Leather Inner Seam */}
                <div className="pointer-events-none absolute inset-[5px] rounded-[999px] border border-dashed border-amber-200/15" />

                <div className="holdem-brass-bezel relative h-full w-full rounded-[999px] p-[3px]">
                  <div className="holdem-felt-surface relative flex h-full w-full flex-col items-center justify-center pt-3 rounded-[999px]">
                    {/* Inner Gold Betting Line Oval */}
                    <div className="pointer-events-none absolute inset-4 rounded-[999px] border border-amber-300/20" />
                    <div className="pointer-events-none absolute inset-7 rounded-[999px] border border-dashed border-amber-200/10" />

                    {/* Pot & Side Pots Breakdown */}
                    <div className="relative z-10 mb-2 flex flex-col items-center gap-1">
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
                        <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/50 bg-black/75 px-4 py-1 shadow-lg backdrop-blur">
                          <span className="text-sm font-bold text-amber-200/90">总底池</span>
                          <span className="font-mono tabular-nums-strict text-lg font-black text-amber-300">
                            {formatChipsOrBb(handState.pot, handState.bigBlind, displayInBb)}
                          </span>
                        </div>
                      </div>

                      {livePots.length > 1 && (
                        <div className="flex flex-wrap justify-center gap-1.5">
                          {livePots.map((pot) => (
                            <span
                              key={pot.id}
                              className="rounded-full border border-white/15 bg-black/75 px-2.5 py-0.5 font-mono tabular-nums-strict text-xs font-bold text-emerald-200"
                            >
                              {pot.label}: {formatChipsOrBb(pot.amount, handState.bigBlind, displayInBb)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* 5 Community Cards Recessed Wells */}
                    <div className="relative z-10 flex items-center justify-center gap-2.5">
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
                            <PlayingCard card={card} size="md" selected={isWinCard} largeFont={largeCardFont} />
                          </motion.div>
                        );
                      })}
                    </div>

                    {/* Subtle Gold Club Felt Crest */}
                    <div className="pointer-events-none mt-1.5 text-xs font-black tracking-[0.28em] text-amber-200/20 uppercase select-none">
                      ROYAL TEXAS HOLD’EM · 6-MAX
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
                    largeFont={largeCardFont}
                  />
                </div>
              );
            })}

            {/* Collapsible Real-time Action Ticker (bottom-left below Seat 1) */}
            <div className="pointer-events-none absolute bottom-1 left-1 z-25">
              <ActionTicker
                handState={handState}
                displayInBb={displayInBb}
                defaultOpen={true}
              />
            </div>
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

        {/* Inline GTO Coach HUD */}
        {hudEnabled && (
          <div className="h-full w-[310px] shrink-0">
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
            />
          </div>
        )}
      </div>

      {/* 13x13 GTO Range Matrix Modal (Portaled into 1280x720 Stage) */}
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
    </GameStageShell>
  );
};
