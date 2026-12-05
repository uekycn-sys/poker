import { describe, expect, it } from 'vitest';
import {
  clientToStagePoint,
  computeStageMetrics,
  resolveCardStripIndex,
  shouldRotateStage,
  stageToClientPoint,
} from './coordinates';
import { BASE_STAGE_HEIGHT, MIN_STAGE_WIDTH, STAGE_HEIGHT, STAGE_WIDTH } from './types';

describe('Virtual Stage Engine coordinates & metrics', () => {
  describe('shouldRotateStage', () => {
    it('detects narrow portrait viewports and coarse-pointer portrait phones', () => {
      expect(shouldRotateStage(375, 667, true)).toBe(true);
      expect(shouldRotateStage(402, 874, true)).toBe(true);
      expect(shouldRotateStage(390, 844, false)).toBe(true);
    });

    it('returns false for landscape or tablet 4:3 portrait viewports with fine pointer', () => {
      expect(shouldRotateStage(874, 402, true)).toBe(false);
      expect(shouldRotateStage(1440, 900, false)).toBe(false);
      expect(shouldRotateStage(768, 1024, false)).toBe(false);
    });
  });

  describe('computeStageMetrics across device viewports', () => {
    it('blocks portrait mobile by default and supports forced rotation fallback', () => {
      const blocked = computeStageMetrics({
        viewportWidth: 402,
        viewportHeight: 874,
        isCoarsePointer: true,
      });
      expect(blocked.isPortraitViewport).toBe(true);
      expect(blocked.isPortraitBlocked).toBe(true);
      expect(blocked.rotated).toBe(false);

      const forced = computeStageMetrics({
        viewportWidth: 402,
        viewportHeight: 874,
        safeInsets: { top: 59, right: 0, bottom: 34, left: 0 },
        isCoarsePointer: true,
        forceLandscape: true,
      });
      expect(forced.isPortraitViewport).toBe(true);
      expect(forced.isPortraitBlocked).toBe(false);
      expect(forced.rotated).toBe(true);
      expect(forced.availWidth).toBe(874);
      expect(forced.availHeight).toBe(402);
      expect(forced.scale).toBeCloseTo(
        Math.min(874 / MIN_STAGE_WIDTH, 402 / BASE_STAGE_HEIGHT),
        6,
      );
      expect(forced.stageSafeInsets).toEqual({
        top: 0,
        right: Math.round(34 / forced.scale),
        bottom: 0,
        left: Math.round(59 / forced.scale),
      });
    });

    it('fills 100% of full viewport on notched iPhone 17e landscape with zero blank side/bottom margins', () => {
      const m = computeStageMetrics({
        viewportWidth: 874,
        viewportHeight: 402,
        safeInsets: { top: 0, right: 59, bottom: 21, left: 59 },
        isCoarsePointer: true,
      });
      expect(m.rotated).toBe(false);
      expect(m.isPortraitBlocked).toBe(false);
      expect(m.availWidth).toBe(874);
      expect(m.availHeight).toBe(402);
      expect(m.centerOffsetX).toBe(0);
      expect(m.centerOffsetY).toBe(0);
      expect(m.stageWidth * m.scale).toBeCloseTo(874, 0);
      expect(m.stageHeight * m.scale).toBeCloseTo(402, 0);
      expect(m.stageWidth).toBeGreaterThanOrEqual(MIN_STAGE_WIDTH);
      expect(m.stageHeight).toBeGreaterThanOrEqual(BASE_STAGE_HEIGHT);
      expect(m.stageSafeInsets).toEqual({
        top: 0,
        right: Math.round(59 / m.scale),
        bottom: Math.round(21 / m.scale),
        left: Math.round(59 / m.scale),
      });
    });

    it('fills iPad 4:3 (1024x768) cleanly without vertical letterbox voids', () => {
      const m = computeStageMetrics({ viewportWidth: 1024, viewportHeight: 768 });
      expect(m.rotated).toBe(false);
      expect(m.scale).toBeCloseTo(1024 / MIN_STAGE_WIDTH, 6);
      expect(m.stageWidth * m.scale).toBeCloseTo(1024, 0);
      expect(m.stageHeight * m.scale).toBeCloseTo(768, 0);
    });

    it('fills 21:9 ultrawide (2560x1080) cleanly edge-to-edge without lateral blank space', () => {
      const m = computeStageMetrics({ viewportWidth: 2560, viewportHeight: 1080 });
      expect(m.rotated).toBe(false);
      expect(m.scale).toBeCloseTo(1080 / BASE_STAGE_HEIGHT, 6);
      expect(Math.abs(m.stageWidth * m.scale - 2560)).toBeLessThanOrEqual(m.scale);
      expect(m.stageHeight).toBe(BASE_STAGE_HEIGHT);
    });
  });

  describe('clientToStagePoint / stageToClientPoint inverse transform', () => {
    it.each([
      { scale: 0.35, rotated: false, w: 1260, h: 540 },
      { scale: 1, rotated: false, w: STAGE_WIDTH, h: STAGE_HEIGHT },
      { scale: 1.4, rotated: false, w: 1470, h: 540 },
      { scale: 0.55, rotated: true, w: 1120, h: 540 },
      { scale: 0.9, rotated: true, w: STAGE_WIDTH, h: STAGE_HEIGHT },
    ])(
      'round-trips logical stage coordinates when scale=$scale rotated=$rotated size=$w x $h',
      ({ scale, rotated, w, h }) => {
      const stageRect = {
        left: 120,
        top: 60,
        width: (rotated ? h : w) * scale,
        height: (rotated ? w : h) * scale,
      };

      const samples = [
        { x: 0, y: 0 },
        { x: w / 2, y: h / 2 },
        { x: 180, y: 460 },
        { x: w - 120, y: 90 },
        { x: w, y: h },
      ];

      for (const pt of samples) {
        const client = stageToClientPoint(pt.x, pt.y, stageRect, scale, rotated, w, h);
        const restored = clientToStagePoint(client.x, client.y, stageRect, scale, rotated, w, h);
        expect(restored.x).toBeCloseTo(pt.x, 5);
        expect(restored.y).toBeCloseTo(pt.y, 5);
      }
    });
  });

  describe('resolveCardStripIndex', () => {
    it('handles empty and single-card strips', () => {
      expect(resolveCardStripIndex(480, 480, 0, 114, 66)).toBeNull();
      expect(resolveCardStripIndex(200, 480, 1, 114, 66)).toBe(0);
    });

    it('respects right-over-left card overlap priority and boundary clamping', () => {
      expect(resolveCardStripIndex(300, 480, 3, 114, 66)).toBe(0);
      expect(resolveCardStripIndex(380, 480, 3, 114, 66)).toBe(0);
      expect(resolveCardStripIndex(450, 480, 3, 114, 66)).toBe(1);
      expect(resolveCardStripIndex(530, 480, 3, 114, 66)).toBe(2);
      expect(resolveCardStripIndex(760, 480, 3, 114, 66)).toBe(2);
    });
  });
});
