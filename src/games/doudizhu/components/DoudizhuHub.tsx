import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Award,
  Brain,
  Coins,
  Cpu,
  Flame,
  History,
  Megaphone,
  MicOff,
  Play,
  Puzzle,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AIDifficulty,
  getNeuralWarmupStatus,
  subscribeNeuralWarmupStatus,
  warmupDoudizhuNeuralAI,
} from '../engine';
import { FullscreenButton } from '../../../shared/components';
import { GameStageShell } from '../../../shared/stage';
import { getRankTier, usePlayerStore } from '../../../shared/store/playerStore';
import { useDoudizhuProfileStore } from '../store/doudizhuProfileStore';
import { useDoudizhuGameStore } from '../store/doudizhuGameStore';

const DIFFICULTY_OPTIONS: Array<{
  id: AIDifficulty;
  title: string;
  desc: string;
}> = [
  { id: 'casual', title: '休闲局', desc: 'DouZero 轻量神经网络 · 温和采样，适合热身练习' },
  { id: 'intermediate', title: '进阶局', desc: 'DouZero FP16 神经网络 · 攻守均衡，顶牌配合' },
  { id: 'master', title: '大师局', desc: 'DouZero FP16 巅峰模型 + 残局 Alpha-Beta 算杀' },
];

const ROOM_TIERS = [
  { baseScore: 50, name: '新手场', minChips: 0 },
  { baseScore: 100, name: '进阶场', minChips: 1000 },
  { baseScore: 200, name: '大师场', minChips: 3000 },
];

interface DoudizhuHubProps {
  onExitToLobby: () => void;
}

