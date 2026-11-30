import { describe, expect, it } from 'vitest';
import {
  clientToStagePoint,
  computeStageMetrics,
  resolveCardStripIndex,
  shouldRotateStage,
  stageToClientPoint,
} from './coordinates';
import { STAGE_HEIGHT, STAGE_WIDTH } from './types';

describe('Virtual Stage Engine coordinates & metrics', () => {
  describe('shouldRotateStage', () => {
    it('rotates narrow portrait viewports and coarse-pointer portrait phones', () => {
      expect(shouldRotateStage(375, 667, true)).toBe(true);
      expect(shouldRotateStage(390, 844, false)).toBe(true);
    });

    it('does not rotate landscape or tablet 4:3 portrait viewports with fine pointer', () => {
      expect(shouldRotateStage(667, 375, true)).toBe(false);
      expect(shouldRotateStage(1440, 900, false)).toBe(false);
      expect(shouldRotateStage(768, 1024, false)).toBe(false);
    });
  });

  describe('computeStageMetrics across device viewports', () => {
    it('fits 1280x720 into iPhone SE portrait via 90deg rotation', () => {
      const m = computeStageMetrics({
        viewportWidth: 375,
        viewportHeight: 667,
        isCoarsePointer: true,
      });
      expect(m.rotated).toBe(true);
      expect(m.availWidth).toBe(667);
      expect(m.availHeight).toBe(375);
      expect(m.scale).toBeCloseTo(Math.min(667 / STAGE_WIDTH, 375 / STAGE_HEIGHT), 6);
    });

    it('subtracts asymmetric safe-area insets and shifts center offset on notched iPhone 15 Pro landscape', () => {
      const m = computeStageMetrics({
        viewportWidth: 852,
        viewportHeight: 393,
        safeInsets: { top: 0, right: 59, bottom: 21, left: 47 },
        isCoarsePointer: true,
      });
      expect(m.rotated).toBe(false);
      expect(m.availWidth).toBe(852 - 47 - 59);
      expect(m.availHeight).toBe(393 - 21);
      expect(m.centerOffsetX).toBe((47 - 59) / 2);
      expect(m.centerOffsetY).toBe((0 - 21) / 2);
      expect(m.scale).toBeCloseTo(Math.min(m.availWidth / STAGE_WIDTH, m.availHeight / STAGE_HEIGHT), 6);
    });

    it('fits iPad 4:3 (1024x768) cleanly by width', () => {
      const m = computeStageMetrics({ viewportWidth: 1024, viewportHeight: 768 });
      expect(m.rotated).toBe(false);
      expect(m.scale).toBeCloseTo(1024 / 1280, 6);
    });

    it('fits MacBook 13" short window (1280x680) cleanly by height', () => {
      const m = computeStageMetrics({ viewportWidth: 1280, viewportHeight: 680 });
      expect(m.rotated).toBe(false);
      expect(m.scale).toBeCloseTo(680 / 720, 6);
    });

    it('fits 21:9 ultrawide (1920x810) cleanly by height without clipping', () => {
      const m = computeStageMetrics({ viewportWidth: 1920, viewportHeight: 810 });
      expect(m.rotated).toBe(false);
      expect(m.scale).toBeCloseTo(810 / 720, 6);
    });
  });

  describe('clientToStagePoint / stageToClientPoint inverse transform', () => {
    it.each([
      { scale: 0.35, rotated: false },
      { scale: 1, rotated: false },
      { scale: 1.4, rotated: false },
      { scale: 0.45, rotated: true },
      { scale: 0.9, rotated: true },
    ])('round-trips logical stage coordinates when scale=$scale rotated=$rotated', ({ scale, rotated }) => {
      const stageRect = {
        left: 120,
        top: 60,
        width: (rotated ? STAGE_HEIGHT : STAGE_WIDTH) * scale,
        height: (rotated ? STAGE_WIDTH : STAGE_HEIGHT) * scale,
      };

      const samples = [
        { x: 0, y: 0 },
        { x: 640, y: 360 },
        { x: 180, y: 615 },
        { x: 1120, y: 90 },
        { x: 1280, y: 720 },
      ];

      for (const pt of samples) {
        const client = stageToClientPoint(pt.x, pt.y, stageRect, scale, rotated);
        const restored = clientToStagePoint(client.x, client.y, stageRect, scale, rotated);
        expect(restored.x).toBeCloseTo(pt.x, 5);
        expect(restored.y).toBeCloseTo(pt.y, 5);
      }
    });
  });

  describe('resolveCardStripIndex', () => {
    it('handles empty and single-card strips', () => {
      expect(resolveCardStripIndex(640, 640, 0, 90, 52)).toBeNull();
      expect(resolveCardStripIndex(200, 640, 1, 90, 52)).toBe(0);
    });

    it('respects right-over-left card overlap priority and boundary clamping', () => {
      // 3 cards, center=640, cardWidth=90, visibleStep=52 => totalWidth = 90 + 2*52 = 194
      // firstLeft = 640 - 97 = 543
      // card 0: [543, 633], card 1: [595, 685], card 2: [647, 737]
      expect(resolveCardStripIndex(400, 640, 3, 90, 52)).toBe(0);
      expect(resolveCardStripIndex(560, 640, 3, 90, 52)).toBe(0);
      expect(resolveCardStripIndex(610, 640, 3, 90, 52)).toBe(1); // overlaps 0 & 1 -> topmost is 1
      expect(resolveCardStripIndex(660, 640, 3, 90, 52)).toBe(2); // overlaps 1 & 2 -> topmost is 2
      expect(resolveCardStripIndex(900, 640, 3, 90, 52)).toBe(2);
    });
  });
});
