import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Card, GamePhase, Seat, sortCardsByRank } from '../engine';
import { PlayingCard } from '../../../shared/cards/PlayingCard';
import { DoudizhuRole, RoleBadge, RolePortraitSvg } from './RoleIcons';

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
}

function MiniCardStack({ count, isAlarm }: { count: number; isAlarm: boolean }) {
  return (
    <div className="relative flex shrink-0 items-center justify-center">
      <div className="relative h-12 w-10">
        <div className="absolute -left-0.5 -top-0.5 h-full w-full rounded-lg border border-amber-300/50 bg-emerald-900 shadow" />
        <div
          className={`relative flex h-full w-full items-center justify-center rounded-lg border-2 shadow-md ${
            isAlarm
              ? 'border-rose-300 bg-gradient-to-br from-rose-700 via-rose-900 to-black'
              : 'border-amber-300/90 bg-gradient-to-br from-emerald-800 via-emerald-950 to-black'
          }`}
        >
          <span
            className={`font-mono tabular-nums text-2xl font-black drop-shadow ${
              isAlarm ? 'text-rose-100' : 'text-amber-200'
            }`}
          >
            {count}
          </span>
        </div>
      </div>
    </div>
  );
}

export const PlayerSeat: React.FC<PlayerSeatProps> = ({
  seat: _seat,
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
}) => {
  const cardCount = cards.length;
  const isAlarm = phase === 'PLAYING' && (cardCount === 1 || cardCount === 2);

  const cardTone = isCurrentTurn
    ? 'border-amber-300 bg-emerald-950/90 shadow-[0_0_24px_rgba(251,191,36,0.48)] ring-2 ring-amber-300/85'
    : role === 'landlord'
      ? 'border-amber-400/70 bg-gradient-to-br from-rose-950/85 via-red-950/80 to-black/85 shadow-xl'
      : role === 'farmer'
        ? 'border-emerald-400/60 bg-gradient-to-br from-emerald-950/85 via-teal-950/75 to-black/85 shadow-xl'
        : 'border-amber-400/35 bg-black/70 shadow-xl';

  const mingpaiSorted = isMingpai ? sortCardsByRank(cards) : [];

  return (
    <div
      className={`relative flex min-w-0 flex-col ${align === 'left' ? 'items-start' : 'items-end'}`}
    >
      <div className="relative flex items-center">
        <div
          className={`relative flex min-w-0 items-center gap-2.5 rounded-2xl border-2 px-3 py-2 backdrop-blur-md transition-all ${cardTone} ${
            align === 'right' ? 'flex-row-reverse text-right' : 'flex-row text-left'
          }`}
        >
          {/* Compact Portrait Emblem + Turn Ring + Siren */}
          <div className="relative shrink-0">
            {isCurrentTurn && (
              <span className="pointer-events-none absolute -inset-1 rounded-full border-2 border-amber-300 animate-pulse" />
            )}
            <RolePortraitSvg role={role} size="sm" />
            {isAlarm && (
              <span
                className="siren-pulse absolute -right-2 -top-2 flex h-6 items-center rounded-full border border-rose-200 bg-rose-600 px-2 text-sm font-black text-white shadow-lg"
                title="报牌警报"
              >
                {cardCount === 1 ? '报单' : '报双'}
              </span>
            )}
          </div>

          {/* Name + Role + Thinking */}
          <div className="min-w-0 max-w-[146px]">
            <div className={`flex items-center gap-1 ${align === 'right' ? 'justify-end' : ''}`}>
              <span className="truncate text-base font-black text-amber-50">{name}</span>
            </div>

            <div
              className={`mt-1 flex items-center gap-1.5 ${align === 'right' ? 'justify-end' : ''}`}
            >
              <RoleBadge role={role} size="sm" />
              {doubleChoice && doubleChoice > 1 && (
                <span className="shrink-0 rounded-md bg-rose-500/45 px-1.5 py-0.5 font-mono tabular-nums text-sm font-black text-rose-100">
                  ×{doubleChoice}
                </span>
              )}
              {isThinking && (
                <span className="inline-flex shrink-0 items-center gap-1 text-sm font-black text-amber-300 animate-pulse">
                  <span>思考中</span>
                </span>
              )}
            </div>
          </div>

          <MiniCardStack count={cardCount} isAlarm={isAlarm} />
        </div>

        {/* Giant High-Contrast Speech Callout Bubble */}
        <AnimatePresence>
          {bubble && (
            <motion.div
              initial={{ opacity: 0, scale: 0.78, x: align === 'left' ? -8 : 8 }}
              animate={{ opacity: 1, scale: 1, x: 0 }}
              exit={{ opacity: 0, scale: 0.8 }}
              className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-30 whitespace-nowrap rounded-2xl border-2 border-amber-100 bg-gradient-to-b from-amber-300 to-amber-500 px-4 py-1.5 text-xl font-black text-emerald-950 shadow-2xl ${
                align === 'left' ? 'left-full ml-3' : 'right-full mr-3'
              }`}
            >
              {bubble}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Mingpai Open Hand */}
      {isMingpai && mingpaiSorted.length > 0 && (
        <div
          className={`pointer-events-none absolute top-full mt-1.5 z-20 flex max-w-[270px] flex-wrap gap-y-1 rounded-xl border border-amber-400/45 bg-black/80 px-2 py-1.5 backdrop-blur-sm shadow-xl ${
            align === 'left' ? 'left-0' : 'right-0 justify-end'
          }`}
        >
          {mingpaiSorted.map((c, idx) => (
            <div
              key={c.id}
              style={{ marginLeft: idx % 8 === 0 ? 0 : -18 }}
              className="shrink-0"
            >
              <PlayingCard card={c} size="xs" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
