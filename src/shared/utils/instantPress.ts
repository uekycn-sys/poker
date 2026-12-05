import type React from 'react';

const lastPointerDownAt = new WeakMap<EventTarget, number>();

export interface InstantPressHandlers {
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onClick: (e: React.MouseEvent<HTMLElement>) => void;
}

/**
 * Triggers immediately on `pointerdown` to bypass iOS edge-tap disambiguation and click delay,
 * while deduplicating the trailing synthetic `click` across React re-renders via a WeakMap.
 * Keyboard Enter/Space and programmatic `.click()` continue working via `onClick`.
 */
export function bindInstantPress(
  action: () => void,
  onTriggered?: () => void,
): InstantPressHandlers {
  return {
    onPointerDown: (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.stopPropagation();
      lastPointerDownAt.set(e.currentTarget, performance.now());
      onTriggered?.();
      action();
    },
    onClick: (e) => {
      const prevTs = lastPointerDownAt.get(e.currentTarget);
      if (prevTs !== undefined && performance.now() - prevTs < 550) {
        e.stopPropagation();
        return;
      }
      e.stopPropagation();
      onTriggered?.();
      action();
    },
  };
}
