import {
  BASE_STAGE_HEIGHT,
  MIN_STAGE_WIDTH,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  SafeAreaInsets,
  StageMetrics,
  StagePoint,
} from './types';

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface StageElementLike {
  getBoundingClientRect: () => RectLike;
}

export interface ComputeStageMetricsInput {
  viewportWidth: number;
  viewportHeight: number;
  safeInsets?: Partial<SafeAreaInsets>;
  isCoarsePointer?: boolean;
  forceLandscape?: boolean;
}

export const ZERO_SAFE_INSETS: SafeAreaInsets = {
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
};

export function sanitizeInset(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return value;
}

export function shouldRotateStage(
  viewportWidth: number,
  viewportHeight: number,
  isCoarsePointer = false,
): boolean {
  if (viewportWidth <= 0 || viewportHeight <= 0) return false;
  return viewportHeight > viewportWidth * 1.05 && (isCoarsePointer || viewportWidth <= 640);
}

/**
 * Computes full-viewport-fill stage width/height, scale, optional 90deg fallback rotation,
 * and logical safe-area insets so the stage spans 100% edge-to-edge without blank margins
 * while HUD elements can still clear notches/home indicators via `stageSafeInsets`.
 */
export function computeStageMetrics(input: ComputeStageMetricsInput): StageMetrics {
  const viewportWidth = Math.max(1, input.viewportWidth);
  const viewportHeight = Math.max(1, input.viewportHeight);
  const safeInsets: SafeAreaInsets = {
    top: sanitizeInset(input.safeInsets?.top),
    right: sanitizeInset(input.safeInsets?.right),
    bottom: sanitizeInset(input.safeInsets?.bottom),
    left: sanitizeInset(input.safeInsets?.left),
  };

  const isPortraitViewport = shouldRotateStage(
    viewportWidth,
    viewportHeight,
    Boolean(input.isCoarsePointer),
  );
  const forceLandscape = Boolean(input.forceLandscape);
  const isPortraitBlocked = isPortraitViewport && !forceLandscape;
  const rotated = isPortraitViewport && forceLandscape;

  const availWidth = rotated ? viewportHeight : viewportWidth;
  const availHeight = rotated ? viewportWidth : viewportHeight;

  const scale = Math.max(
    0.1,
    Math.min(availWidth / MIN_STAGE_WIDTH, availHeight / BASE_STAGE_HEIGHT),
  );

  // Dynamically expand logical width/height to fill 100% of full viewport edge-to-edge
  const stageWidth = Math.max(MIN_STAGE_WIDTH, Math.round(availWidth / scale));
  const stageHeight = Math.max(BASE_STAGE_HEIGHT, Math.round(availHeight / scale));

  const stageSafeInsets: SafeAreaInsets = rotated
    ? {
        // Stage is rotated 90deg clockwise: stage-left -> device top, stage-top -> device right,
        // stage-right -> device bottom, stage-bottom -> device left.
        top: Math.round(safeInsets.right / scale),
        right: Math.round(safeInsets.bottom / scale),
        bottom: Math.round(safeInsets.left / scale),
        left: Math.round(safeInsets.top / scale),
      }
    : {
        top: Math.round(safeInsets.top / scale),
        right: Math.round(safeInsets.right / scale),
        bottom: Math.round(safeInsets.bottom / scale),
        left: Math.round(safeInsets.left / scale),
      };

  const centerOffsetX = 0;
  const centerOffsetY = 0;

  return {
    stageWidth,
    stageHeight,
    viewportWidth,
    viewportHeight,
    availWidth,
    availHeight,
    safeInsets,
    stageSafeInsets,
    scale,
    rotated,
    isPortraitViewport,
    isPortraitBlocked,
    centerOffsetX,
    centerOffsetY,
  };
}

/**
 * Inverse-transforms a real viewport pointer coordinate (clientX, clientY)
 * into logical stage coordinates, accounting for center translation,
 * optional 90deg clockwise rotation, dynamic stage size, and uniform scale.
 */
export function clientToStagePoint(
  clientX: number,
  clientY: number,
  stageEl: StageElementLike | RectLike | null,
  scale: number,
  rotated: boolean,
  stageWidth = STAGE_WIDTH,
  stageHeight = STAGE_HEIGHT,
): StagePoint {
  const safeScale = scale > 0 && Number.isFinite(scale) ? scale : 1;

  let cx = stageWidth / 2;
  let cy = stageHeight / 2;

  if (stageEl) {
    const rect =
      'getBoundingClientRect' in stageEl ? stageEl.getBoundingClientRect() : stageEl;
    cx = rect.left + rect.width / 2;
    cy = rect.top + rect.height / 2;
  }

  const dx = clientX - cx;
  const dy = clientY - cy;

  const localX = rotated ? dy / safeScale : dx / safeScale;
  const localY = rotated ? -dx / safeScale : dy / safeScale;

  return {
    x: stageWidth / 2 + localX,
    y: stageHeight / 2 + localY,
  };
}

/**
 * Forward-transforms a logical stage coordinate back to viewport client pixels.
 */
export function stageToClientPoint(
  stageX: number,
  stageY: number,
  stageEl: StageElementLike | RectLike | null,
  scale: number,
  rotated: boolean,
  stageWidth = STAGE_WIDTH,
  stageHeight = STAGE_HEIGHT,
): StagePoint {
  const safeScale = scale > 0 && Number.isFinite(scale) ? scale : 1;

  let cx = stageWidth / 2;
  let cy = stageHeight / 2;

  if (stageEl) {
    const rect =
      'getBoundingClientRect' in stageEl ? stageEl.getBoundingClientRect() : stageEl;
    cx = rect.left + rect.width / 2;
    cy = rect.top + rect.height / 2;
  }

  const localX = stageX - stageWidth / 2;
  const localY = stageY - stageHeight / 2;

  const dx = rotated ? -localY * safeScale : localX * safeScale;
  const dy = rotated ? localX * safeScale : localY * safeScale;

  return {
    x: cx + dx,
    y: cy + dy,
  };
}

/**
 * Resolves the topmost card index under a logical stage X coordinate,
 * accounting for right-over-left card overlap (zIndex = index + 1).
 */
export function resolveCardStripIndex(
  stageX: number,
  stripCenterX: number,
  count: number,
  cardWidth: number,
  visibleStep: number,
): number | null {
  if (count <= 0) return null;
  if (count === 1) return 0;
  const totalWidth = cardWidth + (count - 1) * visibleStep;
  const firstLeft = stripCenterX - totalWidth / 2;

  if (stageX <= firstLeft) return 0;
  if (stageX >= firstLeft + totalWidth) return count - 1;

  for (let i = count - 1; i >= 0; i -= 1) {
    const left = firstLeft + i * visibleStep;
    if (stageX >= left && stageX <= left + cardWidth) {
      return i;
    }
  }
  return null;
}
