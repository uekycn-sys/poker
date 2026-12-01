import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, History, Home, RotateCcw } from 'lucide-react';
import {
  BlunderReport,
  Card,
  GameState,
  Seat,
  WinRateEvaluation,
  createInitialGameState,
  formatPatternLabel,
  requestBlunders,
  requestWinRate,
  sortCardsByRank,
} from '../engine';
import { PlayingCard } from '../../../shared/cards/PlayingCard';
import { ReplayTimeline, TimelineMarker } from '../../../shared/components/ReplayTimeline';
import { GameStageShell } from '../../../shared/stage';
import { isWorkerCancelledError } from '../../../shared/workers/resilientWorker';
import { SavedMatchRecord, useDoudizhuProfileStore } from '../store/doudizhuProfileStore';
import { useDoudizhuGameStore } from '../store/doudizhuGameStore';
import { RoleBadge, RoleEmblemIcon } from './RoleIcons';

function reconstructStateAtStep(record: SavedMatchRecord, stepIndex: number): GameState {
  const base = createInitialGameState(record.baseScore);
  const moves = record.moveHistory;

  if (moves.length === 0) {
    return {
      ...base,
      phase: 'FINISHED',
      hands: record.initialHands,
      bottomCards: record.bottomCards,
      landlordSeat: record.landlordSeat,
      settlement: record.settlement,
    };
  }

  if (stepIndex < moves.length) {
    const move = moves[stepIndex];
    return {
      ...base,
      phase: 'PLAYING',
      hands: [
        sortCardsByRank(move.handsSnapshot[0]),
        sortCardsByRank(move.handsSnapshot[1]),
        sortCardsByRank(move.handsSnapshot[2]),
      ],
      bottomCards: record.bottomCards,
      landlordSeat: record.landlordSeat,
      currentTurn: move.seat,
      lastPlay: move.lastPlayBefore,
      moveHistory: moves.slice(0, stepIndex),
    };
  }

  const lastMove = moves[moves.length - 1];
  const playedIds = new Set(lastMove.cards.map((c) => c.id));
  const finalHands: [Card[], Card[], Card[]] = [
    lastMove.seat === 0
      ? lastMove.handsSnapshot[0].filter((c) => !playedIds.has(c.id))
      : lastMove.handsSnapshot[0],
    lastMove.seat === 1
      ? lastMove.handsSnapshot[1].filter((c) => !playedIds.has(c.id))
      : lastMove.handsSnapshot[1],
    lastMove.seat === 2
      ? lastMove.handsSnapshot[2].filter((c) => !playedIds.has(c.id))
      : lastMove.handsSnapshot[2],
  ];

  return {
    ...base,
    phase: 'FINISHED',
    hands: [
      sortCardsByRank(finalHands[0]),
      sortCardsByRank(finalHands[1]),
      sortCardsByRank(finalHands[2]),
    ],
    bottomCards: record.bottomCards,
    landlordSeat: record.landlordSeat,
    currentTurn: lastMove.seat,
    lastPlay: lastMove.isPass
      ? lastMove.lastPlayBefore
      : lastMove.pattern
        ? { seat: lastMove.seat, pattern: lastMove.pattern }
        : null,
    moveHistory: moves,
    settlement: record.settlement,
  };
}

const SEAT_LABELS: Record<Seat, string> = {
  0: '你 (本家)',
  1: '下家 AI',
  2: '上家 AI',
};

interface ReplayScreenProps {
  onExitToLobby: () => void;
}

