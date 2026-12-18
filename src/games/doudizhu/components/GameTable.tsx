import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpDown } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { calculatePublicMultiplier } from '../engine';
import { TableEffects } from '../../../shared/effects/TableEffects';
import { ChipBalancePill } from '../../../shared/components';
import { GameStageShell, useStage } from '../../../shared/stage';
import { bindInstantPress } from '../../../shared/utils/instantPress';
import { usePlayerStore } from '../../../shared/store/playerStore';
import { useDoudizhuProfileStore } from '../store/doudizhuProfileStore';
import { useDoudizhuGameStore } from '../store/doudizhuGameStore';
import { HandBar } from './HandBar';
import { BlindQuizModal } from './BlindQuizModal';
import { PlayerSeat } from './PlayerSeat';
import {
  DoudizhuRole,
  HeroTableFigure,
  OpponentTableFigure,
  RoleBadge,
} from './RoleIcons';
import { SettlementModal } from './SettlementModal';
import { TopHudBar } from './TopHudBar';
import { TablePlayedZone } from './TablePlayedZone';
import { HeroActionBar } from './HeroActionBar';
import { TableDrawers } from './TableDrawers';
import riversidePromenadeBgImg from '../../../assets/images/ddz_riverside_promenade_bg_1796105797906.webp';

const DIFFICULTY_LABELS = {
  casual: '休闲 AI',
  intermediate: '进阶 AI',
  master: '大师 AI',
};

const HeroCornerHud: React.FC = React.memo(() => {
  const {
    gameState,
    heroRole,
    handCount,
    doubleChoice0,
  } = useDoudizhuGameStore(
    useShallow((s) => ({
      gameState: s.gameState,
      heroRole: (s.gameState.landlordSeat === null ||
      s.gameState.phase === 'IDLE' ||
      s.gameState.phase === 'BIDDING'
        ? 'pending'
        : s.gameState.landlordSeat === 0
          ? 'landlord'
          : 'farmer') as DoudizhuRole,
      handCount: s.gameState.hands[0].length,
      doubleChoice0: s.gameState.doubleChoices[0],
    })),
  );
  const personalDouble = doubleChoice0 ?? 1;

  const { chips, lastChipDelta } = usePlayerStore(
    useShallow((s) => ({
      chips: s.chips,
      lastChipDelta: s.lastChipDelta,
    })),
  );

  const { sortMode, toggleSortMode } = useDoudizhuProfileStore(
    useShallow((s) => ({
      sortMode: s.sortMode,
      toggleSortMode: s.toggleSortMode,
    })),
  );

  const { scale } = useStage();
  const minBottomStage = Math.max(6, Math.ceil(6 / Math.max(0.25, scale)));

  const publicMult = calculatePublicMultiplier(
    gameState,
    gameState.settlement?.isSpring ?? false,
    gameState.settlement?.isAntiSpring ?? false,
  );
  const displayMultiplier = publicMult * personalDouble;

  return (
    <>
      {/* Compact Hero Info Strip Docked Over Hero Lower-Chest / Bottom-Left Corner */}
      <div
        style={{
          left: 'max(12px, min(var(--stage-safe-left, 0px), 44px))',
          bottom: `max(${minBottomStage}px, var(--stage-safe-bottom, 0px))`,
        }}
        className="ddz-hud-glass-compact pointer-events-none absolute z-30 flex h-[32px] items-center gap-1.5 rounded-[10px] px-2 whitespace-nowrap"
      >
        <RoleBadge role={heroRole} size="sm" />
        <span className="text-xs font-black text-white">我</span>
        <span className="font-mono tabular-nums text-xs font-black text-amber-200">
          {handCount}张
        </span>
        {personalDouble > 1 ? (
          <span className="rounded bg-rose-500/85 px-1 py-0.5 font-mono tabular-nums text-[11px] font-black leading-none text-white">
            ×{personalDouble}
          </span>
        ) : (
          (gameState.phase === 'DOUBLING' || gameState.phase === 'PLAYING') &&
          doubleChoice0 === 1 && (
            <span className="rounded bg-slate-600/85 px-1 py-0.5 text-[10px] font-black leading-none text-slate-100">
              不加倍
            </span>
          )
        )}
        <ChipBalancePill
          chips={chips}
          lastDelta={lastChipDelta}
          compact
          className="!border-amber-300/35 !bg-black/35 !px-1.5 !py-0.5 !text-[11px]"
        />
      </div>

      {/* Compact Bottom-Right Multiplier & Sort Controls Dock */}
      <div
        style={{
          right: 'max(12px, min(var(--stage-safe-right, 0px), 44px))',
          bottom: `max(${minBottomStage}px, var(--stage-safe-bottom, 0px))`,
        }}
        className="ddz-hud-glass-compact pointer-events-none absolute z-30 flex h-[32px] items-center gap-2 rounded-[10px] px-2.5 whitespace-nowrap"
      >
        <motion.div
          key={displayMultiplier}
          initial={{ scale: 1.15 }}
          animate={{ scale: 1 }}
          className="flex items-center gap-1"
        >
          <span className="inline-flex h-4.5 w-4.5 items-center justify-center rounded-full bg-gradient-to-b from-amber-300 to-amber-500 text-[10px] font-black text-amber-950 shadow">
            倍
          </span>
          <span className="font-mono tabular-nums text-sm font-black text-amber-200">
            ×{displayMultiplier}
          </span>
        </motion.div>

        <button
          type="button"
          {...bindInstantPress(toggleSortMode)}
          title="切换手牌排序方式"
          className="ios-hit-extend ios-hit-up pointer-events-auto flex h-[24px] touch-manipulation select-none items-center gap-1 rounded-lg border border-sky-200/35 bg-white/10 px-2 text-xs font-black text-sky-50 hover:bg-white/20 active:brightness-90 cursor-pointer whitespace-nowrap"
        >
          <ArrowUpDown className="h-3 w-3 text-amber-300" />
          <span>{sortMode === 'rank' ? '排序:点数' : '排序:牌型'}</span>
        </button>
      </div>
    </>
  );
});

