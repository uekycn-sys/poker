import React from 'react';
import {
  ArrowLeft,
  BrainCircuit,
  Grid3X3,
  History,
  Play,
  Sparkles,
  Target,
  Users,
} from 'lucide-react';
import {
  ChipBalancePill,
  FullscreenButton,
  GameStageShell,
  PlayerAvatar,
  usePlayerStore,
} from '../../../shared';
import { AI_PERSONAS } from '../ai/personas';
import { useHoldemProfileStore } from '../store/holdemProfileStore';
import { useHoldemGameStore } from '../store/holdemGameStore';

interface HoldemHubProps {
  onExitToLobby: () => void;
}

const STAKES = [
  { id: 'micro', name: '微额训练桌', sb: 10, bb: 20, buyIn: '2,000', tag: '适合新手熟悉范围' },
  { id: 'mid', name: '中额标准桌', sb: 50, bb: 100, buyIn: '10,000', tag: '100BB 经典深度' },
  { id: 'high', name: '豪客博弈桌', sb: 200, bb: 400, buyIn: '40,000', tag: '高压资金冲击' },
];

export const HoldemHub: React.FC<HoldemHubProps> = ({ onExitToLobby }) => {
  const chips = usePlayerStore((s) => s.chips);
  const lastChipDelta = usePlayerStore((s) => s.lastChipDelta);

  const selectedStake = useHoldemProfileStore((s) => s.selectedStake);
  const outsQuizEnabled = useHoldemProfileStore((s) => s.outsQuizEnabled);
  const trainingPoints = useHoldemProfileStore((s) => s.trainingPoints);
  const outsQuizCorrect = useHoldemProfileStore((s) => s.outsQuizCorrect);
  const outsQuizAttempts = useHoldemProfileStore((s) => s.outsQuizAttempts);
  const recentHands = useHoldemProfileStore((s) => s.recentHands);

  const setSelectedStake = useHoldemProfileStore((s) => s.setSelectedStake);
  const toggleOutsQuiz = useHoldemProfileStore((s) => s.toggleOutsQuiz);

  const startTable = useHoldemGameStore((s) => s.startTable);
  const openReplayScreen = useHoldemGameStore((s) => s.openReplayScreen);

  return (
    <GameStageShell theme="holdem">
      <div className="flex h-full w-full flex-col justify-between overflow-y-auto px-4 py-2.5">
        {/* Top Bar */}
        <header className="hud-glass flex shrink-0 items-center justify-between gap-3 rounded-2xl px-3.5 py-2">
          <div className="flex min-w-0 items-center gap-3 whitespace-nowrap">
            <button
              type="button"
              onClick={onExitToLobby}
              className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 text-base font-black text-amber-100 hover:bg-white/15 cursor-pointer"
            >
              <ArrowLeft className="h-4.5 w-4.5" /> 返回大厅
            </button>
            <h1 className="gold-shimmer-text truncate text-2xl font-black">
              德州扑克 · GTO 训练营
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
            <ChipBalancePill chips={chips} lastDelta={lastChipDelta} label="资产" compact />
            <FullscreenButton showLabel />
          </div>
        </header>

        {/* Stakes & Mode Launch Card */}
        <section className="my-2 grid grid-cols-[1.35fr_1fr] gap-3.5">
          <div className="gold-card-border flex flex-col justify-between rounded-2xl border bg-gradient-to-br from-emerald-950/90 to-[#04160f] p-3.5">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-black text-amber-100">
                <Target className="h-5 w-5 text-amber-300" /> 选择 6 人桌盲注级别
              </h2>
              <p className="mt-1 text-sm text-emerald-200/85">
                完整覆盖边池拆分、13×13 翻前范围矩阵、胜率教练与 EV 复盘。
              </p>

              <div className="mt-2.5 grid grid-cols-3 gap-2.5">
                {STAKES.map((s) => {
                  const active = selectedStake === s.bb;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelectedStake(s.bb)}
                      className={`rounded-2xl border p-2.5 text-left transition cursor-pointer ${
                        active
                          ? 'border-amber-300 bg-amber-400/20 shadow-lg'
                          : 'border-white/10 bg-black/35 hover:bg-white/10'
                      }`}
                    >
                      <div className="text-base font-black text-amber-100">{s.name}</div>
                      <div className="mt-0.5 font-mono tabular-nums-strict text-2xl font-black text-amber-300">
                        {s.sb} / {s.bb}
                      </div>
                      <div className="mt-0.5 text-sm font-bold tabular-nums-strict text-emerald-200/85">
                        带入 {s.buyIn}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-2.5 flex gap-2.5">
              <button
                type="button"
                onClick={() => startTable(selectedStake)}
                className="game-btn-crimson flex min-h-[50px] flex-1 items-center justify-center gap-2 rounded-2xl px-5 py-2.5 text-lg font-black tabular-nums-strict cursor-pointer whitespace-nowrap"
              >
                <Play className="h-5 w-5 fill-current" /> 立即开打 ({selectedStake / 2}/
                {selectedStake})
              </button>
              <button
                type="button"
                onClick={() => openReplayScreen()}
                className="inline-flex min-h-[50px] items-center gap-1.5 rounded-2xl border border-amber-300/40 bg-amber-400/10 px-4 py-2.5 text-base font-black tabular-nums-strict text-amber-200 hover:bg-amber-400/20 cursor-pointer whitespace-nowrap"
              >
                <History className="h-4.5 w-4.5" /> 复盘 ({recentHands.length})
              </button>
            </div>
          </div>

          {/* Outs Blind Quiz & Coach Stats Card */}
          <div className="gold-card-border flex flex-col justify-between rounded-2xl border bg-black/45 p-3.5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-lg font-black text-sky-200">
                  <Sparkles className="h-5 w-5 text-sky-300" /> Outs 盲测训练
                </h2>
                <button
                  type="button"
                  onClick={toggleOutsQuiz}
                  className={`min-h-[34px] shrink-0 rounded-full px-3.5 text-sm font-black transition cursor-pointer ${
                    outsQuizEnabled
                      ? 'bg-sky-400 text-slate-950'
                      : 'border border-white/15 bg-white/5 text-slate-300'
                  }`}
                >
                  {outsQuizEnabled ? '已开启' : '未开启'}
                </button>
              </div>
              <p className="mt-1 text-sm leading-snug text-emerald-100/85">
                翻牌/转牌听牌时弹出 8 秒倒计时，训练瞬间心算补牌数。
              </p>

              <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-2xl border border-white/10 bg-black/40 py-2">
                  <div className="font-mono tabular-nums-strict text-2xl font-black text-amber-300">
                    {trainingPoints}
                  </div>
                  <div className="text-sm font-bold text-emerald-200/80">积分</div>
                </div>
                <div className="rounded-2xl border border-white/10 bg-black/40 py-2">
                  <div className="font-mono tabular-nums-strict text-2xl font-black text-emerald-300">
                    {outsQuizCorrect}
                  </div>
                  <div className="text-sm font-bold text-emerald-200/80">命中</div>
                </div>
                <div className="rounded-2xl border border-white/10 bg-black/40 py-2">
                  <div className="font-mono tabular-nums-strict text-2xl font-black text-sky-300">
                    {outsQuizAttempts > 0
                      ? `${Math.round((outsQuizCorrect / outsQuizAttempts) * 100)}%`
                      : '—'}
                  </div>
                  <div className="text-sm font-bold text-emerald-200/80">准确率</div>
                </div>
              </div>
            </div>

            <div className="mt-2.5 flex items-center gap-2 rounded-2xl border border-amber-400/20 bg-amber-400/10 p-2.5 text-sm font-bold text-amber-100">
              <BrainCircuit className="h-5 w-5 shrink-0 text-amber-300" />
              <span className="truncate">
                随时展开 <strong className="text-amber-200">13×13 GTO 范围矩阵</strong>
              </span>
              <Grid3X3 className="ml-auto h-4.5 w-4.5 shrink-0 text-amber-300" />
            </div>
          </div>
        </section>

        {/* 5 AI Opponents Scouting Board */}
        <section className="gold-card-border rounded-2xl border bg-black/40 p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-black text-amber-100">
              <Users className="h-5 w-5 text-amber-300" /> 5 位 AI 对手档案
            </h2>
            <span className="text-sm font-bold text-emerald-200/80">
              实时统计 VPIP（入池率）与 PFR（加注率）
            </span>
          </div>

          <div className="grid grid-cols-5 gap-2">
            {AI_PERSONAS.map((ai) => (
              <div
                key={ai.id}
                className="flex flex-col justify-between rounded-2xl border border-white/10 bg-emerald-950/45 p-2.5"
              >
                <div className="flex items-center gap-2">
                  <PlayerAvatar avatarId={ai.avatarId} size="sm" />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-black text-amber-50">{ai.name}</div>
                    <div className="text-xs font-black text-amber-300">{ai.styleLabel}</div>
                  </div>
                </div>

                <div className="mt-2 rounded-xl border border-rose-400/25 bg-rose-500/10 p-2 text-xs font-bold leading-snug text-rose-200">
                  {ai.exploitTipZh}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </GameStageShell>
  );
};
