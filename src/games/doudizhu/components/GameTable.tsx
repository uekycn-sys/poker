import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowUpCircle,
  ArrowUpDown,
  Ban,
  BookOpen,
  Bot,
  Brain,
  ChevronsUp,
  ClipboardList,
  Crown,
  Eye,
  Home,
  Lightbulb,
  Megaphone,
  MicOff,
  RotateCcw,
  SlidersHorizontal,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  calculatePublicMultiplier,
  formatPatternLabel,
  matchPatternToBeat,
} from '../engine';
import { PlayingCard, STAGE_CARD_WIDTHS } from '../../../shared/cards/PlayingCard';
import { TableEffects } from '../../../shared/effects/TableEffects';
import { ChipBalancePill, FullscreenButton } from '../../../shared/components';
import { isTextInputFocused } from '../../../shared/hooks/keyboard';
import { GameStageShell } from '../../../shared/stage';
import { usePlayerStore } from '../../../shared/store/playerStore';
import { useDoudizhuProfileStore } from '../store/doudizhuProfileStore';
import { useDoudizhuGameStore } from '../store/doudizhuGameStore';
import { HandBar } from './HandBar';
import { CardCounterBar } from './CardCounterBar';
import { BlindQuizModal } from './BlindQuizModal';
import { PlayerSeat } from './PlayerSeat';
import {
  DoudizhuRole,
  GoldenAlarmClock,
  HeroTableFigure,
  OpponentTableFigure,
  RoleBadge,
  RoleEmblemIcon,
} from './RoleIcons';
import { SettlementModal } from './SettlementModal';
import riversidePromenadeBgImg from '../../../assets/images/ddz_riverside_promenade_bg_1796105797906.jpg';

const DIFFICULTY_LABELS = {
  casual: '休闲 AI',
  intermediate: '进阶 AI',
  master: '大师 AI',
};

interface GameTableProps {
  onExitToLobby: () => void;
}