export const ReplayScreen: React.FC<ReplayScreenProps> = ({ onExitToLobby }) => {
  const recentMatches = useDoudizhuProfileStore((s) => s.recentMatches);
  const initialReplayMatch = useDoudizhuGameStore((s) => s.replayMatch);
  const returnToHub = useDoudizhuGameStore((s) => s.returnToHub);
  const resumeFromReplaySnapshot = useDoudizhuGameStore((s) => s.resumeFromReplaySnapshot);

  const [selectedMatchId, setSelectedMatchId] = useState<string>(
    initialReplayMatch?.id ?? recentMatches[0]?.id ?? '',
  );
  const activeRecord = useMemo(
    () => recentMatches.find((m) => m.id === selectedMatchId) ?? recentMatches[0] ?? null,
    [recentMatches, selectedMatchId],
  );

  const [stepIndex, setStepIndex] = useState<number>(0);
  const [autoPlaying, setAutoPlaying] = useState<boolean>(false);
  const [blunders, setBlunders] = useState<BlunderReport[]>([]);
  const [blundersLoading, setBlundersLoading] = useState<boolean>(false);
  const [stepWinRate, setStepWinRate] = useState<WinRateEvaluation>({
    landlordWinRate: 50,
    farmerWinRate: 50,
    perspectiveWinRate: 50,
    advantage: 0,
  });

  useEffect(() => {
    setStepIndex(0);
    setAutoPlaying(false);
    if (!activeRecord) {
      setBlunders([]);
      setBlundersLoading(false);
      return;
    }

    const controller = new AbortController();
    let cancelled = false;
    const fullState = reconstructStateAtStep(activeRecord, activeRecord.moveHistory.length);
    setBlundersLoading(true);
    void requestBlunders(fullState, 0, 3, { signal: controller.signal })
      .then((reports) => {
        if (cancelled) return;
        setBlunders(reports);
        setBlundersLoading(false);
      })
      .catch((err) => {
        if (cancelled || isWorkerCancelledError(err)) return;
        setBlundersLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [activeRecord]);

  const stepState = useMemo(
    () => (activeRecord ? reconstructStateAtStep(activeRecord, stepIndex) : null),
    [activeRecord, stepIndex],
  );

  useEffect(() => {
    if (!stepState) return;
    const controller = new AbortController();
    let cancelled = false;
    void requestWinRate(stepState, 0, { signal: controller.signal })
      .then((wr) => {
        if (!cancelled) setStepWinRate(wr);
      })
      .catch((err) => {
        if (!cancelled && !isWorkerCancelledError(err)) {
          // Ignore unexpected win-rate error in replay view
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [stepState]);

  useEffect(() => {
    if (!autoPlaying || !activeRecord) return;
    if (stepIndex >= activeRecord.moveHistory.length) {
      setAutoPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      setStepIndex((s) => Math.min(activeRecord.moveHistory.length, s + 1));
    }, 1050);
    return () => clearTimeout(timer);
  }, [autoPlaying, stepIndex, activeRecord]);

  const timelineMarkers = useMemo(() => {
    const map: Record<number, TimelineMarker> = {};
    for (const b of blunders) {
      map[b.moveIndex] = {
        tone: 'danger',
        tooltip: `第 ${b.moveIndex + 1} 手失误 (胜率 -${b.winRateDrop}%)`,
      };
    }
    return map;
  }, [blunders]);

  if (!activeRecord || !stepState) {
    return (
      <GameStageShell theme="emerald">
        <div className="flex h-full w-full flex-col items-center justify-center overflow-y-auto p-6 text-center">
          <History className="h-14 w-14 text-amber-300/75" />
          <h2 className="mt-3 text-2xl font-black text-amber-100">暂无保存的对局牌谱</h2>
          <p className="mt-1.5 text-sm text-emerald-200/80">
            完成一局实战对战后，系统将自动保存最近 10 局牌谱供上帝视角复盘。
          </p>
          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={returnToHub}
              className="rounded-xl bg-amber-400 px-6 py-3 text-base font-black text-emerald-950 cursor-pointer"
            >
              前往斗地主专区开局
            </button>
            <button
              type="button"
              onClick={onExitToLobby}
              className="rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-base font-bold text-amber-100 hover:bg-white/10 cursor-pointer"
            >
              返回棋牌大厅
            </button>
          </div>
        </div>
      </GameStageShell>
    );
  }

  const totalSteps = activeRecord.moveHistory.length;
  const activeMove = stepIndex < totalSteps ? activeRecord.moveHistory[stepIndex] : null;
  const resumeIndex = Math.min(stepIndex, Math.max(0, totalSteps - 1));

  return (
    <GameStageShell theme="emerald">
      <div className="h-full w-full overflow-y-auto overflow-x-hidden px-5 py-3">
        <div className="w-full space-y-3.5">
          <header className="flex items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-black/35 px-4 py-2.5 backdrop-blur-md">
            <div className="flex items-center gap-2 whitespace-nowrap">
              <button
                type="button"
                onClick={onExitToLobby}
                className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 text-base font-black text-amber-200 hover:bg-amber-500/20 cursor-pointer"
              >
                <Home className="h-4.5 w-4.5" /> 大厅
              </button>
              <button
                type="button"
                onClick={returnToHub}
                className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 text-base font-black text-amber-100 hover:bg-white/10 cursor-pointer"
              >
                <ArrowLeft className="h-4.5 w-4.5" /> 专区
              </button>
              <h1 className="flex items-center gap-2 text-xl font-black text-amber-50">
                <History className="h-5 w-5 text-amber-300" /> 上帝视角复盘
              </h1>
            </div>

            <div className="flex items-center gap-2 whitespace-nowrap">
              <select
                value={activeRecord.id}
                onChange={(e) => setSelectedMatchId(e.target.value)}
                className="min-h-[42px] rounded-xl border border-amber-400/30 bg-emerald-950 px-3 text-sm font-black text-amber-100"
              >
                {recentMatches.map((m, i) => {
                  const delta = m.settlement.beanDeltas[0];
                  return (
                    <option key={m.id} value={m.id}>
                      第 {i + 1} 近局 · {delta >= 0 ? `胜 +${delta}` : `负 ${delta}`} (底分{' '}
                      {m.baseScore})
                    </option>
                  );
                })}
              </select>

              {totalSteps > 0 && (
                <button
                  type="button"
                  onClick={() => resumeFromReplaySnapshot(activeRecord, resumeIndex)}
                  className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-4 text-base font-black text-emerald-950 shadow hover:brightness-105 cursor-pointer"
                >
                  <RotateCcw className="h-4.5 w-4.5" /> 从此重打
                </button>
              )}
            </div>
          </header>

          <div className="grid grid-cols-[1.6fr_1fr] gap-4">
            <div className="space-y-3.5">
              <div className="rounded-2xl border border-amber-400/20 bg-black/35 px-4 py-3">
                <div className="flex justify-between text-sm font-bold tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-amber-300">
                    <RoleEmblemIcon role="landlord" className="h-4 w-4" />
                    地主胜率 {Math.round(stepWinRate.landlordWinRate)}%
                  </span>
                  <span className="text-emerald-200/85">
                    第 {stepIndex} / {totalSteps} 手
                    {activeMove ? ` · 即将由 ${SEAT_LABELS[activeMove.seat]} 决策` : ' · 对局结束'}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-emerald-300">
                    农民胜率 {Math.round(stepWinRate.farmerWinRate)}%
                    <RoleEmblemIcon role="farmer" className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-2 flex h-3 overflow-hidden rounded-full bg-emerald-900">
                  <div
                    className="bg-amber-400 transition-all duration-300"
                    style={{ width: `${stepWinRate.landlordWinRate}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                {([2, 1] as Seat[]).map((seat) => {
                  const isLandlord = activeRecord.landlordSeat === seat;
                  const isTurn = stepState.currentTurn === seat && stepState.phase !== 'FINISHED';
                  return (
                    <div
                      key={seat}
                      className={`rounded-2xl border p-3.5 ${
                        isTurn
                          ? 'border-amber-300 bg-emerald-900/75'
                          : 'border-white/10 bg-emerald-950/75'
                      }`}
                    >
                      <div className="mb-2 flex items-center justify-between text-sm">
                        <span className="font-bold text-amber-100">{SEAT_LABELS[seat]}</span>
                        <div className="flex items-center gap-2">
                          <RoleBadge role={isLandlord ? 'landlord' : 'farmer'} size="sm" />
                          <span className="font-mono tabular-nums text-sm font-bold text-amber-200">
                            {stepState.hands[seat].length} 张
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {stepState.hands[seat].map((c) => (
                          <PlayingCard key={c.id} card={c} size="xs" />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-2xl border border-amber-400/25 bg-black/30 p-4">
                <div className="mb-2 flex items-center justify-between text-sm">
                  <span className="font-bold text-amber-200">桌面当前牌权</span>
                  <span className="text-emerald-200/85">
                    {stepState.lastPlay
                      ? `${SEAT_LABELS[stepState.lastPlay.seat]} 打出 ${formatPatternLabel(stepState.lastPlay.pattern)}`
                      : '自由先手（无压制牌）'}
                  </span>
                </div>
                {stepState.lastPlay ? (
                  <div className="flex flex-wrap gap-1.5">
                    {stepState.lastPlay.pattern.cards.map((c) => (
                      <PlayingCard key={c.id} card={c} size="sm" />
                    ))}
                  </div>
                ) : (
                  <div className="py-3 text-center text-sm text-emerald-200/55">新一轮先手出牌</div>
                )}

                <div className="mt-4 border-t border-white/10 pt-3">
                  <div className="mb-2 flex items-center justify-between text-sm">
                    <span className="inline-flex items-center gap-2 font-bold text-amber-100">
                      {SEAT_LABELS[0]}
                      <RoleBadge role={activeRecord.landlordSeat === 0 ? 'landlord' : 'farmer'} size="sm" />
                      <span className="tabular-nums">· {stepState.hands[0].length} 张</span>
                    </span>
                    {activeMove && activeMove.seat === 0 && (
                      <span className="rounded bg-sky-500/20 px-2.5 py-0.5 text-xs font-bold text-sky-200">
                        本手实际：{activeMove.isPass ? '不要' : formatPatternLabel(activeMove.pattern)}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {stepState.hands[0].map((c) => (
                      <PlayingCard key={c.id} card={c} size="sm" />
                    ))}
                  </div>
                </div>
              </div>

              <ReplayTimeline
                totalSteps={totalSteps}
                currentStep={stepIndex}
                autoPlaying={autoPlaying}
                markers={timelineMarkers}
                legendText="红点标记为 AI 检测到的关键失误"
                onStepChange={(step) => {
                  setAutoPlaying(false);
                  setStepIndex(step);
                }}
                onToggleAutoPlay={() => setAutoPlaying((p) => !p)}
              />
            </div>

            <aside className="space-y-3 rounded-2xl border border-amber-400/25 bg-emerald-950/80 p-4">
              <h2 className="flex items-center gap-1.5 text-base font-black text-amber-200">
                <AlertTriangle className="h-4 w-4 text-rose-400" /> 关键失误复盘
              </h2>

              {blundersLoading ? (
                <div className="text-sm text-emerald-200/75 animate-pulse">
                  正在调用大师 AI 回溯对比每一手胜率变化…
                </div>
              ) : blunders.length === 0 ? (
                <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-3.5 text-sm text-emerald-200">
                  本局发挥非常稳健！未检测到胜率大幅下滑的关键失误。
                </div>
              ) : (
                <div className="space-y-3">
                  {blunders.map((b) => (
                    <div
                      key={b.moveIndex}
                      className="space-y-2 rounded-2xl border border-rose-400/35 bg-black/35 p-3.5 text-sm"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-black text-amber-200 tabular-nums">第 {b.moveIndex + 1} 手失误</span>
                        <span className="rounded-full bg-rose-500/25 px-2.5 py-0.5 font-mono tabular-nums text-xs font-bold text-rose-300">
                          胜率 -{b.winRateDrop}%
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 rounded-xl bg-white/5 p-2.5">
                        <div>
                          <div className="text-xs text-rose-300">你的出牌</div>
                          <div className="font-bold text-rose-100">
                            {b.actualIsPass ? '不要' : formatPatternLabel(b.actualPattern)}
                          </div>
                        </div>
                        <div>
                          <div className="text-xs text-emerald-300">大师推荐</div>
                          <div className="font-bold text-emerald-100">
                            {b.bestIsPass ? '不要' : formatPatternLabel(b.bestPattern)}
                          </div>
                        </div>
                      </div>

                      <p className="text-xs leading-relaxed text-emerald-100/85">{b.reason}</p>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setAutoPlaying(false);
                            setStepIndex(b.moveIndex);
                          }}
                          className="flex-1 rounded-lg border border-white/15 bg-white/10 py-2 text-xs font-bold text-amber-100 hover:bg-white/15 cursor-pointer"
                        >
                          定位到此手
                        </button>
                        <button
                          type="button"
                          onClick={() => resumeFromReplaySnapshot(activeRecord, b.moveIndex)}
                          className="flex-1 rounded-lg bg-amber-400 py-2 text-xs font-black text-emerald-950 hover:brightness-105 cursor-pointer"
                        >
                          从此处重打
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </aside>
          </div>
        </div>
      </div>
    </GameStageShell>
  );
};
