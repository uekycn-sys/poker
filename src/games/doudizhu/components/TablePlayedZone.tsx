import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { PlayingCard, STAGE_CARD_WIDTHS } from '../../../shared/cards/PlayingCard';
import { useDoudizhuGameStore } from '../store/doudizhuGameStore';

export const TablePlayedZone: React.FC = React.memo(() => {
  const tablePlays = useDoudizhuGameStore((s) => s.tablePlays);

  return (
    <div className="pointer-events-none absolute inset-x-[23%] top-[33%] z-20 flex h-[86px] items-center justify-between gap-2">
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
  );
});