export const GameTable: React.FC<GameTableProps> = ({ onExitToLobby }) => {
  const gameState = useDoudizhuGameStore((s) => s.gameState);
  const matchMode = useDoudizhuGameStore((s) => s.matchMode);
  const activePuzzle = useDoudizhuGameStore((s) => s.activePuzzle);
  const selectedCardIds = useDoudizhuGameStore((s) => s.selectedCardIds);
  const seatBubbles = useDoudizhuGameStore((s) => s.seatBubbles);
  const tablePlays = useDoudizhuGameStore((s) => s.tablePlays);
  const aiThinkingSeat = useDoudizhuGameStore((s) => s.aiThinkingSeat);
  const autoPlay = useDoudizhuGameStore((s) => s.autoPlay);
  const activeBlindQuiz = useDoudizhuGameStore((s) => s.activeBlindQuiz);
  const activeFx = useDoudizhuGameStore((s) => s.activeFx);
  const liveWinRate = useDoudizhuGameStore((s) => s.liveWinRate);
  const coachPanelOpen = useDoudizhuGameStore((s) => s.coachPanelOpen);
  const coachAdvice = useDoudizhuGameStore((s) => s.coachAdvice);
  const coachLoading = useDoudizhuGameStore((s) => s.coachLoading);
  const turnSecondsLeft = useDoudizhuGameStore((s) => s.turnSecondsLeft);

  const returnToHub = useDoudizhuGameStore((s) => s.returnToHub);
  const openPuzzlesScreen = useDoudizhuGameStore((s) => s.openPuzzlesScreen);
  const resetActivePuzzle = useDoudizhuGameStore((s) => s.resetActivePuzzle);
  const startMatch = useDoudizhuGameStore((s) => s.startMatch);
  const [showPuzzleHint, setShowPuzzleHint] = useState(false);
  const [counterOpen, setCounterOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);

  const humanBid = useDoudizhuGameStore((s) => s.humanBid);
  const humanMingpai = useDoudizhuGameStore((s) => s.humanMingpai);
  const humanDouble = useDoudizhuGameStore((s) => s.humanDouble);
  const clearSelection = useDoudizhuGameStore((s) => s.clearSelection);
  const cycleHint = useDoudizhuGameStore((s) => s.cycleHint);
  const humanPlaySelected = useDoudizhuGameStore((s) => s.humanPlaySelected);
  const humanPass = useDoudizhuGameStore((s) => s.humanPass);
  const tickTurnTimer = useDoudizhuGameStore((s) => s.tickTurnTimer);
  const toggleCoachPanel = useDoudizhuGameStore((s) => s.toggleCoachPanel);
  const requestLiveCoach = useDoudizhuGameStore((s) => s.requestLiveCoach);
  const selectCoachCards = useDoudizhuGameStore((s) => s.selectCoachCards);
  const toggleAutoPlay = useDoudizhuGameStore((s) => s.toggleAutoPlay);
  const cancelAutoPlay = useDoudizhuGameStore((s) => s.cancelAutoPlay);
  const clearActiveFx = useDoudizhuGameStore((s) => s.clearActiveFx);

  const chips = usePlayerStore((s) => s.chips);
  const lastChipDelta = usePlayerStore((s) => s.lastChipDelta);
  const sfxEnabled = usePlayerStore((s) => s.sfxEnabled);
  const voiceEnabled = usePlayerStore((s) => s.voiceEnabled);
  const toggleSfx = usePlayerStore((s) => s.toggleSfx);
  const toggleVoice = usePlayerStore((s) => s.toggleVoice);

  const difficulty = useDoudizhuProfileStore((s) => s.difficulty);
  const sortMode = useDoudizhuProfileStore((s) => s.sortMode);
  const toggleSortMode = useDoudizhuProfileStore((s) => s.toggleSortMode);

  const waitTurnLabel =
    gameState.currentTurn === 1
      ? '轮到下家操作…'
      : gameState.currentTurn === 2
        ? '轮到上家操作…'
        : null;

  useEffect(() => {
    const id = setInterval(() => {
      tickTurnTimer();
    }, 1000);
    return () => clearInterval(id);
  }, [tickTurnTimer]);

  const selectedCards = useMemo(
    () => gameState.hands[0].filter((c) => selectedCardIds.includes(c.id)),
    [gameState.hands, selectedCardIds],
  );
  const matchedSelection = useMemo(() => {
    if (selectedCards.length === 0) return null;
    return matchPatternToBeat(selectedCards, gameState.lastPlay?.pattern ?? null);
  }, [selectedCards, gameState.lastPlay]);

  const publicMult = calculatePublicMultiplier(
    gameState,
    gameState.settlement?.isSpring ?? false,
    gameState.settlement?.isAntiSpring ?? false,
  );
  const personalDouble = gameState.doubleChoices[0] ?? 1;
  const displayMultiplier = publicMult * personalDouble;

  const isHumanTurn = gameState.currentTurn === 0;
  const bottomRevealed = gameState.landlordSeat !== null;
  const shakeScreen = activeFx?.kind === 'BOMB' || activeFx?.kind === 'ROCKET';

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (isTextInputFocused(e.target)) return;
      if (activeBlindQuiz !== null || gameState.phase !== 'PLAYING') return;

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
      } else if (key === 'p' && gameState.lastPlay !== null) {
        e.preventDefault();
        humanPass();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeBlindQuiz,
    clearSelection,
    cycleHint,
    gameState.lastPlay,
    gameState.phase,
    humanPass,
    humanPlaySelected,
    isHumanTurn,
    matchedSelection,
    selectedCardIds.length,
  ]);

  const isInteractiveTarget = (target: EventTarget | null) =>
    target instanceof Element &&
    Boolean(
      target.closest(
        'button, a, input, select, textarea, [role="button"], [role="dialog"], [data-card-index]',
      ),
    );

  const getSeatRole = (seat: 0 | 1 | 2): DoudizhuRole => {
    if (gameState.landlordSeat === null) return 'pending';
    return gameState.landlordSeat === seat ? 'landlord' : 'farmer';
  };

  const heroRole = getSeatRole(0);
  const modeLabel =
    matchMode === 'puzzle' && activePuzzle
      ? `残局 #${activePuzzle.number} · ${activePuzzle.title}`
      : matchMode === 'replay-resume'
        ? '复盘重打 · 大师 AI'
        : DIFFICULTY_LABELS[difficulty];

  return (
    <GameStageShell theme="doudizhu" shake={shakeScreen}>
      <div
        onDoubleClick={(e) => {
          if (selectedCardIds.length > 0 && !isInteractiveTarget(e.target)) {
            clearSelection();
          }
        }}
        onContextMenu={(e) => {
          if (selectedCardIds.length > 0 && !isInteractiveTarget(e.target)) {
            e.preventDefault();
            clearSelection();
          }
        }}
        className="relative flex h-full w-full flex-col overflow-hidden"
      >
        {/* Bright Sunlit Sakura Riverside Promenade Backdrop */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
          <img
            src={riversidePromenadeBgImg}
            alt=""
            referrerPolicy="no-referrer"
            className="h-full w-full scale-[1.02] object-cover object-center"
          />
          <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-slate-950/50 via-slate-950/15 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-slate-950/65 via-slate-950/20 to-transparent" />
        </div>

        {/* Dynamic Particle Effects Canvas */}
        <TableEffects fx={activeFx} onComplete={clearActiveFx} />

        {/* Top Floating HUD Row (42px) */}
        <header className="relative z-30 flex h-[42px] shrink-0 items-start justify-between gap-2 px-3 pt-1">
          {/* Left Navigation & Card Counter Toggle */}
          <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
            <button
              type="button"
              onClick={onExitToLobby}
              title="返回大厅"
              className="ddz-hud-glass flex min-h-[34px] items-center gap-1.5 rounded-xl px-2.5 text-sm font-black text-sky-50 transition hover:border-amber-300/75 cursor-pointer"
            >
              <Home className="h-4 w-4 text-amber-300" />
              <span>大厅</span>
            </button>
            <button
              type="button"
              onClick={matchMode === 'puzzle' ? openPuzzlesScreen : returnToHub}
              title={matchMode === 'puzzle' ? '残局列表' : '斗地主专区'}
              className="ddz-hud-glass flex min-h-[34px] items-center gap-1.5 rounded-xl px-2.5 text-sm font-black text-white transition hover:border-amber-300/75 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>{matchMode === 'puzzle' ? '残局' : '专区'}</span>
            </button>
            {matchMode !== 'puzzle' && (
              <button
                type="button"
                onClick={() => {
                  setCounterOpen((prev) => !prev);
                  setToolsOpen(false);
                }}
                aria-expanded={counterOpen}
                title="展开或收起记牌器"
                className={`flex min-h-[34px] items-center gap-1.5 rounded-xl px-2.5 text-sm font-black transition cursor-pointer ${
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

          {/* Center Flush Recessed Bottom-Cards Dock (Matches Top-Center Tray in Reference) */}
          <div className="-mt-1 flex min-w-0 items-center justify-center">
            {matchMode === 'puzzle' && activePuzzle ? (
              <div className="ddz-hud-glass flex h-[38px] items-center gap-2 rounded-b-2xl border-t-0 px-3">
                <span className="whitespace-nowrap text-sm font-black text-amber-100">
                  残局 #{activePuzzle.number} · {activePuzzle.title}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowPuzzleHint(false);
                    resetActivePuzzle();
                  }}
                  className="flex min-h-[28px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-white/10 px-2.5 text-xs font-black text-amber-100 hover:bg-white/20 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> 重置
                </button>
                <button
                  type="button"
                  onClick={() => setShowPuzzleHint((p) => !p)}
                  className="flex min-h-[28px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-sky-500/25 px-2.5 text-xs font-black text-sky-100 hover:bg-sky-500/35 cursor-pointer"
                >
                  <BookOpen className="h-3.5 w-3.5" /> {showPuzzleHint ? '收起' : '解析'}
                </button>
              </div>
            ) : (
              <div className="flex h-[40px] shrink-0 items-center gap-2 rounded-b-2xl border-x border-b border-sky-200/40 bg-[#1f3b6e]/88 px-3 shadow-[0_8px_20px_rgba(15,23,42,0.4)] backdrop-blur-md whitespace-nowrap">
                <span className="text-xs font-black text-sky-100/90">底牌</span>
                <div className="flex items-center gap-1">
                  {gameState.bottomCards.map((c) =>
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

          {/* Right Controls: Auto-Play + Coach + Tools Drawer */}
          <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
            <button
              type="button"
              onClick={toggleAutoPlay}
              title={autoPlay ? '关闭自动托管（或点击任意手牌/按钮取消）' : '开启托管（轮到您时自动代打）'}
              className={`flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-sm font-black transition cursor-pointer ${
                autoPlay
                  ? 'border border-sky-300 bg-sky-500/45 text-white shadow animate-pulse'
                  : 'ddz-hud-glass text-sky-50 hover:border-amber-300/75'
              }`}
            >
              <Bot className="h-4 w-4 text-sky-300" />
              <span>{autoPlay ? '托管中' : '托管'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (!coachPanelOpen) {
                  setCounterOpen(false);
                  setToolsOpen(false);
                }
                toggleCoachPanel();
              }}
              aria-expanded={coachPanelOpen}
              title="AI 教练出牌分析"
              className={`flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-sm font-black transition cursor-pointer ${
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
              onClick={() => {
                setToolsOpen((prev) => !prev);
                setCounterOpen(false);
              }}
              aria-expanded={toolsOpen}
              title="设置、胜率与音效工具"
              className={`flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-sm font-black transition cursor-pointer ${
                toolsOpen
                  ? 'game-btn-gold'
                  : 'ddz-hud-glass text-amber-100 hover:border-amber-300/75'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4 text-amber-300" />
              <span>工具</span>
            </button>
          </div>
        </header>

        {/* Collapsible Card Counter Popover */}
        <AnimatePresence>
          {counterOpen && matchMode !== 'puzzle' && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="absolute left-1/2 top-[48px] z-40 -translate-x-1/2"
            >
              <CardCounterBar onClose={() => setCounterOpen(false)} />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Collapsible Secondary Tools Drawer (Win Rate, Audio, Voice, Fullscreen) */}
        <AnimatePresence>
          {toolsOpen && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="ddz-hud-glass absolute right-3 top-[48px] z-40 w-[300px] space-y-3 rounded-2xl p-4 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="text-base font-black text-amber-200">牌桌工具与胜率</span>
                <button
                  type="button"
                  onClick={() => setToolsOpen(false)}
                  aria-label="关闭工具栏"
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-amber-100 hover:bg-white/20 cursor-pointer"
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

        {/* Puzzle Description Banner */}
        {matchMode === 'puzzle' && activePuzzle && (
          <div className="relative z-30 mx-auto mt-0.5 max-w-2xl rounded-xl border border-amber-400/35 bg-slate-950/75 px-4 py-1 text-center text-sm font-bold text-sky-100 backdrop-blur-sm">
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
        <div className="relative z-10 min-h-0 flex-1">
          {/* Layer 1 (z-10): Half-Body Opponents Seated Behind the Wide Oval Table Shoulders */}
          <div className="pointer-events-none absolute left-[12%] top-[16px] z-10 h-[202px] w-[152px]">
            <OpponentTableFigure
              seat={2}
              role={getSeatRole(2)}
              isCurrentTurn={gameState.currentTurn === 2 && gameState.phase !== 'FINISHED'}
              isAlarm={gameState.phase === 'PLAYING' && gameState.hands[2].length <= 2}
            />
          </div>

          <div className="pointer-events-none absolute right-[12%] top-[16px] z-10 h-[202px] w-[152px]">
            <OpponentTableFigure
              seat={1}
              role={getSeatRole(1)}
              isCurrentTurn={gameState.currentTurn === 1 && gameState.phase !== 'FINISHED'}
              isAlarm={gameState.phase === 'PLAYING' && gameState.hands[1].length <= 2}
            />
          </div>

          {/* Layer 2 (z-15): Complete Full-Perimeter Honey-Oak & Royal-Blue Stadium-Oval Card Table */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[6%] top-[146px] bottom-[8px] z-15"
          >
            <div className="ddz-table-wood h-full w-full rounded-[172px] p-[7px]">
              <div className="ddz-table-leather h-full w-full rounded-[165px] p-[3px]">
                <div className="ddz-table-brass h-full w-full rounded-[162px] p-[2px]">
                  <div className="ddz-table-felt relative flex h-full w-full flex-col items-center overflow-hidden rounded-[160px] pt-1.5">
                    <div className="pointer-events-none absolute inset-2.5 rounded-[150px] border border-sky-100/18" />
                    <span
                      className={`relative z-10 text-[11px] font-bold tracking-widest text-sky-100/45 transition-opacity ${
                        tablePlays[0] ? 'opacity-0' : 'opacity-100'
                      }`}
                    >
                      {modeLabel} · 底分 {gameState.baseScore}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Layer 3 (z-25): Opponent Nameplates, Rail Card Counts, Clocks & Callouts */}
          <PlayerSeat
            seat={2}
            name="上家"
            align="left"
            role={getSeatRole(2)}
            isCurrentTurn={gameState.currentTurn === 2 && gameState.phase !== 'FINISHED'}
            isThinking={aiThinkingSeat === 2}
            isMingpai={matchMode === 'puzzle' || gameState.mingpaiSeats.includes(2)}
            phase={gameState.phase}
            cards={gameState.hands[2]}
            bubble={seatBubbles[2]}
            doubleChoice={gameState.doubleChoices[2]}
            difficultyLabel={DIFFICULTY_LABELS[difficulty]}
          />

          <PlayerSeat
            seat={1}
            name="下家"
            align="right"
            role={getSeatRole(1)}
            isCurrentTurn={gameState.currentTurn === 1 && gameState.phase !== 'FINISHED'}
            isThinking={aiThinkingSeat === 1}
            isMingpai={matchMode === 'puzzle' || gameState.mingpaiSeats.includes(1)}
            phase={gameState.phase}
            cards={gameState.hands[1]}
            bubble={seatBubbles[1]}
            doubleChoice={gameState.doubleChoices[1]}
            difficultyLabel={DIFFICULTY_LABELS[difficulty]}
          />

          {/* Layer 4 (z-20): Played Cards Zone Inside Upper-Center of Full Oval Felt */}
          <div className="pointer-events-none absolute inset-x-[19%] top-[174px] z-20 flex h-[84px] items-center justify-between gap-2">
            {([2, 0, 1] as const).map((seat) => {
              const play = tablePlays[seat];
              const alignClass =
                seat === 2 ? 'justify-start' : seat === 1 ? 'justify-end' : 'justify-center';
              const rowAlignClass =
                seat === 2 ? 'items-start' : seat === 1 ? 'items-end' : 'items-center';
              const initialOffset =
                seat === 2 ? { x: -24, y: 0 } : seat === 1 ? { x: 24, y: 0 } : { x: 0, y: 18 };
              const cardCount = play?.cards.length ?? 0;
              const cardWidth = STAGE_CARD_WIDTHS.md;
              const visibleStep = cardCount <= 4 ? 42 : cardCount <= 7 ? 32 : 26;
              const overlapPx = Math.max(12, cardWidth - visibleStep);
              const maxPerRow = 10;
              const cardRows = play
                ? play.cards.length > maxPerRow
                  ? [
                      play.cards.slice(0, Math.ceil(play.cards.length / 2)),
                      play.cards.slice(Math.ceil(play.cards.length / 2)),
                    ]
                  : [play.cards]
                : [];
              const playScaleCls =
                cardRows.length > 1
                  ? 'scale-[0.64]'
                  : cardCount >= 6
                    ? 'scale-[0.72]'
                    : 'scale-[0.76]';
              const originCls =
                seat === 2 ? 'origin-left' : seat === 1 ? 'origin-right' : 'origin-center';

              return (
                <div key={seat} className={`flex min-w-0 flex-1 overflow-visible ${alignClass}`}>
                  <AnimatePresence mode="wait">
                    {play && (
                      <motion.div
                        key={`play-${seat}-${play.cards.map((c) => c.id).join('-')}`}
                        initial={{ opacity: 0, ...initialOffset, scale: 0.85 }}
                        animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.85 }}
                        className={`flex flex-col ${rowAlignClass} ${playScaleCls} ${originCls}`}
                      >
                        {cardRows.map((row, rowIdx) => (
                          <div key={rowIdx} className={`flex ${rowIdx > 0 ? '-mt-7' : ''}`}>
                            {row.map((c, idx) => (
                              <div
                                key={c.id}
                                style={{
                                  marginLeft: idx === 0 ? 0 : -overlapPx,
                                  zIndex: rowIdx * 20 + idx + 1,
                                }}
                                className="shrink-0"
                              >
                                <PlayingCard card={c} size="md" />
                              </div>
                            ))}
                          </div>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>

          {/* Translucent Non-Blocking AI Coach Card Docked in Upper-Center */}
          <AnimatePresence>
            {coachPanelOpen && (
              <motion.div
                initial={{ opacity: 0, y: -12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                className="ddz-hud-glass absolute left-1/2 top-[48px] z-35 max-h-[108px] w-[440px] max-w-[calc(100%-260px)] -translate-x-1/2 overflow-y-auto rounded-2xl px-3.5 py-2 shadow-xl transition-colors"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-sm font-black text-amber-300">
                      <Brain className="h-4 w-4" /> AI 教练
                    </span>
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

                  <div className="flex items-center gap-1">
                    {coachAdvice && !coachAdvice.isPass && isHumanTurn && gameState.phase === 'PLAYING' && (
                      <button
                        type="button"
                        onClick={selectCoachCards}
                        className="game-btn-emerald min-h-[28px] rounded-lg px-2.5 text-xs font-black cursor-pointer"
                      >
                        选中推荐牌
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={requestLiveCoach}
                      className="inline-flex min-h-[28px] items-center gap-1 rounded-lg bg-amber-400/20 px-2 text-xs font-black text-amber-200 hover:bg-amber-400/30 cursor-pointer"
                      title="重新分析当前局面"
                    >
                      <RotateCcw className="h-3 w-3" /> 重析
                    </button>
                    <button
                      type="button"
                      onClick={toggleCoachPanel}
                      aria-label="收起教练"
                      className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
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

          {/* Hero Callout Text ("不叫" / "叫地主" / "不要") Centered Over Blue Table */}
          <AnimatePresence>
            {seatBubbles[0] && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.85 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85 }}
                className="pointer-events-none absolute left-1/2 bottom-[216px] -translate-x-1/2 z-30 whitespace-nowrap text-3xl font-black tracking-wide ddz-callout-text"
              >
                {seatBubbles[0]}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Hero Turn Action Controls Row Floating Above HandBar Inside Oval Table */}
          <div className="pointer-events-none absolute left-[162px] right-[104px] bottom-[164px] z-30 flex h-[40px] items-center justify-center [&>*]:pointer-events-auto">
            {gameState.phase === 'BIDDING' && isHumanTurn ? (
              <div className="flex items-center justify-center gap-2.5 whitespace-nowrap">
                <GoldenAlarmClock seconds={turnSecondsLeft} urgent={turnSecondsLeft <= 5} size="sm" />
                <button
                  type="button"
                  onClick={() => humanBid('PASS')}
                  className="game-btn-slate inline-flex h-[42px] items-center gap-2 rounded-2xl px-5 text-lg font-black cursor-pointer"
                >
                  <Ban className="h-5 w-5" />
                  {gameState.firstCallerSeat === null ? '不叫' : '不抢'}
                </button>
                <button
                  type="button"
                  onClick={() => humanBid(gameState.firstCallerSeat === null ? 'CALL' : 'GRAB')}
                  className="game-btn-gold inline-flex h-[42px] items-center gap-2 rounded-2xl px-6 text-lg font-black cursor-pointer"
                >
                  <Crown className="h-5 w-5" />
                  {gameState.firstCallerSeat === null ? '叫地主' : '抢地主 ×2'}
                </button>
                {!gameState.mingpaiSeats.includes(0) && (
                  <button
                    type="button"
                    onClick={humanMingpai}
                    className="game-btn-crimson inline-flex h-[42px] items-center gap-2 rounded-2xl px-5 text-lg font-black cursor-pointer"
                  >
                    <Eye className="h-5 w-5" /> 明牌 ×4
                  </button>
                )}
              </div>
            ) : gameState.phase === 'DOUBLING' && gameState.doubleChoices[0] === null ? (
              <div className="flex items-center justify-center gap-2.5 whitespace-nowrap">
                <GoldenAlarmClock seconds={turnSecondsLeft} urgent={turnSecondsLeft <= 5} size="sm" />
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
            ) : gameState.phase === 'PLAYING' && isHumanTurn ? (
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
                  <GoldenAlarmClock
                    seconds={turnSecondsLeft}
                    urgent={turnSecondsLeft <= 5}
                    size="sm"
                  />
                )}

                {matchMode !== 'puzzle' &&
                  gameState.landlordSeat === 0 &&
                  gameState.playCounts[0] === 0 &&
                  !gameState.mingpaiSeats.includes(0) && (
                    <button
                      type="button"
                      onClick={humanMingpai}
                      className="game-btn-crimson inline-flex h-[42px] items-center gap-1.5 rounded-2xl px-4 text-base font-black cursor-pointer"
                      title="地主出第一手前明牌，倍数 ×2"
                    >
                      <Eye className="h-5 w-5" /> 明牌 ×2
                    </button>
                  )}

                {gameState.lastPlay !== null && (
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
              gameState.phase !== 'FINISHED' && (
                <div className="ddz-hud-glass rounded-full px-5 py-1 text-sm font-black text-sky-50">
                  {waitTurnLabel}
                </div>
              )
            )}
          </div>

          {/* Bottom-Left Protagonist Half-Body Character */}
          <div className="pointer-events-none absolute left-1 bottom-[2px] z-25">
            <HeroTableFigure
              role={heroRole}
              isCurrentTurn={isHumanTurn && gameState.phase !== 'FINISHED'}
              isAlarm={gameState.phase === 'PLAYING' && gameState.hands[0].length <= 2}
              className="h-[220px] w-[156px]"
            />

            {gameState.phase === 'PLAYING' && gameState.hands[0].length <= 2 && (
              <span className="siren-pulse absolute right-1 top-8 z-30 rounded-full bg-rose-600 px-2 py-0.5 text-xs font-black text-white shadow-lg">
                {gameState.hands[0].length === 1 ? '报单' : '报双'}
              </span>
            )}
          </div>

          {/* Hero Playing Hand Framed Inside the Lower Oval Table */}
          <div className="absolute bottom-[22px] left-[162px] right-[104px] z-20 flex min-w-0 justify-center">
            <HandBar />
          </div>
        </div>

        {/* Bottom Sleek Translucent Info Footer Strip (32px) */}
        <footer className="relative z-30 flex h-[32px] shrink-0 items-center justify-between gap-3 border-t border-white/15 bg-slate-950/75 px-3 backdrop-blur-md">
          {/* Left: Hero Role Badge + Name + Coins */}
          <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
            <RoleBadge role={heroRole} size="sm" />
            <span className="text-sm font-black text-white">我</span>
            {personalDouble > 1 && (
              <span className="rounded bg-rose-500/80 px-1.5 py-0.5 font-mono tabular-nums text-xs font-black text-white">
                ×{personalDouble}
              </span>
            )}
            <ChipBalancePill
              chips={chips}
              lastDelta={lastChipDelta}
              compact
              className="!border-amber-300/35 !bg-black/35 !px-2 !py-0.5 !text-xs"
            />
          </div>

          {/* Center: Quiet Win-Rate / Hand Count Summary */}
          <div className="hidden sm:flex items-center gap-3 text-xs font-bold text-sky-100/85 whitespace-nowrap">
            <span>
              手牌 <strong className="font-mono tabular-nums text-amber-300">{gameState.hands[0].length}</strong> 张
            </span>
            {bottomRevealed && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  地主胜率 <strong className="text-amber-300">{Math.round(liveWinRate.landlordWinRate)}%</strong>
                </span>
              </>
            )}
          </div>

          {/* Right: Multiplier Badge + Sort Toggle */}
          <div className="flex shrink-0 items-center gap-2.5 whitespace-nowrap">
            <motion.div
              key={displayMultiplier}
              initial={{ scale: 1.15 }}
              animate={{ scale: 1 }}
              className="flex items-center gap-1.5"
            >
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-b from-amber-300 to-amber-500 text-[11px] font-black text-amber-950 shadow">
                倍
              </span>
              <span className="font-mono tabular-nums text-base font-black text-amber-200">
                ×{displayMultiplier}
              </span>
            </motion.div>

            <button
              type="button"
              onClick={toggleSortMode}
              title="切换手牌排序方式"
              className="flex h-[26px] items-center gap-1 rounded-lg border border-sky-200/35 bg-white/10 px-2.5 text-xs font-black text-sky-50 hover:bg-white/20 cursor-pointer whitespace-nowrap"
            >
              <ArrowUpDown className="h-3.5 w-3.5 text-amber-300" />
              <span>{sortMode === 'rank' ? '按点数' : '按牌型'}</span>
            </button>
          </div>
        </footer>

        {/* Modals rendered cleanly inside StagePortal */}
        <BlindQuizModal />

        {gameState.phase === 'FINISHED' && (
          <SettlementModal
            gameState={gameState}
            onPlayAgain={() => (matchMode === 'puzzle' ? resetActivePuzzle() : startMatch())}
            onReturnHub={returnToHub}
            onExitToLobby={onExitToLobby}
          />
        )}
      </div>
    </GameStageShell>
  );
};
