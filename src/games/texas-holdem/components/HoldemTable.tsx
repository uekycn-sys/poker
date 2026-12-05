import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useShallow } from 'zustand/react/shallow';
import { PlayingCard } from '../../../shared/cards/PlayingCard';
import { ChipStack } from '../../../shared/components';
import { TableEffects } from '../../../shared/effects/TableEffects';
import { isTextInputFocused } from '../../../shared/hooks/keyboard';
import { GameStageShell, StagePortal, useStage } from '../../../shared/stage';
import { APP_VERSION } from '../../../shared/version';
import { usePlayerStore } from '../../../shared/store/playerStore';
import { AI_PERSONAS_BY_SEAT } from '../ai/personas';
import { calculateSidePots } from '../engine/sidePots';
import { ActionControlBar } from './ActionControlBar';
import { ActionTicker } from './ActionTicker';
import { CoachHudPanel } from './CoachHudPanel';
import { HandReviewModal } from './HandReviewModal';
import { HoldemTopHudBar } from './HoldemTopHudBar';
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

export const HoldemTable: React.FC<HoldemTableProps> = ({ onExitToLobby }) => {
  const { scale } = useStage();
  const minTopStage = Math.max(20, Math.ceil(38 / Math.max(0.25, scale)));
  const [tapDebug, setTapDebug] = useState<{ count: number; label: string } | null>(null);
  const [toolsOpen, setToolsOpen] = useState(false);

  const recordTap = useCallback((label: string) => {
    setTapDebug((prev) => ({ count: (prev?.count ?? 0) + 1, label }));
  }, []);
  const toggleTools = useCallback(() => setToolsOpen((p) => !p), []);
  const closeTools = useCallback(() => setToolsOpen(false), []);

  const humanAvatarId = usePlayerStore((s) => s.avatarId);

  const {
    hudEnabled,
    displayInBb,
    trainingPoints,
    toggleHud,
  } = useHoldemProfileStore(
    useShallow((s) => ({
      hudEnabled: s.hudEnabled,
      displayInBb: s.displayInBb,
      trainingPoints: s.trainingPoints,
      toggleHud: s.toggleHud,
    })),
  );

  const {
    handState,
    hudStats,
    coachAnalysis,
    coachLoading,
    activeReview,
    showReviewModal,
    showMatrixModal,
    allInSpotlight,
    tableFx,
    outsQuiz,
    isFastForwarding,
    startNextHand,
    submitHeroAction,
    submitOutsQuizAnswer,
    dismissOutsQuiz,
    fastForwardHand,
    openReviewModal,
    closeReviewModal,
    setShowMatrixModal,
    clearTableFx,
    branchFromStreet,
  } = useHoldemGameStore(
    useShallow((s) => ({
      handState: s.handState,
      hudStats: s.hudStats,
      coachAnalysis: s.coachAnalysis,
      coachLoading: s.coachLoading,
      activeReview: s.activeReview,
      showReviewModal: s.showReviewModal,
      showMatrixModal: s.showMatrixModal,
      allInSpotlight: s.allInSpotlight,
      tableFx: s.tableFx,
      outsQuiz: s.outsQuiz,
      isFastForwarding: s.isFastForwarding,
      startNextHand: s.startNextHand,
      submitHeroAction: s.submitHeroAction,
      submitOutsQuizAnswer: s.submitOutsQuizAnswer,
      dismissOutsQuiz: s.dismissOutsQuiz,
      fastForwardHand: s.fastForwardHand,
      openReviewModal: s.openReviewModal,
      closeReviewModal: s.closeReviewModal,
      setShowMatrixModal: s.setShowMatrixModal,
      clearTableFx: s.clearTableFx,
      branchFromStreet: s.branchFromStreet,
    })),
  );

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
      <div className="relative flex h-full w-full flex-col">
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

        <HoldemTopHudBar
          onExitToLobby={onExitToLobby}
          minTopStage={minTopStage}
          toolsOpen={toolsOpen}
          onToggleTools={toggleTools}
          onCloseTools={closeTools}
          tapDebug={tapDebug}
          onRecordTap={recordTap}
        />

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
            <div className="holdem-rail-outer absolute inset-x-[176px] top-[30px] bottom-[54px] rounded-[999px] p-[5px]">
              <div className="holdem-leather-rail relative h-full w-full rounded-[999px] p-[10px]">
                <div className="pointer-events-none absolute inset-[4px] rounded-[999px] border border-dashed border-amber-200/15" />

                <div className="holdem-brass-bezel relative h-full w-full rounded-[999px] p-[3px]">
                  <div className="holdem-felt-surface relative flex h-full w-full flex-col items-center justify-center rounded-[999px]">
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
                        <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/50 bg-black/85 px-4 py-0.5 shadow-lg">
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

            {/* Collapsible Real-time Action Ticker */}
            <div className="pointer-events-none absolute bottom-0 left-1 z-25">
              <ActionTicker
                handState={handState}
                displayInBb={displayInBb}
                defaultOpen={false}
              />
            </div>

            {/* Floating Overlay GTO Coach HUD Drawer */}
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
