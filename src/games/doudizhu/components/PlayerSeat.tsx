import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Card, GamePhase, Seat, sortCardsByRank } from '../engine';
import { PlayingCard } from '../../../shared/cards/PlayingCard';
import { BackgroundRoleCharacter, DoudizhuRole, RoleEmblemIcon } from './RoleIcons';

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

export const PlayerSeat: React.FC<PlayerSeatProps> = ({
  seat,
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

  const tagTone = isCurrentTurn
    ? 'border-amber-300/85 bg-amber-950/55 shadow-[0_0_16px_rgba(251,191,36,0.38)] ring-1 ring-amber-300/60'
    : role === 'landlord'
      ? 'border-amber-400/45 bg-rose-950/42 shadow-lg'
      : role === 'farmer'
        ? 'border-emerald-300/38 bg-emerald-950/42 shadow-lg'
        : 'border-white/20 bg-black/38 shadow-lg';

  const roleText = role === 'landlord' ? '地主' : role === 'farmer' ? '农民' : '叫分';
  const roleColor =
    role === 'landlord'
      ? 'text-amber-300'
      : role === 'farmer'
        ? 'text-emerald-300'
        : 'text-slate-200';

  const mingpaiSorted = isMingpai ? sortCardsByRank(cards) : [];

  return (
    <div
      className={`pointer-events-none relative flex shrink-0 flex-col ${
        align === 'left' ? 'items-start' : 'items-end'
      }`}
    >
      {/* Portrait + Non-Blocking Semi-Transparent Label Tag Docked Below Chest */}
      <div className={`relative flex flex-col ${align === 'left' ? 'items-start' : 'items-end'}`}>
        <div className="relative">
          <BackgroundRoleCharacter
            seat={seat}
            role={role}
            align={align}
            isCurrentTurn={isCurrentTurn}
            isAlarm={isAlarm}
            width={118}
            height={146}
          />

          {/* Compact Alarm Pill Above Shoulder (Never Covering Face) */}
          {isAlarm && (
            <span
              className={`siren-pulse absolute bottom-5 z-20 flex h-5 items-center rounded-full border border-rose-200/85 bg-rose-600/90 px-2 text-xs font-black text-white shadow-lg backdrop-blur-sm ${
                align === 'left' ? 'right-0' : 'left-0'
              }`}
              title="报牌警报"
            >
              {cardCount === 1 ? '报单' : '报双'}
            </span>
          )}
        </div>

        {/* Semi-Transparent Compact Nameplate Tag Anchored Below Portrait Face */}
        <div
          className={`relative z-20 -mt-4 inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 py-1 backdrop-blur-md transition-all ${tagTone} ${
            align === 'right' ? 'flex-row-reverse' : 'flex-row'
          }`}
        >
          <span className="text-sm font-black tracking-tight text-amber-50">{name}</span>

          <span className="h-3 w-px bg-white/20" aria-hidden="true" />

          <span className={`inline-flex items-center gap-1 text-xs font-black ${roleColor}`}>
            <RoleEmblemIcon role={role} className="h-3.5 w-3.5" />
            <span>{roleText}</span>
          </span>

          {doubleChoice && doubleChoice > 1 && (
            <span className="rounded-md bg-rose-500/45 px-1.5 py-0.5 font-mono tabular-nums text-xs font-black text-rose-100">
              ×{doubleChoice}
            </span>
          )}

          <span
            className={`inline-flex min-w-[26px] items-center justify-center rounded-lg border px-1.5 py-0.5 font-mono tabular-nums text-sm font-black leading-none ${
              isAlarm
                ? 'border-rose-300/80 bg-rose-600/85 text-white'
                : 'border-amber-300/45 bg-black/45 text-amber-200'
            }`}
            title={`剩余 ${cardCount} 张`}
          >
            {cardCount}
          </span>
        </div>

        {isThinking && (
          <div className="mt-0.5 px-1 text-xs font-black text-amber-300/95 drop-shadow animate-pulse">
            思考中…
          </div>
        )}

        {/* Speech Callout Bubble Positioned Beside Portrait, Clear of Face */}
        <AnimatePresence>
          {bubble && (
            <motion.div
              initial={{ opacity: 0, scale: 0.78, x: align === 'left' ? -8 : 8 }}
              animate={{ opacity: 1, scale: 1, x: 0 }}
              exit={{ opacity: 0, scale: 0.8 }}
              className={`pointer-events-none absolute top-11 z-30 whitespace-nowrap rounded-2xl border-2 border-amber-100 bg-gradient-to-b from-amber-300 to-amber-500 px-3.5 py-1 text-lg font-black text-emerald-950 shadow-2xl ${
                align === 'left' ? 'left-[122px]' : 'right-[122px]'
              }`}
            >
              {bubble}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Mingpai Open Hand Docked to Inner Side Upper Felt, Never Overlapping Portrait */}
      {isMingpai && mingpaiSorted.length > 0 && (
        <div
          className={`pointer-events-none absolute top-0.5 z-20 flex max-w-[232px] flex-wrap gap-y-1 rounded-xl border border-amber-400/35 bg-black/55 px-2 py-1 backdrop-blur-md shadow-xl ${
            align === 'left' ? 'left-[128px]' : 'right-[128px] justify-end'
          }`}
        >
          {mingpaiSorted.map((c, idx) => (
            <div
              key={c.id}
              style={{ marginLeft: idx % 8 === 0 ? 0 : -19 }}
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
