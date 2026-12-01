import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Card, sortCardsByPattern, sortCardsByRank } from '../engine';
import { soundEngine } from '../../../shared/audio/soundEngine';
import { PlayingCard, STAGE_CARD_WIDTHS } from '../../../shared/cards/PlayingCard';
import {
  clientToStagePoint,
  resolveCardStripIndex,
  useStage,
} from '../../../shared/stage';
import { usePlayerStore } from '../../../shared/store/playerStore';
import { useDoudizhuProfileStore } from '../store/doudizhuProfileStore';
import { useDoudizhuGameStore } from '../store/doudizhuGameStore';

export { resolveCardStripIndex };

export const HandBar: React.FC = () => {
  const hand = useDoudizhuGameStore((s) => s.gameState.hands[0]);
  const selectedCardIds = useDoudizhuGameStore((s) => s.selectedCardIds);
  const coachAdvice = useDoudizhuGameStore((s) => s.coachAdvice);
  const smartSelectionNotice = useDoudizhuGameStore((s) => s.smartSelectionNotice);
  const applySwipeSelection = useDoudizhuGameStore((s) => s.applySwipeSelection);

  const sortMode = useDoudizhuProfileStore((s) => s.sortMode);
  const largeCardFont = usePlayerStore((s) => s.largeCardFont);
  const { stageElRef, scale, rotated, stageWidth, stageHeight } = useStage();

  const containerRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const [measuredWidth, setMeasuredWidth] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      if (el.clientWidth > 0) {
        setMeasuredWidth(el.clientWidth);
      }
    };
    update();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => update());
      ro.observe(el);
      return () => ro.disconnect();
    }

    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const sortedHand = useMemo(
    () => (sortMode === 'pattern' ? sortCardsByPattern(hand) : sortCardsByRank(hand)),
    [hand, sortMode],
  );

  const [dragState, setDragState] = useState<{ start: number; current: number } | null>(null);
  const dragRef = useRef<{ start: number; current: number } | null>(null);

  const selectedSet = useMemo(() => new Set(selectedCardIds), [selectedCardIds]);
  const coachSet = useMemo(
    () => new Set(coachAdvice && !coachAdvice.isPass ? coachAdvice.cards.map((c) => c.id) : []),
    [coachAdvice],
  );

  // Dynamic virtual stage metrics matched to --card-lg-w (106px) across 100% stage width
  const cardWidth = STAGE_CARD_WIDTHS.lg;
  const availableWidth = Math.max(300, (measuredWidth > 0 ? measuredWidth : stageWidth - 40) - 4);
  const count = Math.max(1, sortedHand.length);
  const idealVisibleStep = 62;
  const maxStep = count > 1 ? Math.floor((availableWidth - cardWidth) / (count - 1)) : cardWidth;
  const visibleStep = Math.max(34, Math.min(idealVisibleStep, maxStep));
  const overlapPx = Math.max(8, cardWidth - visibleStep);
  const liftSelected = -26;
  const liftPreview = -14;

  const resolveIndexFromClient = useCallback(
    (clientX: number, clientY: number): number | null => {
      const stripEl = stripRef.current;
      const stageEl = stageElRef.current;
      if (!stripEl || !stageEl || sortedHand.length === 0) {
        const el = document.elementFromPoint(clientX, clientY);
        const cardEl = el?.closest('[data-card-index]') as HTMLElement | null;
        if (!cardEl) return null;
        const parsed = Number(cardEl.dataset.cardIndex);
        return Number.isNaN(parsed) ? null : parsed;
      }

      const pointerStage = clientToStagePoint(
        clientX,
        clientY,
        stageEl,
        scale,
        rotated,
        stageWidth,
        stageHeight,
      );
      const stripRect = stripEl.getBoundingClientRect();
      const stripCenterStage = clientToStagePoint(
        stripRect.left + stripRect.width / 2,
        stripRect.top + stripRect.height / 2,
        stageEl,
        scale,
        rotated,
        stageWidth,
        stageHeight,
      );

      return resolveCardStripIndex(
        pointerStage.x,
        stripCenterStage.x,
        sortedHand.length,
        cardWidth,
        visibleStep,
      );
    },
    [cardWidth, rotated, scale, sortedHand.length, stageElRef, stageHeight, stageWidth, visibleStep],
  );

  useEffect(() => {
    const handleGlobalMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      const idx = resolveIndexFromClient(e.clientX, e.clientY);
      if (idx !== null && idx !== dragRef.current.current) {
        const next = { start: dragRef.current.start, current: idx };
        dragRef.current = next;
        setDragState(next);
        soundEngine.playSelect();
      }
    };

    const commitDrag = () => {
      const currentDrag = dragRef.current;
      if (!currentDrag) return;
      dragRef.current = null;
      setDragState(null);

      const minIdx = Math.min(currentDrag.start, currentDrag.current);
      const maxIdx = Math.max(currentDrag.start, currentDrag.current);
      const swipedIds = sortedHand.slice(minIdx, maxIdx + 1).map((c) => c.id);
      applySwipeSelection(swipedIds);
    };

    window.addEventListener('pointermove', handleGlobalMove);
    window.addEventListener('pointerup', commitDrag);
    window.addEventListener('pointercancel', commitDrag);
    return () => {
      window.removeEventListener('pointermove', handleGlobalMove);
      window.removeEventListener('pointerup', commitDrag);
      window.removeEventListener('pointercancel', commitDrag);
    };
  }, [sortedHand, applySwipeSelection, resolveIndexFromClient]);

  const handlePointerDown = (index: number, e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const next = { start: index, current: index };
    dragRef.current = next;
    setDragState(next);
    soundEngine.playSelect();
  };

  const previewMin = dragState ? Math.min(dragState.start, dragState.current) : -1;
  const previewMax = dragState ? Math.max(dragState.start, dragState.current) : -1;

  return (
    <div ref={containerRef} className="relative flex w-full min-w-0 flex-col items-center">
      <AnimatePresence>
        {smartSelectionNotice && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6 }}
            className="pointer-events-none absolute bottom-full mb-1 z-30 whitespace-nowrap rounded-full border border-amber-300/60 bg-amber-500/95 px-3.5 py-0.5 text-sm font-black text-emerald-950 shadow-lg"
          >
            {smartSelectionNotice}
          </motion.div>
        )}
      </AnimatePresence>

      <div
        ref={stripRef}
        className="flex max-w-full touch-none select-none items-end justify-center px-1 pt-6 pb-1"
      >
        {sortedHand.map((card: Card, index: number) => {
          const isSelected = selectedSet.has(card.id);
          const isDragPreview =
            dragState !== null &&
            index >= previewMin &&
            index <= previewMax &&
            previewMax > previewMin;
          const isCoach = coachSet.has(card.id);

          return (
            <motion.div
              key={card.id}
              layout
              data-card-index={index}
              onPointerDown={(e) => handlePointerDown(index, e)}
              initial={{ opacity: 0, y: 20, scale: 0.92 }}
              animate={{
                opacity: 1,
                y: isSelected ? liftSelected : isDragPreview ? liftPreview : 0,
                scale: 1,
              }}
              transition={{ type: 'spring', stiffness: 420, damping: 30 }}
              style={{
                zIndex: index + 1,
                marginLeft: index === 0 ? 0 : -overlapPx,
              }}
              className="shrink-0 cursor-pointer"
            >
              <PlayingCard
                card={card}
                size="lg"
                largeFont={largeCardFont}
                selected={isSelected}
                dragPreview={isDragPreview}
                coachRecommended={isCoach}
              />
            </motion.div>
          );
        })}
      </div>
    </div>
  );
};
