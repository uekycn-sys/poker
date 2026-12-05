import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Award,
  ChevronRight,
  Coins,
  Crown,
  Flame,
  History,
  Megaphone,
  MicOff,
  Play,
  Puzzle,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  AvatarStyleId,
  ChipBalancePill,
  ChipStack,
  FullscreenButton,
  GameStageShell,
  PlayerAvatar,
  PlayingCard,
  StagePortal,
  getRankTier,
  soundEngine,
  usePlayerStore,
} from '../shared';
import { GAME_REGISTRY, GameLaunchOptions, GameModuleMeta } from '../games';
import { APP_VERSION } from '../shared/version';
import { useDoudizhuProfileStore } from '../games/doudizhu/store/doudizhuProfileStore';
import { useHoldemProfileStore } from '../games/texas-holdem/store/holdemProfileStore';

interface LobbyProps {
  onLaunchGame: (gameId: string, options?: GameLaunchOptions) => void;
}

const AVATAR_CYCLE: AvatarStyleId[] = ['crown', 'spade', 'diamond', 'phoenix'];

function renderAchievementIcon(icon: (typeof ACHIEVEMENTS)[number]['icon'], unlocked: boolean) {
  const cls = `h-5 w-5 ${unlocked ? 'text-amber-300' : 'text-slate-500'}`;
  switch (icon) {
    case 'trophy':
      return <Trophy className={cls} />;
    case 'flame':
      return <Flame className={cls} />;
    case 'coins':
      return <Coins className={cls} />;
    case 'crown':
      return <Crown className={cls} />;
    case 'sparkles':
      return <Sparkles className={cls} />;
    case 'puzzle':
      return <Puzzle className={cls} />;
  }
}

function DoudizhuCardDiorama() {
  return (
    <div className="relative flex flex-1 min-h-[172px] w-full items-center justify-center overflow-hidden rounded-2xl border border-amber-300/25 bg-[radial-gradient(ellipse_at_50%_40%,rgba(16,122,78,0.68),rgba(4,24,16,0.94))] px-4 shadow-inner">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_15%,rgba(251,191,36,0.22),transparent_65%)]" />

      <div className="relative flex items-center justify-center -space-x-3 pt-1">
        <div className="-rotate-12 translate-y-2 opacity-90 drop-shadow-xl">
          <PlayingCard card={{ id: 'demo-sj', suit: 'joker', rank: 16 }} size="md" />
        </div>
        <div className="-rotate-3 -translate-y-0.5 z-10 drop-shadow-2xl">
          <PlayingCard card={{ id: 'demo-bj', suit: 'joker', rank: 17 }} size="md" />
        </div>
        <div className="rotate-6 translate-y-0.5 z-20 drop-shadow-2xl">
          <PlayingCard card={{ id: 'demo-2s', suit: 'spades', rank: 15 }} size="md" />
        </div>
        <div className="rotate-14 translate-y-2.5 opacity-95 z-10 drop-shadow-xl">
          <PlayingCard card={{ id: 'demo-ah', suit: 'hearts', rank: 14 }} size="md" />
        </div>
      </div>

      <div className="absolute right-3.5 bottom-2.5 flex items-center gap-1.5 text-sm font-black tracking-wide text-amber-200">
        <Crown className="h-4 w-4 shrink-0 text-amber-300" />
        <span>叫抢翻倍 · 春天算杀</span>
      </div>
    </div>
  );
}

function HoldemCardDiorama() {
  return (
    <div className="relative flex flex-1 min-h-[172px] w-full items-center justify-center overflow-hidden rounded-2xl border border-rose-300/25 bg-[radial-gradient(ellipse_at_50%_40%,rgba(127,29,29,0.55),rgba(8,24,18,0.95))] px-4 shadow-inner">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(244,63,94,0.2),transparent_65%)]" />

      <div className="relative flex items-center gap-6">
        <div className="flex items-center -space-x-3 pt-1">
          <div className="-rotate-10 translate-y-1 drop-shadow-2xl">
            <PlayingCard card={{ id: 'demo-as', suit: 'spades', rank: 14 }} size="md" />
          </div>
          <div className="rotate-8 -translate-y-0.5 z-10 drop-shadow-2xl">
            <PlayingCard card={{ id: 'demo-ah2', suit: 'hearts', rank: 14 }} size="md" />
          </div>
        </div>

        <div className="flex flex-col items-center gap-2">
          <div className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-amber-100 bg-gradient-to-br from-amber-300 to-amber-500 text-base font-black text-emerald-950 shadow-lg">
            D
          </div>
          <ChipStack amount={10000} />
        </div>
      </div>

      <div className="absolute right-3.5 bottom-2.5 flex items-center gap-1.5 text-sm font-black tracking-wide text-rose-100">
        <Sparkles className="h-4 w-4 shrink-0 text-rose-300" />
        <span>6人无限注 · GTO 教练</span>
      </div>
    </div>
  );
}

