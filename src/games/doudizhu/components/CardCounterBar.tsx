import React, { useMemo } from 'react';
import {
  ClipboardList,
  Eye,
  HelpCircle,
  ShieldAlert,
  X,
} from 'lucide-react';
import { RANK_LABELS, Rank, computeExternalRemainingCounts } from '../engine';
import { CardCounterMode, useDoudizhuProfileStore } from '../store/doudizhuProfileStore';
import { useDoudizhuGameStore } from '../store/doudizhuGameStore';

const ALL_RANKS_DESC: Rank[] = [
  Rank.BIG_JOKER,
  Rank.SMALL_JOKER,
  Rank.TWO,
  Rank.ACE,
  Rank.KING,
  Rank.QUEEN,
  Rank.JACK,
  Rank.TEN,
  Rank.NINE,
  Rank.EIGHT,
  Rank.SEVEN,
  Rank.SIX,
  Rank.FIVE,
  Rank.FOUR,
  Rank.THREE,
];

const HIGH_RANKS_DESC: Rank[] = [
  Rank.BIG_JOKER,
  Rank.SMALL_JOKER,
  Rank.TWO,
  Rank.ACE,
  Rank.KING,
  Rank.QUEEN,
  Rank.JACK,
  Rank.TEN,
];

const MODES: Array<{ id: CardCounterMode; label: string }> = [
  { id: 'assist', label: '全记牌' },
  { id: 'advanced', label: '记大牌' },
  { id: 'blind', label: '盲记测' },
  { id: 'off', label: '关闭' },
];

interface CardCounterBarProps {
  onClose?: () => void;
}

export const CardCounterBar: React.FC<CardCounterBarProps> = ({ onClose }) => {
  const hand = useDoudizhuGameStore((s) => s.gameState.hands[0]);
  const moveHistory = useDoudizhuGameStore((s) => s.gameState.moveHistory);
  const phase = useDoudizhuGameStore((s) => s.gameState.phase);
  const triggerManualBlindQuiz = useDoudizhuGameStore((s) => s.triggerManualBlindQuiz);

  const mode = useDoudizhuProfileStore((s) => s.cardCounterMode);
  const setMode = useDoudizhuProfileStore((s) => s.setCardCounterMode);

  const counts = useMemo(
    () => computeExternalRemainingCounts(hand, moveHistory),
    [hand, moveHistory],
  );

  const visibleRanks = mode === 'advanced' ? HIGH_RANKS_DESC : ALL_RANKS_DESC;
  const jokerAlert = counts[Rank.BIG_JOKER] === 1 && counts[Rank.SMALL_JOKER] === 1;

  return (
    <div className="ddz-hud-glass flex max-w-[560px] flex-col items-center gap-1 rounded-2xl border-2 border-amber-200/70 px-2.5 py-1.5 shadow-2xl">
      {/* Mode Switcher + Close */}
      <div className="flex w-full items-center justify-between gap-2 whitespace-nowrap">
        <div className="flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-sm font-black text-amber-200">
            <ClipboardList className="h-4 w-4 text-amber-300" />
            <span>记牌器</span>
          </span>
          {jokerAlert && (
            <span className="inline-flex items-center gap-0.5 rounded-md bg-rose-600 px-1.5 py-0.5 text-[11px] font-black leading-none text-white shadow">
              <ShieldAlert className="h-3 w-3" /> 外有王炸
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`min-h-[38px] rounded-xl px-3 py-1 text-sm font-black transition cursor-pointer ${
                mode === m.id
                  ? 'bg-amber-400 text-emerald-950 shadow'
                  : 'bg-white/10 text-emerald-100 hover:bg-white/20'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="收起记牌器"
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-white/15 bg-white/10 text-amber-100 hover:bg-white/20 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Large Readable Rank Strip */}
      {mode === 'off' ? (
        <div className="py-1 text-base font-bold text-slate-300">
          记牌器已关闭，点击上方模式即可开启
        </div>
      ) : mode === 'blind' ? (
        <div className="flex items-center gap-3 py-1 text-base font-bold">
          <span className="inline-flex items-center gap-1.5 text-amber-200">
            <Eye className="h-5 w-5 text-amber-300" />
            盲记抽测（答对 +500 金币）
          </span>
          {phase === 'PLAYING' && (
            <button
              type="button"
              onClick={triggerManualBlindQuiz}
              className="game-btn-gold inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 py-1.5 text-base font-black cursor-pointer"
            >
              <HelpCircle className="h-4.5 w-4.5" /> 立即自测
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-nowrap items-center justify-center gap-1">
          {visibleRanks.map((r) => {
            const count = counts[r];
            const isBombThreat = r <= Rank.TWO && count === 4;
            const shortLabel =
              r === Rank.BIG_JOKER ? '大' : r === Rank.SMALL_JOKER ? '小' : RANK_LABELS[r];
            return (
              <div
                key={r}
                className={`flex min-w-[28px] flex-col items-center rounded-lg border px-0.5 py-0.5 leading-tight ${
                  count === 0
                    ? 'border-white/10 bg-white/5 opacity-35'
                    : isBombThreat
                      ? 'border-rose-400 bg-rose-500/30 text-rose-100'
                      : 'border-amber-400/40 bg-emerald-950/90 text-amber-100'
                }`}
              >
                <span className="text-[11px] font-black">{shortLabel}</span>
                <span className="font-mono tabular-nums text-xs font-black text-amber-300">
                  {count}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