export const DoudizhuHub: React.FC<DoudizhuHubProps> = ({ onExitToLobby }) => {
  const chips = usePlayerStore((s) => s.chips);
  const rankPoints = usePlayerStore((s) => s.rankPoints);
  const doudizhuStats = usePlayerStore((s) => s.perGameStats.doudizhu);
  const sfxEnabled = usePlayerStore((s) => s.sfxEnabled);
  const voiceEnabled = usePlayerStore((s) => s.voiceEnabled);
  const toggleSfx = usePlayerStore((s) => s.toggleSfx);
  const toggleVoice = usePlayerStore((s) => s.toggleVoice);

  const springCount = useDoudizhuProfileStore((s) => s.springCount);
  const antiSpringCount = useDoudizhuProfileStore((s) => s.antiSpringCount);
  const difficulty = useDoudizhuProfileStore((s) => s.difficulty);
  const baseScore = useDoudizhuProfileStore((s) => s.baseScore);
  const recentMatches = useDoudizhuProfileStore((s) => s.recentMatches);
  const clearedPuzzles = useDoudizhuProfileStore((s) => s.clearedPuzzles);

  const setDifficulty = useDoudizhuProfileStore((s) => s.setDifficulty);
  const setBaseScore = useDoudizhuProfileStore((s) => s.setBaseScore);

  const startMatch = useDoudizhuGameStore((s) => s.startMatch);
  const openPuzzlesScreen = useDoudizhuGameStore((s) => s.openPuzzlesScreen);
  const openReplayScreen = useDoudizhuGameStore((s) => s.openReplayScreen);

  const [neuralStatus, setNeuralStatus] = useState(() => getNeuralWarmupStatus());

  useEffect(() => {
    const unsubscribe = subscribeNeuralWarmupStatus(setNeuralStatus);
    void warmupDoudizhuNeuralAI().then(setNeuralStatus);
    return unsubscribe;
  }, []);

  const tier = getRankTier(rankPoints);
  const totalMatches = doudizhuStats?.matches ?? 0;
  const wins = doudizhuStats?.wins ?? 0;
  const winRate = totalMatches > 0 ? Math.round((wins / totalMatches) * 100) : 0;
  const springRate =
    totalMatches > 0 ? Math.round(((springCount + antiSpringCount) / totalMatches) * 100) : 0;

  return (
    <GameStageShell theme="holdem">
      <div className="flex h-full w-full flex-col justify-between overflow-y-auto px-4 py-2.5">
        <header className="hud-glass flex shrink-0 items-center justify-between gap-3 rounded-2xl px-3.5 py-2">
          <div className="flex min-w-0 items-center gap-3 whitespace-nowrap">
            <button
              type="button"
              onClick={onExitToLobby}
              className="flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/15 px-3.5 text-base font-black text-amber-200 transition hover:bg-amber-500/25 cursor-pointer"
            >
              <ArrowLeft className="h-4.5 w-4.5" /> 返回大厅
            </button>
            <h1 className="truncate text-2xl font-black tracking-wide text-amber-50">
              欢乐斗地主 · 训练专区
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
            <button
              type="button"
              onClick={toggleSfx}
              className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-base font-black text-amber-100 hover:bg-white/10 cursor-pointer"
            >
              {sfxEnabled ? (
                <Volume2 className="h-4.5 w-4.5 text-emerald-300" />
              ) : (
                <VolumeX className="h-4.5 w-4.5 text-slate-400" />
              )}
              音效
            </button>
            <button
              type="button"
              onClick={toggleVoice}
              className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-base font-black text-amber-100 hover:bg-white/10 cursor-pointer"
            >
              {voiceEnabled ? (
                <Megaphone className="h-4.5 w-4.5 text-emerald-300" />
              ) : (
                <MicOff className="h-4.5 w-4.5 text-slate-400" />
              )}
              语音
            </button>
            <FullscreenButton showLabel />
          </div>
        </header>

        <section className="my-2 grid grid-cols-3 gap-3">
          <div className="rounded-2xl border border-amber-400/25 bg-emerald-950/75 p-3.5 shadow-xl backdrop-blur">
            <div className="flex items-center justify-between">
              <span className="text-sm font-black text-emerald-200/85">俱乐部段位</span>
              <Award className="h-5 w-5" style={{ color: tier.badgeColor }} />
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-black" style={{ color: tier.badgeColor }}>
                {tier.name}
              </span>
              <span className="font-mono tabular-nums text-base font-bold text-amber-100/90">
                {rankPoints} 分
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/40">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-500 to-amber-300"
                style={{ width: `${tier.progress}%` }}
              />
            </div>
          </div>

          <div className="rounded-2xl border border-amber-400/25 bg-emerald-950/75 p-3.5 shadow-xl backdrop-blur">
            <div className="flex items-center justify-between">
              <span className="text-sm font-black text-emerald-200/85">通用金币 / 欢乐豆</span>
              <Coins className="h-5 w-5 text-amber-300" />
            </div>
            <div className="mt-1 font-mono tabular-nums text-3xl font-black text-amber-300">
              {chips.toLocaleString()}
            </div>
            <div className="mt-1 text-sm font-bold text-emerald-200/80">
              低于 1,000 自动补助 (+3,000)
            </div>
          </div>

          <div className="rounded-2xl border border-amber-400/25 bg-emerald-950/75 p-3.5 shadow-xl backdrop-blur">
            <div className="flex items-center justify-between">
              <span className="text-sm font-black text-emerald-200/85">斗地主实战战绩</span>
              <Flame className="h-5 w-5 text-rose-400" />
            </div>
            <div className="mt-1.5 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-black/30 py-1.5">
                <div className="font-mono tabular-nums text-xl font-black text-amber-100">
                  {totalMatches}
                </div>
                <div className="text-sm font-bold text-emerald-200/80">总局数</div>
              </div>
              <div className="rounded-xl bg-black/30 py-1.5">
                <div className="font-mono tabular-nums text-xl font-black text-emerald-300">
                  {winRate}%
                </div>
                <div className="text-sm font-bold text-emerald-200/80">胜率</div>
              </div>
              <div className="rounded-xl bg-black/30 py-1.5">
                <div className="font-mono tabular-nums text-xl font-black text-amber-300">
                  {springRate}%
                </div>
                <div className="text-sm font-bold text-emerald-200/80">春天率</div>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-amber-300/35 bg-black/35 p-3.5 shadow-2xl backdrop-blur-md">
          <div className="grid grid-cols-[1.1fr_1fr] gap-4 items-stretch">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-lg font-black text-amber-200">
                  <Brain className="h-5 w-5 text-amber-300" /> 选择 AI 对手强度
                </h2>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                    neuralStatus.ready
                      ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                      : 'border-amber-400/35 bg-amber-500/15 text-amber-200'
                  }`}
                >
                  <Cpu className="h-3.5 w-3.5" />
                  {neuralStatus.ready ? 'DouZero FP16 神经网络已就绪' : '加载神经模型中...'}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {DIFFICULTY_OPTIONS.map((opt) => {
                  const active = difficulty === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDifficulty(opt.id)}
                      className={`flex min-h-[116px] flex-col justify-between rounded-2xl border p-3 text-left transition cursor-pointer ${
                        active
                          ? 'border-amber-300 bg-amber-400/20 shadow-lg'
                          : 'border-white/10 bg-white/5 hover:bg-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-base font-black text-amber-100">{opt.title}</span>
                        {active && (
                          <span className="text-sm font-black text-amber-300">已选</span>
                        )}
                      </div>
                      <p className="mt-1.5 text-sm leading-snug text-emerald-200/85">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col justify-between gap-2.5">
              <div>
                <h2 className="text-lg font-black text-amber-200">选择场次底分</h2>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {ROOM_TIERS.map((room) => {
                    const active = baseScore === room.baseScore;
                    return (
                      <button
                        key={room.baseScore}
                        type="button"
                        onClick={() => setBaseScore(room.baseScore)}
                        className={`rounded-2xl border p-2.5 text-center transition cursor-pointer ${
                          active
                            ? 'border-amber-300 bg-amber-400/20 shadow-lg'
                            : 'border-white/10 bg-white/5 hover:bg-white/10'
                        }`}
                      >
                        <div className="text-sm font-black text-emerald-200/90">{room.name}</div>
                        <div className="mt-0.5 font-mono tabular-nums text-2xl font-black text-amber-300">
                          {room.baseScore}
                        </div>
                        <div className="text-sm font-bold text-emerald-200/75">底分</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <motion.button
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.99 }}
                type="button"
                onClick={() => startMatch()}
                className="game-btn-gold flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl py-3 text-xl font-black cursor-pointer"
              >
                <Play className="h-5.5 w-5.5 fill-current" /> 开始对局 · 实战训练
              </motion.button>
            </div>
          </div>
        </section>

        <section className="mt-2 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={openPuzzlesScreen}
            className="group rounded-2xl border border-emerald-400/35 bg-emerald-950/70 p-3.5 text-left transition hover:border-amber-300/60 hover:bg-emerald-900/70 cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-lg font-black text-amber-200 group-hover:text-amber-300">
                <Puzzle className="h-5.5 w-5.5 text-emerald-300" /> 残局大师闯关
              </div>
              <span className="shrink-0 font-mono tabular-nums text-base font-black text-emerald-300">
                已通关 {clearedPuzzles.length} / 10
              </span>
            </div>
            <p className="mt-1 text-sm leading-relaxed text-emerald-200/85">
              10 道经典斗地主残局（双王拆打、诱敌出炸、让牌控场）。
            </p>
          </button>

          <button
            type="button"
            onClick={() => openReplayScreen()}
            className="group rounded-2xl border border-amber-400/35 bg-emerald-950/70 p-3.5 text-left transition hover:border-amber-300/60 hover:bg-emerald-900/70 cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-lg font-black text-amber-200 group-hover:text-amber-300">
                <History className="h-5.5 w-5.5 text-amber-300" /> 上帝视角牌谱复盘
              </div>
              <span className="shrink-0 font-mono tabular-nums text-base font-black text-amber-300">
                已保存 {recentMatches.length} / 10 局
              </span>
            </div>
            <p className="mt-1 text-sm leading-relaxed text-emerald-200/85">
              三家明牌复盘最近 10 局实战牌谱，支持从失误处重新开打。
            </p>
          </button>
        </section>
      </div>
    </GameStageShell>
  );
};
