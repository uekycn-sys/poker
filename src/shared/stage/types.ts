export const MIN_STAGE_WIDTH = 960;
export const BASE_STAGE_HEIGHT = 540;

export const STAGE_WIDTH = MIN_STAGE_WIDTH;
export const STAGE_HEIGHT = BASE_STAGE_HEIGHT;

export interface SafeAreaInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface StageSimulationPreset {
  id: string;
  label: string;
  viewportWidth: number;
  viewportHeight: number;
  safeInsets: SafeAreaInsets;
  isCoarsePointer: boolean;
}

export interface StageMetrics {
  stageWidth: number;
  stageHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  availWidth: number;
  availHeight: number;
  safeInsets: SafeAreaInsets;
  stageSafeInsets: SafeAreaInsets;
  scale: number;
  rotated: boolean;
  isPortraitViewport: boolean;
  isPortraitBlocked: boolean;
  centerOffsetX: number;
  centerOffsetY: number;
}

export interface StagePoint {
  x: number;
  y: number;
}
