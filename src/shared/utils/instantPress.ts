import type React from 'react';

interface ActivePress {
  startX: number;
  startY: number;
  target: EventTarget;
}

const activePointers = new Map<number, ActivePress>();
const lastPointerUpAt = new WeakMap<EventTarget, number>();

const MOVE_TOLERANCE_PX = 14;
const CLICK_DEDUPE_MS = 1000;

export interface InstantPressHandlers {
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerUp: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerCancel: (e: React.PointerEvent<HTMLElement>) => void;
  onClick: (e: React.MouseEvent<HTMLElement>) => void;
}

function isDisabledTarget(el: EventTarget | null): boolean {
  if (!el || typeof el !== 'object') return false;
  if ('disabled' in el && Boolean((el as { disabled?: unknown }).disabled)) return true;
  if ('hasAttribute' in el && typeof (el as { hasAttribute?: unknown }).hasAttribute === 'function') {
    return (el as Element).hasAttribute('disabled');
  }
  return false;
}

/**
 * Triggers action reliably on `pointerup` (with drag tolerance) or synthetic `click`,
 * avoiding mid-gesture state toggles on `pointerdown` and deduplicating trailing `click`
 * events across iOS Safari's variable tap disambiguation delay.
 */
export function bindInstantPress(
  action: () => void,
  onTriggered?: () => void,
): InstantPressHandlers {
  const trigger = () => {
    onTriggered?.();
    action();
  };

  return {
    onPointerDown: (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (isDisabledTarget(e.currentTarget)) return;
      e.stopPropagation();
      if (typeof e.currentTarget.setPointerCapture === 'function') {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore synthetic or unsupported pointer capture
        }
      }
      activePointers.set(e.pointerId, {
        startX: e.clientX,
        startY: e.clientY,
        target: e.currentTarget,
      });
    },
    onPointerUp: (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const press = activePointers.get(e.pointerId);
      activePointers.delete(e.pointerId);
      if (typeof e.currentTarget.releasePointerCapture === 'function') {
        try {
          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore synthetic or already-released capture
        }
      }
      if (!press || press.target !== e.currentTarget) return;
      if (isDisabledTarget(e.currentTarget)) return;

      const dx = e.clientX - press.startX;
      const dy = e.clientY - press.startY;
      if (dx * dx + dy * dy > MOVE_TOLERANCE_PX * MOVE_TOLERANCE_PX) {
        return;
      }

      e.stopPropagation();
      lastPointerUpAt.set(e.currentTarget, performance.now());
      trigger();
    },
    onPointerCancel: (e) => {
      activePointers.delete(e.pointerId);
      if (typeof e.currentTarget?.releasePointerCapture === 'function') {
        try {
          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore synthetic or already-released capture
        }
      }
    },
    onClick: (e) => {
      if (isDisabledTarget(e.currentTarget)) return;
      e.stopPropagation();
      const now = performance.now();
      const prevUpTs = lastPointerUpAt.get(e.currentTarget);
      if (prevUpTs !== undefined && now >= prevUpTs && now - prevUpTs < CLICK_DEDUPE_MS) {
        return;
      }
      trigger();
    },
  };
}
