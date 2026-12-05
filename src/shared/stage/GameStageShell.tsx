import React, { useCallback } from 'react';
import { useStage } from './StageContext';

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
 * Dual-Layer Full-Viewport Landscape Stage Shell:
 * 1. Bottom Full-Bleed Layer: extends felt/ambient background under device safe areas.
 * 2. Top Logical Stage Layer: dynamically sized (stageWidth x stageHeight) to fill 100%
 *    of the safe viewport without lateral blank bars, uniformly scaled via GPU transform.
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
    stageWidth,
    stageHeight,
    scale,
    rotated,
    centerOffsetX,
    centerOffsetY,
    viewportWidth,
    viewportHeight,
    viewportOffsetLeft,
    viewportOffsetTop,
    safeInsets,
    stageSafeInsets,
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

  const isSimulated = Boolean(isDebugLayoutEnabled && simulation);
  const stageTransform = `translate(-50%, -50%) rotate(${rotated ? '90deg' : '0deg'}) scale(${scale})`;

  const stageContent = (
    <>
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 overflow-hidden ${BLEED_THEME_CLASSES[theme]}`}
      >
        {theme === 'holdem' && (
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_40%,rgba(253,230,138,0.08),transparent_70%)]" />
        )}
        {theme === 'doudizhu' && (
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,transparent_52%,rgba(0,0,0,0.4)_100%)]" />
        )}
        {bleedOverlay}
      </div>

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

      <div
        ref={stageElRef}
        data-stage-shell="true"
        data-stage-scale={scale.toFixed(4)}
        data-stage-rotated={rotated ? 'true' : 'false'}
        data-stage-width={stageWidth}
        data-stage-height={stageHeight}
        style={{
          position: 'absolute',
          left: `calc(50% + ${centerOffsetX}px)`,
          top: `calc(50% + ${centerOffsetY}px)`,
          width: `${stageWidth}px`,
          height: `${stageHeight}px`,
          transform: stageTransform,
          transformOrigin: 'center center',
          '--stage-safe-top': `${stageSafeInsets.top}px`,
          '--stage-safe-right': `${stageSafeInsets.right}px`,
          '--stage-safe-bottom': `${stageSafeInsets.bottom}px`,
          '--stage-safe-left': `${stageSafeInsets.left}px`,
        } as React.CSSProperties}
        className="relative overflow-hidden select-none"
      >
        <div
          className={`relative h-full w-full ${className} ${shake ? 'table-shake' : ''}`}
        >
          {children}
        </div>

        <div
          ref={handlePortalRef}
          id="stage-portal-root"
          className="pointer-events-none absolute inset-0 z-[60] [&>*]:pointer-events-auto"
        />

        {isDebugLayoutEnabled && showWireframe && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[100] border-2 border-cyan-400/80"
          >
            <div className="absolute inset-2 border border-dashed border-cyan-300/40" />
            <div className="absolute left-1/2 top-0 bottom-0 w-px bg-cyan-400/25" />
            <div className="absolute top-1/2 left-0 right-0 h-px bg-cyan-400/25" />
            <span className="absolute bottom-1 right-2 rounded bg-cyan-950/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-300">
              {stageWidth}×{stageHeight} FULL STAGE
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
    <div
      className="fixed z-10 overflow-hidden"
      style={{
        left: `${viewportOffsetLeft}px`,
        top: `${viewportOffsetTop}px`,
        width: `${viewportWidth}px`,
        height: `${viewportHeight}px`,
      }}
    >
      {stageContent}
    </div>
  );
};