const SettlementGate: React.FC<{ onExitToLobby: () => void }> = React.memo(({ onExitToLobby }) => {
  const { gameState, matchMode, resetActivePuzzle, startMatch, returnToHub } = useDoudizhuGameStore(
    useShallow((s) => ({
      gameState: s.gameState,
      matchMode: s.matchMode,
      resetActivePuzzle: s.resetActivePuzzle,
      startMatch: s.startMatch,
      returnToHub: s.returnToHub,
    })),
  );

  if (gameState.phase !== 'FINISHED') return null;

  return (
    <SettlementModal
      gameState={gameState}
      onPlayAgain={() => (matchMode === 'puzzle' ? resetActivePuzzle() : startMatch())}
      onReturnHub={returnToHub}
      onExitToLobby={onExitToLobby}
    />
  );
});

interface GameTableProps {
  onExitToLobby: () => void;
}

export const GameTable: React.FC<GameTableProps> = ({ onExitToLobby }) => {
  const {
    phase,
    landlordSeat,
    currentTurn,
    baseScore,
    mingpaiSeats,
    doubleChoice1,
    doubleChoice2,
    hand0Count,
    hand1,
    hand2,
    matchMode,
    activePuzzle,
    seatBubbles,
    hasHeroTablePlay,
    aiThinkingSeat,
    activeFx,
    clearSelection,
    tickTurnTimer,
    clearActiveFx,
  } = useDoudizhuGameStore(
    useShallow((s) => ({
      phase: s.gameState.phase,
      landlordSeat: s.gameState.landlordSeat,
      currentTurn: s.gameState.currentTurn,
      baseScore: s.gameState.baseScore,
      mingpaiSeats: s.gameState.mingpaiSeats,
      doubleChoice1: s.gameState.doubleChoices[1],
      doubleChoice2: s.gameState.doubleChoices[2],
      hand0Count: s.gameState.hands[0].length,
      hand1: s.gameState.hands[1],
      hand2: s.gameState.hands[2],
      matchMode: s.matchMode,
      activePuzzle: s.activePuzzle,
      seatBubbles: s.seatBubbles,
      hasHeroTablePlay: Boolean(s.tablePlays[0]),
      aiThinkingSeat: s.aiThinkingSeat,
      activeFx: s.activeFx,
      clearSelection: s.clearSelection,
      tickTurnTimer: s.tickTurnTimer,
      clearActiveFx: s.clearActiveFx,
    })),
  );

  const difficulty = useDoudizhuProfileStore((s) => s.difficulty);
  const { scale, stageSafeInsets } = useStage();
  const safeScale = Math.max(0.25, scale);
  const minTopStage = Math.max(12, Math.ceil(12 / safeScale));
  const safeTopExtra = Math.max(10, Math.ceil(10 / safeScale));
  const topClearanceStage = Math.max(minTopStage, stageSafeInsets.top + safeTopExtra);
  const minSideStage = Math.max(16, Math.ceil(16 / safeScale));
  const topHudBottom = topClearanceStage + 34;
  const [showPuzzleHint, setShowPuzzleHint] = useState(false);
  const [counterOpen, setCounterOpen] = useState(false);
  const [tapDebug, setTapDebug] = useState<{ count: number; label: string } | null>(null);

  const recordTap = useCallback((label: string) => {
    setTapDebug((prev) => ({ count: (prev?.count ?? 0) + 1, label }));
  }, []);

  const handleToggleCounter = useCallback(() => {
    setCounterOpen((prev) => {
      const next = !prev;
      if (next && useDoudizhuGameStore.getState().coachPanelOpen) {
        useDoudizhuGameStore.getState().toggleCoachPanel();
      }
      return next;
    });
  }, []);
  const handleCloseCounter = useCallback(() => setCounterOpen(false), []);
  const handleTogglePuzzleHint = useCallback(() => setShowPuzzleHint((p) => !p), []);
  const handleResetPuzzleHint = useCallback(() => setShowPuzzleHint(false), []);

  useEffect(() => {
    const id = setInterval(() => {
      tickTurnTimer();
    }, 1000);
    return () => clearInterval(id);
  }, [tickTurnTimer]);

  const isHumanTurn = currentTurn === 0;
  const shakeScreen = activeFx?.kind === 'BOMB' || activeFx?.kind === 'ROCKET';

  const isInteractiveTarget = (target: EventTarget | null) =>
    target instanceof Element &&
    Boolean(
      target.closest(
        'button, a, input, select, textarea, [role="button"], [role="dialog"], [data-card-index]',
      ),
    );

  const getSeatRole = (seat: 0 | 1 | 2): DoudizhuRole => {
    if (phase === 'IDLE' || phase === 'BIDDING' || landlordSeat === null) return 'pending';
    return landlordSeat === seat ? 'landlord' : 'farmer';
  };

  const heroRole = getSeatRole(0);
  const modeLabel =
    matchMode === 'puzzle' && activePuzzle
      ? `残局 #${activePuzzle.number} · ${activePuzzle.title}`
      : matchMode === 'replay-resume'
        ? '复盘重打 · 大师 AI'
        : DIFFICULTY_LABELS[difficulty];

  const backdropOverlay = (
    <>
      <img
        src={riversidePromenadeBgImg}
        alt=""
        decoding="async"
        referrerPolicy="no-referrer"
        className="h-full w-full object-cover object-center"
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-slate-950/50 via-slate-950/15 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-slate-950/65 via-slate-950/20 to-transparent" />
    </>
  );

  return (
    <GameStageShell theme="doudizhu" shake={shakeScreen} bleedOverlay={backdropOverlay}>
      <div
        onDoubleClick={(e) => {
          if (
            useDoudizhuGameStore.getState().selectedCardIds.length > 0 &&
            !isInteractiveTarget(e.target)
          ) {
            clearSelection();
          }
        }}
        onContextMenu={(e) => {
          if (
            useDoudizhuGameStore.getState().selectedCardIds.length > 0 &&
            !isInteractiveTarget(e.target)
          ) {
            e.preventDefault();
            clearSelection();
          }
        }}
        className="relative flex h-full w-full flex-col"
      >

        {/* Dynamic Particle Effects Canvas */}
        <TableEffects fx={activeFx} onComplete={clearActiveFx} />

        {/* Top Single-Line Symmetric HUD */}
        <TopHudBar
          onExitToLobby={onExitToLobby}
          topClearanceStage={topClearanceStage}
          minSideStage={minSideStage}
          counterOpen={counterOpen}
          onToggleCounter={handleToggleCounter}
          onCloseCounter={handleCloseCounter}
          showPuzzleHint={showPuzzleHint}
          onTogglePuzzleHint={handleTogglePuzzleHint}
          onResetPuzzleHint={handleResetPuzzleHint}
          onRecordTap={recordTap}
        />

        {/* Card Counter Popover, Tools Drawer & AI Coach Overlay */}
        <TableDrawers
          topHudBottom={topHudBottom}
          minSideStage={minSideStage}
          counterOpen={counterOpen}
          onCloseCounter={handleCloseCounter}
          modeLabel={modeLabel}
          tapDebug={tapDebug}
          onRecordTap={recordTap}
        />

        {/* Puzzle Description Banner */}
        {matchMode === 'puzzle' && activePuzzle && (
          <div className="pointer-events-none relative z-30 mx-auto mt-0.5 max-w-2xl rounded-xl border border-amber-400/35 bg-slate-950/85 px-4 py-1 text-center text-sm font-bold text-sky-100">
            <span className="font-black text-amber-300">残局目标：</span>
            {activePuzzle.description}
            {showPuzzleHint && (
              <div className="mt-1 rounded-lg bg-sky-500/20 px-3 py-1 text-sm text-sky-100">
                <span className="font-black text-amber-300">破解思路：</span>
                {activePuzzle.solutionExplanation}
              </div>
            )}
          </div>
        )}

        {/* Main Layered Stage Arena */}
        <div className="relative z-10 min-h-0 flex-1 overflow-hidden">
          {/* Waist-Up Opponents Seated Behind 10-o'clock & 2-o'clock Arch of the Table */}
          <div className="pointer-events-none absolute left-[22%] bottom-[52%] z-14 h-[44%] aspect-[3/4] -translate-x-1/2">
            <OpponentTableFigure
              seat={2}
              role={getSeatRole(2)}
              isCurrentTurn={currentTurn === 2 && phase !== 'FINISHED'}
              isAlarm={phase === 'PLAYING' && hand2.length <= 2}
            />
          </div>

          <div className="pointer-events-none absolute left-[78%] bottom-[52%] z-14 h-[44%] aspect-[3/4] -translate-x-1/2">
            <OpponentTableFigure
              seat={1}
              role={getSeatRole(1)}
              isCurrentTurn={currentTurn === 1 && phase !== 'FINISHED'}
              isAlarm={phase === 'PLAYING' && hand1.length <= 2}
            />
          </div>

          {/* Wide 2.5D Elliptical Table spanning full stage width and flush to bottom */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-[5.5%] right-[5.5%] top-[27%] bottom-[-14px] z-15"
          >
            <div className="ddz-table-oval pointer-events-none absolute inset-x-[4%] -bottom-[10px] h-[30px] bg-slate-950/55 blur-[10px]" />

            <div className="ddz-table-wood ddz-table-oval relative h-full w-full p-[12px]">
              <div className="ddz-table-leather h-full w-full rounded-[inherit] p-[3px]">
                <div className="ddz-table-brass h-full w-full rounded-[inherit] p-[2px]">
                  <div className="ddz-table-felt relative flex h-full w-full flex-col items-center overflow-hidden rounded-[inherit] pt-2.5">
                    <div className="pointer-events-none absolute inset-[14px] rounded-[inherit] border border-sky-100/22" />
                    <span
                      className={`relative z-10 text-[11px] font-bold tracking-widest text-sky-50/45 transition-opacity ${
                        hasHeroTablePlay ? 'opacity-0' : 'opacity-100'
                      }`}
                    >
                      {modeLabel} · 底分 {baseScore}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Opponent Nameplates, Rim Card Counts, Clocks & Callouts */}
          <PlayerSeat
            seat={2}
            name="上家"
            align="left"
            role={getSeatRole(2)}
            isCurrentTurn={currentTurn === 2 && phase !== 'FINISHED'}
            isThinking={aiThinkingSeat === 2}
            isMingpai={matchMode === 'puzzle' || mingpaiSeats.includes(2)}
            phase={phase}
            cards={hand2}
            bubble={seatBubbles[2]}
            doubleChoice={doubleChoice2}
            difficultyLabel={DIFFICULTY_LABELS[difficulty]}
          />

          <PlayerSeat
            seat={1}
            name="下家"
            align="right"
            role={getSeatRole(1)}
            isCurrentTurn={currentTurn === 1 && phase !== 'FINISHED'}
            isThinking={aiThinkingSeat === 1}
            isMingpai={matchMode === 'puzzle' || mingpaiSeats.includes(1)}
            phase={phase}
            cards={hand1}
            bubble={seatBubbles[1]}
            doubleChoice={doubleChoice1}
            difficultyLabel={DIFFICULTY_LABELS[difficulty]}
          />

          {/* Played Cards Zone */}
          <TablePlayedZone />

          {/* Hero Callout Text ("不叫" / "叫地主" / "不要") */}
          <AnimatePresence>
            {seatBubbles[0] && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.85 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85 }}
                className="pointer-events-none absolute left-1/2 top-[45%] -translate-x-1/2 z-30 whitespace-nowrap text-3xl font-black tracking-wide ddz-callout-text"
              >
                {seatBubbles[0]}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Hero Turn Action Controls Row */}
          <HeroActionBar />

          {/* Bottom-Left Half-Body Protagonist */}
          <div className="pointer-events-none absolute left-[10.5%] bottom-0 z-25 h-[44%] aspect-[3/4] -translate-x-1/2">
            <HeroTableFigure
              role={heroRole}
              isCurrentTurn={isHumanTurn && phase !== 'FINISHED'}
              isAlarm={phase === 'PLAYING' && hand0Count <= 2}
            />

            {phase === 'PLAYING' && hand0Count <= 2 && (
              <span className="siren-pulse absolute right-2 top-8 z-30 rounded-full bg-rose-600 px-2 py-0.5 text-xs font-black text-white shadow-lg">
                {hand0Count === 1 ? '报单' : '报双'}
              </span>
            )}
          </div>

          {/* Hero HandBar */}
          <div
            style={{ bottom: 'max(14px, min(var(--stage-safe-bottom, 0px), 20px))' }}
            className="absolute left-[52%] z-22 flex w-[min(820px,calc(100%-240px))] -translate-x-1/2 justify-center pl-2"
          >
            <HandBar />
          </div>

          <HeroCornerHud />
        </div>

        <BlindQuizModal />
        <SettlementGate onExitToLobby={onExitToLobby} />
      </div>
    </GameStageShell>
  );
};
