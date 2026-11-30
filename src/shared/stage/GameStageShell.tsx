import React, { useCallback } from 'react';
import { useStage } from './StageContext';
import { STAGE_HEIGHT, STAGE_WIDTH } from './types';

export type StageTheme = 'doudizhu' | 'holdem' | 'emerald';

interface GameStageShellProps {
  theme?: StageTheme;
  shake?: boolean;
  children: React.ReactNode;
  bleedOverlay?: React.ReactNode;
  className?: string;
}

const BLEED_THEME_CLASSES: Record<StageTheme, string> = {
  doudizhu: 'doudizhu-stage-bg',
  holdem: 'casino-room-bg',
  emerald: 'felt-table',
};

/**
 * Dual-Layer Bleed-Contain Virtual Stage Shell:
 * 1. Bottom Full-Bleed Layer: fills the entire viewport (zero black bars on 21:9 or 4:3).
 * 2. Top Logical Stage Layer: fixed 1280x720 coordinate space, uniformly scaled and rotated
 *    via a single GPU-composited transform matrix, plus an embedded #stage-portal-root.
 */
export const GameStageShell: React.FC<GameStageShellProps> = ({
  theme = 'emerald',
  shake = false,
  children,
  bleedOverlay,
  className = '',
}) => {
  const {
    stageElRef,
    registerPortalContainer,
    scale,
    rotated,
    centerOffsetX,
    centerOffsetY,
    viewportWidth,
    viewportHeight,
    safeInsets,
    simulation,
    showWireframe,
    isDebugLayoutEnabled,
  } = useStage();

  const handlePortalRef = useCallback(
    (node: HTMLDivElement | null) => {
      registerPortalContainer(node);
    },
    [registerPortalContainer],
  );

  // When simulating a device preset in ?debug=layout, frame the simulated viewport cleanly
  const isSimulated = Boolean(isDebugLayoutEnabled && simulation);

  const stageTransform = `translate3d(-50%, -50%, 0) rotate(${rotated ? '90deg' : '0deg'}) scale(${scale})`;

  const stageContent = (
    <>
      {/* Layer 1: Full-Bleed Felt & Ambient Vignette Layer (Zero Black Bars) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 overflow-hidden ${BLEED_THEME_CLASSES[theme]}`}
      >
        {theme === 'holdem' && (
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_55%_45%_at_50%_38%,rgba(253,230,138,0.08),transparent_70%)]" />
        )}
        {theme === 'doudizhu' && (
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,transparent_48%,rgba(0,0,0,0.42)_100%)]" />
        )}
        {bleedOverlay}
      </div>

      {/* Simulated Safe-Area Notch Indicators (debug=layout only) */}
      {isSimulated && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 border border-dashed border-amber-400/50"
          style={{
            borderTopWidth: safeInsets.top,
            borderRightWidth: safeInsets.right,
            borderBottomWidth: safeInsets.bottom,
            borderLeftWidth: safeInsets.left,
            borderColor: 'rgba(245, 158, 11, 0.22)',
          }}
        />
      )}

      {/* Layer 2: Fixed 1280x720 Logical Safe Stage */}
      <div
        ref={stageElRef}
        data-stage-shell="true"
        data-stage-scale={scale.toFixed(4)}
        data-stage-rotated={rotated ? 'true' : 'false'}
        style={{
          position: 'absolute',
          left: `calc(50% + ${centerOffsetX}px)`,
          top: `calc(50% + ${centerOffsetY}px)`,
          width: `${STAGE_WIDTH}px`,
          height: `${STAGE_HEIGHT}px`,
          transform: stageTransform,
          transformOrigin: 'center center',
          willChange: 'transform',
        }}
        className={`relative overflow-hidden select-none ${shake ? 'table-shake' : ''} ${className}`}
      >
        {children}

        {/* Stage Portal Root: all table modals mount here inside the 1280x720 coordinate system */}
        <div
          ref={handlePortalRef}
          id="stage-portal-root"
          className="pointer-events-none absolute inset-0 z-50 [&>*]:pointer-events-auto"
        />

        {/* 1280x720 Safe-Zone Wireframe Overlay (?debug=layout) */}
        {isDebugLayoutEnabled && showWireframe && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[100] border-2 border-cyan-400/80"
          >
            <div className="absolute inset-3 border border-dashed border-cyan-300/40" />
            <div className="absolute left-1/2 top-0 bottom-0 w-px bg-cyan-400/25" />
            <div className="absolute top-1/2 left-0 right-0 h-px bg-cyan-400/25" />
            <span className="absolute bottom-1 right-2 rounded bg-cyan-950/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-300">
              1280×720 SAFE STAGE
            </span>
          </div>
        )}
      </div>
    </>
  );

  if (isSimulated) {
    return (
      <div className="fixed inset-0 z-10 flex items-center justify-center overflow-auto bg-neutral-950 p-4">
        <div
          className="relative shrink-0 overflow-hidden rounded-2xl border-2 border-cyan-400/60 shadow-[0_0_80px_rgba(34,211,238,0.2)]"
          style={{
            width: `${viewportWidth}px`,
            height: `${viewportHeight}px`,
          }}
        >
          {stageContent}
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-10 overflow-hidden">
      {stageContent}
    </div>
  );
};
