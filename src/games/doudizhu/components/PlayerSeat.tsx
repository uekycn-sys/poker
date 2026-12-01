import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Card, GamePhase, Seat, sortCardsByRank } from '../engine';
import { PlayingCard } from '../../../shared/cards/PlayingCard';
import { DoudizhuRole, GoldenAlarmClock, RoleEmblemIcon } from './RoleIcons';

interface PlayerSeatProps {
  seat: Seat;
  name: string;
  align: 'left' | 'right';
  role: DoudizhuRole;
  isCurrentTurn: boolean;
  isThinking: boolean;
  isMingpai: boolean;
  phase: GamePhase;
  cards: Card[];
  bubble: string | null;
  doubleChoice: number | null;
  difficultyLabel?: string;
}

export const PlayerSeat: React.FC<PlayerSeatProps> = ({
  name,
  align,
  role,
  isCurrentTurn,
  isThinking,
  isMingpai,
  phase,
  cards,
  bubble,
  doubleChoice,
  difficultyLabel,
}) => {
  const cardCount = cards.length;
  const isAlarm = phase === 'PLAYING' && (cardCount === 1 || cardCount === 2);
  const isLandlord = role === 'landlord';
  const isLeft = align === 'left';

  const roleText = isLandlord ? '地主' : role === 'farmer' ? '农民' : '叫分中';
  const roleBadgeCls = isLandlord
    ? 'border-amber-200 bg-gradient-to-r from-amber-300 to-amber-500 text-amber-950'
    : role === 'farmer'
      ? 'border-sky-200/75 bg-gradient-to-r from-sky-600 to-blue-700 text-white'
      : 'border-slate-300/45 bg-slate-700/90 text-slate-100';

  const mingpaiSorted = isMingpai ? sortCardsByRank(cards) : [];

  return (
    <>
      {/* Outer Flank Edge-Anchored Nameplate Ribbon + Mingpai Open Hand */}
      <div
        className={`pointer-events-none absolute top-[102px] z-25 flex flex-col ${
          isLeft ? 'left-0 items-start' : 'right-0 items-end'
        }`}
      >
        <div
          className={`flex flex-col gap-0.5 py-1.5 backdrop-blur-sm transition-all ${
            isLeft
              ? 'items-start rounded-r-full pl-3 pr-7'
              : 'items-end rounded-l-full pr-3 pl-7'
          } ${
            isLandlord
              ? isLeft
                ? 'border-y border-r border-amber-300/65 bg-gradient-to-r from-amber-950/88 via-amber-900/70 to-amber-950/15'
                : 'border-y border-l border-amber-300/65 bg-gradient-to-l from-amber-950/88 via-amber-900/70 to-amber-950/15'
              : isCurrentTurn
                ? isLeft
                  ? 'border-y border-r border-amber-200/70 bg-gradient-to-r from-slate-950/85 via-slate-900/68 to-slate-950/15'
                  : 'border-y border-l border-amber-200/70 bg-gradient-to-l from-slate-950/85 via-slate-900/68 to-slate-950/15'
                : isLeft
                  ? 'border-y border-r border-white/15 bg-gradient-to-r from-slate-950/76 via-slate-950/52 to-transparent'
                  : 'border-y border-l border-white/15 bg-gradient-to-l from-slate-950/76 via-slate-950/52 to-transparent'
          }`}
        >
          <div
            className={`flex items-center gap-1.5 whitespace-nowrap ${
              isLeft ? 'flex-row' : 'flex-row-reverse'
            }`}
          >
            <span className="text-sm font-black tracking-wide text-white drop-shadow">{name}</span>

            <span
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 border text-xs font-black leading-none ${roleBadgeCls}`}
            >
              <RoleEmblemIcon role={role} className="h-3.5 w-3.5" />
              <span>{roleText}</span>
            </span>

            {doubleChoice && doubleChoice > 1 && (
              <span className="rounded bg-rose-500/85 px-1.5 py-0.5 font-mono tabular-nums text-xs font-black text-white">
                ×{doubleChoice}
              </span>
            )}
          </div>

          <div
            className={`flex items-center gap-2 text-xs font-bold text-amber-100/90 whitespace-nowrap ${
              isLeft ? 'flex-row' : 'flex-row-reverse'
            }`}
          >
            <span>{difficultyLabel ?? 'AI 牌手'}</span>
            {isThinking && (
              <span className="text-amber-300 font-black animate-pulse">思考中…</span>
            )}
          </div>
        </div>

        {/* Mingpai Open Hand Docked Below Outer Nameplate */}
        {isMingpai && mingpaiSorted.length > 0 && (
          <div
            className={`pointer-events-none mt-1.5 mx-2 flex max-w-[144px] flex-wrap gap-y-1 rounded-xl border border-sky-200/35 bg-slate-950/72 px-1.5 py-1 backdrop-blur-md shadow-xl ${
              isLeft ? 'justify-start' : 'justify-end'
            }`}
          >
            {mingpaiSorted.map((c, idx) => (
              <div
                key={c.id}
                style={{ marginLeft: idx % 5 === 0 ? 0 : -24 }}
                className="shrink-0"
              >
                <PlayingCard card={c} size="xs" />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Table-Rail Miniature Blue Card-Back Counter Anchored Beside Opponent's Elbow */}
      <div
        className={`pointer-events-none absolute top-[136px] z-30 flex flex-col items-center gap-0.5 ${
          isLeft ? 'left-[calc(12%+134px)]' : 'right-[calc(12%+134px)]'
        }`}
      >
        <div
          className={`relative flex h-[36px] w-[26px] items-center justify-center rounded-[5px] border shadow-[0_6px_14px_rgba(15,23,42,0.55)] ${
            isAlarm
              ? 'siren-pulse border-rose-200 bg-gradient-to-b from-rose-500 to-rose-700'
              : 'border-sky-200/85 bg-gradient-to-b from-[#3c73cc] via-[#2b57a8] to-[#1a3a75]'
          }`}
          title={`剩余 ${cardCount} 张`}
        >
          <div className="pointer-events-none absolute inset-[2px] rounded-[3px] border border-white/25" />
          <span className="relative z-10 font-mono tabular-nums text-base font-black text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
            {cardCount}
          </span>
        </div>

        {isAlarm && (
          <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[11px] font-black leading-none text-white shadow">
            {cardCount === 1 ? '报单' : '报双'}
          </span>
        )}
      </div>

      {/* Floating Golden 3D Alarm Clock on Active Opponent Turn */}
      <AnimatePresence>
        {isCurrentTurn && (
          <motion.div
            initial={{ opacity: 0, scale: 0.75 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.75 }}
            className={`pointer-events-none absolute top-[44px] z-30 ${
              isLeft ? 'left-[calc(12%+140px)]' : 'right-[calc(12%+140px)]'
            }`}
          >
            <GoldenAlarmClock size="sm" />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bold Outlined Callout Text ("不叫" / "叫地主" / "不要" / "加倍") */}
      <AnimatePresence>
        {bubble && (
          <motion.div
            initial={{ opacity: 0, scale: 0.8, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.85 }}
            className={`pointer-events-none absolute top-[88px] z-30 whitespace-nowrap text-2xl font-black tracking-wide ddz-callout-text ${
              isLeft ? 'left-[calc(12%+146px)]' : 'right-[calc(12%+146px)]'
            }`}
          >
            {bubble}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
