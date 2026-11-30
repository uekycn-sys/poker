export const STAGE_WIDTH = 1280;
export const STAGE_HEIGHT = 720;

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
  scale: number;
  rotated: boolean;
  centerOffsetX: number;
  centerOffsetY: number;
}

export interface StagePoint {
  x: number;
  y: number;
}