export const Lobby: React.FC<LobbyProps> = ({ onLaunchGame }) => {
  const nickname = usePlayerStore((s) => s.nickname);
  const avatarId = usePlayerStore((s) => s.avatarId);
  const chips = usePlayerStore((s) => s.chips);
  const lastChipDelta = usePlayerStore((s) => s.lastChipDelta);
  const rankPoints = usePlayerStore((s) => s.rankPoints);
  const totalMatches = usePlayerStore((s) => s.totalMatches);
  const totalWins = usePlayerStore((s) => s.totalWins);
  const bestStreak = usePlayerStore((s) => s.bestStreak);
  const perGameStats = usePlayerStore((s) => s.perGameStats);
  const unlockedAchievements = usePlayerStore((s) => s.unlockedAchievements);
  const sfxEnabled = usePlayerStore((s) => s.sfxEnabled);
  const voiceEnabled = usePlayerStore((s) => s.voiceEnabled);

  const setAvatarId = usePlayerStore((s) => s.setAvatarId);
  const checkBankruptcyAid = usePlayerStore((s) => s.checkBankruptcyAid);
  const toggleSfx = usePlayerStore((s) => s.toggleSfx);
  const toggleVoice = usePlayerStore((s) => s.toggleVoice);

  const clearedPuzzles = useDoudizhuProfileStore((s) => s.clearedPuzzles);
  const recentMatches = useDoudizhuProfileStore((s) => s.recentMatches);
  const holdemTrainingPoints = useHoldemProfileStore((s) => s.trainingPoints);
  const holdemRecentHands = useHoldemProfileStore((s) => s.recentHands);

  const [showAchievementsModal, setShowAchievementsModal] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeTabId, setActiveTabId] = useState<string>(GAME_REGISTRY[0]?.id ?? 'doudizhu');

  const [selectedStakes, setSelectedStakes] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    for (const game of GAME_REGISTRY) {
      if (game.stakes.length > 0) {
        const mid = game.stakes[Math.min(1, game.stakes.length - 1)];
        initial[game.id] = mid.baseBet;
      }
    }
    return initial;
  });

  const tier = getRankTier(rankPoints);
  const overallWinRate = totalMatches > 0 ? Math.round((totalWins / totalMatches) * 100) : 0;

  const activeGame: GameModuleMeta =
    GAME_REGISTRY.find((g) => g.id === activeTabId) ?? GAME_REGISTRY[0];
  const isDoudizhu = activeGame.id === 'doudizhu';
  const activeStake = selectedStakes[activeGame.id] ?? activeGame.stakes[0]?.baseBet ?? 100;
  const stats = perGameStats[activeGame.id];
  const gameWinRate =
    stats && stats.matches > 0 ? Math.round((stats.wins / stats.matches) * 100) : null;

  const cardFrameClass = isDoudizhu
    ? 'border-amber-400/50 bg-gradient-to-b from-[#0f4531]/95 via-[#07261b]/95 to-[#03130d]/98'
    : 'border-rose-400/45 bg-gradient-to-b from-[#2f1019]/95 via-[#0c231c]/95 to-[#04120d]/98';

  const cycleAvatar = () => {
    soundEngine.playSelect();
    const idx = AVATAR_CYCLE.indexOf(avatarId);
    const next = AVATAR_CYCLE[(idx + 1) % AVATAR_CYCLE.length];
    setAvatarId(next);
  };

  return (
    <GameStageShell theme="holdem">
      <div className="relative flex h-full w-full flex-col justify-between overflow-hidden px-4 py-2.5">
        {/* Top Game Hall HUD Bar */}
        <header className="relative z-30 flex h-[54px] w-full shrink-0 items-center justify-between gap-2">
          {/* Zone 1: Player Profile + Brand */}
          <div className="flex shrink-0 items-center gap-2.5 whitespace-nowrap">
            <div className="hud-glass flex items-center gap-2 rounded-2xl px-2.5 py-1">
              <button
                type="button"
                onClick={cycleAvatar}
                title="点击切换 VIP 徽章"
                className="group relative shrink-0 cursor-pointer rounded-full transition hover:scale-105"
              >
                <PlayerAvatar avatarId={avatarId} size="sm" />
              </button>

              <div className="flex items-center gap-1.5">
                <span className="text-base font-black text-amber-50">{nickname}</span>
                <span
                  className="inline-flex items-center gap-1 text-sm font-black"
                  style={{ color: tier.badgeColor }}
                >
                  <Award className="h-4 w-4" /> {tier.name}
                </span>
              </div>
            </div>

            <span className="gold-foil-text text-xl font-black tracking-[0.08em] whitespace-nowrap shrink-0">
              欢乐扑克
            </span>
          </div>

          {/* Zone 2: Game Mode Tabs */}
          <nav
            aria-label="游戏玩法切换"
            className="hud-glass inline-flex shrink-0 items-center gap-1 rounded-2xl p-1 whitespace-nowrap"
          >
            {GAME_REGISTRY.map((game) => {
              const active = game.id === activeGame.id;
              const tabIsDoudizhu = game.id === 'doudizhu';
              const label = tabIsDoudizhu ? '欢乐斗地主' : '德州扑克 GTO';

              return (
                <button
                  key={game.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    if (game.id !== activeGame.id) {
                      soundEngine.playSelect();
                      setActiveTabId(game.id);
                    }
                  }}
                  className={`relative flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 text-base font-black transition cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? tabIsDoudizhu
                        ? 'text-emerald-950'
                        : 'text-rose-50'
                      : 'text-emerald-100/85 hover:text-amber-100'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="lobby-active-tab"
                      transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                      className={`absolute inset-0 rounded-xl shadow-lg ${
                        tabIsDoudizhu
                          ? 'bg-gradient-to-b from-amber-200 via-amber-400 to-amber-500'
                          : 'bg-gradient-to-b from-rose-500 via-rose-600 to-rose-800 border border-rose-300/50'
                      }`}
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    {tabIsDoudizhu ? (
                      <Crown className="h-4.5 w-4.5" />
                    ) : (
                      <Sparkles className="h-4.5 w-4.5" />
                    )}
                    <span>{label}</span>
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Chips & Utility Controls */}
          <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
            <ChipBalancePill chips={chips} lastDelta={lastChipDelta} compact />

            {chips < 1000 && (
              <button
                type="button"
                onClick={() => checkBankruptcyAid()}
                className="game-btn-gold min-h-[40px] whitespace-nowrap rounded-xl px-3 text-sm font-black cursor-pointer"
              >
                补助 +3,000
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowAchievementsModal(true)}
              className="hud-glass inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-base font-black text-amber-200 transition hover:bg-amber-400/15 cursor-pointer"
              title="俱乐部荣誉勋章"
            >
              <Trophy className="h-4.5 w-4.5 text-amber-300" />
              <span>勋章</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen((prev) => !prev)}
              aria-expanded={settingsOpen}
              className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-base font-black transition cursor-pointer ${
                settingsOpen ? 'game-btn-gold' : 'hud-glass text-amber-100 hover:bg-white/10'
              }`}
            >
              <SlidersHorizontal className="h-4.5 w-4.5 text-amber-300" />
              <span>设置</span>
            </button>
          </div>
        </header>

        {/* Collapsible Sound / Voice / Fullscreen Settings Drawer */}
        <AnimatePresence>
          {settingsOpen && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="hud-glass absolute right-4 top-[58px] z-40 w-[260px] space-y-2.5 rounded-2xl p-4 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="text-base font-black text-amber-200">声音与屏幕设置</span>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  aria-label="关闭设置"
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-amber-100 hover:bg-white/20 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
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

        {/* Center Full-Width Showcase Card */}
        <main className="relative z-10 flex min-h-0 w-full flex-1 items-stretch py-2">
          <AnimatePresence mode="wait">
            <motion.article
              key={activeGame.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className={`card-sheen relative grid h-full w-full grid-cols-[1fr_1.08fr] gap-6 items-stretch overflow-hidden rounded-3xl border-2 ${cardFrameClass} p-5 shadow-[0_24px_60px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,240,180,0.2)]`}
            >
              {/* Left Showcase Column */}
              <div className="flex min-w-0 flex-col justify-between gap-2.5">
                <div>
                  <div className="flex items-center justify-between gap-2 text-sm font-black text-emerald-200/85 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-black tracking-wider ${
                          isDoudizhu ? 'text-amber-300' : 'text-rose-300'
                        }`}
                      >
                        {activeGame.englishName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-4 w-4" /> {activeGame.playerCount}
                      </span>
                    </div>

                    {gameWinRate !== null && (
                      <span className="font-mono tabular-nums font-black text-emerald-300">
                        {stats.matches}局 · 胜率 {gameWinRate}%
                      </span>
                    )}
                  </div>

                  <div className="mt-0.5 flex flex-col gap-0.5">
                    <h1 className="gold-foil-text whitespace-nowrap text-4xl font-black tracking-wide">
                      {isDoudizhu ? '欢乐斗地主' : '德州扑克 GTO'}
                    </h1>
                    <p className="text-sm font-black text-amber-200/90">
                      {activeGame.subtitle}
                    </p>
                  </div>
                </div>

                {isDoudizhu ? <DoudizhuCardDiorama /> : <HoldemCardDiorama />}

                <div className="flex items-center gap-2 text-sm font-black text-emerald-100/90 whitespace-nowrap overflow-hidden">
                  {activeGame.tags.map((tag, idx) => (
                    <React.Fragment key={tag}>
                      {idx > 0 && <span className="text-amber-300/60" aria-hidden="true">·</span>}
                      <span>{tag}</span>
                    </React.Fragment>
                  ))}
                </div>
              </div>

              {/* Right Action & Stakes Column */}
              <div className="flex min-w-0 flex-col justify-between gap-3 border-l border-white/10 pl-6">
                <div>
                  <div className="mb-2 flex items-center justify-between text-base font-black text-amber-200">
                    <span>{isDoudizhu ? '选择场次底分' : '选择 6 人桌盲注'}</span>
                    <span className="text-sm font-bold text-emerald-200/80">
                      {activeGame.deckInfo}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    {activeGame.stakes.map((stake) => {
                      const selected = activeStake === stake.baseBet;
                      return (
                        <button
                          key={stake.id}
                          type="button"
                          onClick={() => {
                            soundEngine.playSelect();
                            setSelectedStakes((prev) => ({
                              ...prev,
                              [activeGame.id]: stake.baseBet,
                            }));
                          }}
                          className={`rounded-2xl border px-2.5 py-3 text-center transition cursor-pointer ${
                            selected
                              ? 'border-amber-300 bg-amber-400/22 shadow-[0_0_20px_rgba(251,191,36,0.26)]'
                              : 'border-white/10 bg-black/35 hover:bg-white/10'
                          }`}
                        >
                          <div className="text-base font-black text-emerald-100">
                            {stake.name}
                          </div>
                          <div className="mt-1 font-mono tabular-nums text-3xl font-black text-amber-300">
                            {isDoudizhu ? stake.baseBet : `${stake.baseBet / 2}/${stake.baseBet}`}
                          </div>
                          <div className="mt-1 text-sm font-bold text-emerald-200/80">
                            {stake.tag ?? `底注 ${stake.baseBet}`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Primary CTA + Quick Mode Strip */}
                <div className="space-y-2.5 border-t border-white/10 pt-3">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        onLaunchGame(activeGame.id, {
                          initialView: 'table',
                          initialStake: activeStake,
                        })
                      }
                      className={`${
                        isDoudizhu ? 'game-btn-gold' : 'game-btn-crimson'
                      } flex min-h-[54px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-2xl px-5 py-3.5 text-xl font-black cursor-pointer`}
                    >
                      <Play className="h-5.5 w-5.5 fill-current" />
                      {isDoudizhu
                        ? `立即开局 · 底分 ${activeStake}`
                        : `立即入座 · 盲注 ${activeStake / 2}/${activeStake}`}
                    </button>

                    <button
                      type="button"
                      onClick={() => onLaunchGame(activeGame.id, { initialView: 'hub' })}
                      className="flex min-h-[54px] shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-2xl border border-amber-300/45 bg-black/45 px-4 py-3.5 text-lg font-black text-amber-200 transition hover:bg-amber-400/15 cursor-pointer"
                    >
                      专区 <ChevronRight className="h-5 w-5" />
                    </button>
                  </div>

                  {isDoudizhu ? (
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => onLaunchGame(activeGame.id, { initialView: 'puzzles' })}
                        className="flex min-h-[46px] items-center justify-between rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3.5 py-2.5 text-base font-black text-emerald-200 transition hover:bg-emerald-500/20 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Puzzle className="h-4.5 w-4.5 text-emerald-300" /> 残局闯关
                        </span>
                        <span className="font-mono tabular-nums text-emerald-300">
                          {clearedPuzzles.length}/10
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onLaunchGame(activeGame.id, { initialView: 'replay' })}
                        className="flex min-h-[46px] items-center justify-between rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2.5 text-base font-black text-amber-200 transition hover:bg-amber-500/20 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <History className="h-4.5 w-4.5 text-amber-300" /> 上帝复盘
                        </span>
                        <span className="font-mono tabular-nums text-amber-300">
                          {recentMatches.length}/10
                        </span>
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          onLaunchGame(activeGame.id, {
                            initialView: 'quiz',
                            initialStake: activeStake,
                          })
                        }
                        className="flex min-h-[46px] items-center justify-between rounded-xl border border-sky-400/35 bg-sky-500/10 px-3.5 py-2.5 text-base font-black text-sky-200 transition hover:bg-sky-500/20 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Sparkles className="h-4.5 w-4.5 text-sky-300" /> Outs 盲测
                        </span>
                        <span className="font-mono tabular-nums text-sky-300">
                          {holdemTrainingPoints}分
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onLaunchGame(activeGame.id, { initialView: 'replay' })}
                        className="flex min-h-[46px] items-center justify-between rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2.5 text-base font-black text-amber-200 transition hover:bg-amber-500/20 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <History className="h-4.5 w-4.5 text-amber-300" /> EV 复盘
                        </span>
                        <span className="font-mono tabular-nums text-amber-300">
                          {holdemRecentHands.length}/12
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </motion.article>
          </AnimatePresence>
        </main>

        {/* Compact Single-Row Footer */}
        <footer className="relative z-20 flex h-[34px] w-full shrink-0 items-center justify-between gap-4 text-base">
          <div className="flex items-center gap-5 font-bold text-emerald-200/85 whitespace-nowrap">
            <span>
              总对局 <strong className="font-mono tabular-nums text-amber-100">{totalMatches}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              总胜率 <strong className="font-mono tabular-nums text-emerald-300">{overallWinRate}%</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              最高连胜 <strong className="font-mono tabular-nums text-amber-300">{bestStreak}</strong>
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowAchievementsModal(true)}
            className="hud-glass inline-flex items-center gap-1.5 rounded-full px-4 py-1 text-sm font-black text-amber-200 hover:border-amber-300/70 cursor-pointer whitespace-nowrap"
          >
            <Trophy className="h-4 w-4 text-amber-300" /> 荣誉勋章墙 ({unlockedAchievements.length}/
            {ACHIEVEMENTS.length})
          </button>
        </footer>

        {/* Achievements Modal Inside StagePortal */}
        {showAchievementsModal && (
          <StagePortal>
            <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
              <motion.div
                initial={{ opacity: 0, scale: 0.94, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                className="hud-glass max-h-[92%] w-full max-w-3xl overflow-y-auto rounded-3xl p-5 shadow-2xl"
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-5.5 w-5.5 text-amber-300" />
                    <h2 className="text-xl font-black text-amber-100">
                      俱乐部荣誉勋章 ({unlockedAchievements.length}/{ACHIEVEMENTS.length})
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAchievementsModal(false)}
                    aria-label="关闭勋章墙"
                    className="rounded-xl border border-white/15 bg-white/5 p-2 text-slate-300 hover:bg-white/15 cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3">
                  {ACHIEVEMENTS.map((ach) => {
                    const unlocked = unlockedAchievements.includes(ach.id);
                    return (
                      <div
                        key={ach.id}
                        className={`flex items-center gap-3 rounded-2xl border p-3.5 transition ${
                          unlocked
                            ? 'border-amber-400/45 bg-amber-400/10'
                            : 'border-white/10 bg-white/[0.03] opacity-65'
                        }`}
                      >
                        <div
                          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                            unlocked
                              ? 'border-amber-300/60 bg-amber-400/20'
                              : 'border-white/10 bg-black/30'
                          }`}
                        >
                          {renderAchievementIcon(ach.icon, unlocked)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-base font-black ${
                                unlocked ? 'text-amber-100' : 'text-slate-300'
                              }`}
                            >
                              {ach.title}
                            </span>
                            {unlocked && (
                              <span className="text-sm font-black text-emerald-300">· 已达成</span>
                            )}
                          </div>
                          <p className="text-sm text-emerald-200/80">{ach.description}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            </div>
          </StagePortal>
        )}

        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1.5 right-3 z-20 select-none font-mono text-[10px] font-bold text-white/40"
        >
          {APP_VERSION}
        </div>
      </div>
    </GameStageShell>
  );
};
