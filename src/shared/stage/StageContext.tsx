import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  STAGE_HEIGHT,
  STAGE_WIDTH,
  SafeAreaInsets,
  StageMetrics,
  StageSimulationPreset,
} from './types';
import {
  ZERO_SAFE_INSETS,
  computeStageMetrics,
} from './coordinates';

export interface StageContextValue extends StageMetrics {
  stageElRef: React.RefObject<HTMLDivElement | null>;
  portalContainer: HTMLElement | null;
  registerPortalContainer: (el: HTMLElement | null) => void;
  viewportOffsetLeft: number;
  viewportOffsetTop: number;
  simulation: StageSimulationPreset | null;
  setSimulation: (preset: StageSimulationPreset | null) => void;
  showWireframe: boolean;
  setShowWireframe: (show: boolean) => void;
  isDebugLayoutEnabled: boolean;
  forceLandscape: boolean;
  setForceLandscape: (force: boolean) => void;
}

const DEFAULT_METRICS: StageMetrics = computeStageMetrics({
  viewportWidth: 1280,
  viewportHeight: 720,
  safeInsets: ZERO_SAFE_INSETS,
  isCoarsePointer: false,
});

const StageContext = createContext<StageContextValue>({
  ...DEFAULT_METRICS,
  stageElRef: { current: null },
  portalContainer: null,
  registerPortalContainer: () => {},
  viewportOffsetLeft: 0,
  viewportOffsetTop: 0,
  simulation: null,
  setSimulation: () => {},
  showWireframe: false,
  setShowWireframe: () => {},
  isDebugLayoutEnabled: false,
  forceLandscape: false,
  setForceLandscape: () => {},
});

function checkDebugLayoutQuery(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('debug') === 'layout';
  } catch {
    return false;
  }
}

function readLiveViewportRect(): {
  width: number;
  height: number;
  offsetLeft: number;
  offsetTop: number;
} {
  if (typeof window === 'undefined') {
    return { width: STAGE_WIDTH, height: STAGE_HEIGHT, offsetLeft: 0, offsetTop: 0 };
  }
  const vv = window.visualViewport;
  const width = Math.round(vv?.width ?? window.innerWidth ?? STAGE_WIDTH);
  const height = Math.round(vv?.height ?? window.innerHeight ?? STAGE_HEIGHT);
  const offsetLeft = Math.round(vv?.offsetLeft ?? 0);
  const offsetTop = Math.round(vv?.offsetTop ?? 0);
  return {
    width: Math.max(1, width),
    height: Math.max(1, height),
    offsetLeft,
    offsetTop,
  };
}

function readIsCoarsePointer(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
}

function parsePx(val: string | null | undefined): number {
  if (!val) return 0;
  const parsed = Number.parseFloat(val);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export const StageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isDebugLayoutEnabled = useMemo(() => checkDebugLayoutQuery(), []);
  const stageElRef = useRef<HTMLDivElement | null>(null);
  const safeProbeRef = useRef<HTMLDivElement | null>(null);

  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
  const [simulation, setSimulation] = useState<StageSimulationPreset | null>(null);
  const [showWireframe, setShowWireframe] = useState<boolean>(() => checkDebugLayoutQuery());
  const [forceLandscape, setForceLandscape] = useState<boolean>(false);

  const [liveSnapshot, setLiveSnapshot] = useState<{
    width: number;
    height: number;
    offsetLeft: number;
    offsetTop: number;
    safeInsets: SafeAreaInsets;
    isCoarsePointer: boolean;
  }>(() => ({
    ...readLiveViewportRect(),
    safeInsets: ZERO_SAFE_INSETS,
    isCoarsePointer: readIsCoarsePointer(),
  }));

  const registerPortalContainer = useCallback((el: HTMLElement | null) => {
    setPortalContainer((prev) => (prev === el ? prev : el));
  }, []);

  useEffect(() => {
    const readSafeInsetsFromProbe = (): SafeAreaInsets => {
      const probe = safeProbeRef.current;
      if (!probe || typeof window === 'undefined') return ZERO_SAFE_INSETS;
      const cs = window.getComputedStyle(probe);
      return {
        top: parsePx(cs.paddingTop),
        right: parsePx(cs.paddingRight),
        bottom: parsePx(cs.paddingBottom),
        left: parsePx(cs.paddingLeft),
      };
    };

    const measure = () => {
      const rect = readLiveViewportRect();
      const safeInsets = readSafeInsetsFromProbe();
      const isCoarsePointer = readIsCoarsePointer();

      setLiveSnapshot((prev) => {
        if (
          prev.width === rect.width &&
          prev.height === rect.height &&
          prev.offsetLeft === rect.offsetLeft &&
          prev.offsetTop === rect.offsetTop &&
          prev.isCoarsePointer === isCoarsePointer &&
          prev.safeInsets.top === safeInsets.top &&
          prev.safeInsets.right === safeInsets.right &&
          prev.safeInsets.bottom === safeInsets.bottom &&
          prev.safeInsets.left === safeInsets.left
        ) {
          return prev;
        }
        return {
          width: rect.width,
          height: rect.height,
          offsetLeft: rect.offsetLeft,
          offsetTop: rect.offsetTop,
          safeInsets,
          isCoarsePointer,
        };
      });
    };

    measure();

    const pendingTimers: number[] = [];
    const scheduleSettleMeasure = () => {
      measure();
      pendingTimers.push(window.setTimeout(measure, 100));
      pendingTimers.push(window.setTimeout(measure, 280));
    };

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && typeof document !== 'undefined') {
      ro = new ResizeObserver(() => measure());
      ro.observe(document.documentElement);
    }

    const vv = window.visualViewport;
    window.addEventListener('resize', scheduleSettleMeasure);
    window.addEventListener('orientationchange', scheduleSettleMeasure);
    window.addEventListener('pageshow', scheduleSettleMeasure);
    vv?.addEventListener('resize', measure);
    vv?.addEventListener('scroll', measure);

    return () => {
      ro?.disconnect();
      for (const id of pendingTimers) {
        window.clearTimeout(id);
      }
      window.removeEventListener('resize', scheduleSettleMeasure);
      window.removeEventListener('orientationchange', scheduleSettleMeasure);
      window.removeEventListener('pageshow', scheduleSettleMeasure);
      vv?.removeEventListener('resize', measure);
      vv?.removeEventListener('scroll', measure);
    };
  }, []);

  const metrics = useMemo(() => {
    if (simulation) {
      return computeStageMetrics({
        viewportWidth: simulation.viewportWidth,
        viewportHeight: simulation.viewportHeight,
        safeInsets: simulation.safeInsets,
        isCoarsePointer: simulation.isCoarsePointer,
        forceLandscape,
      });
    }
    return computeStageMetrics({
      viewportWidth: liveSnapshot.width,
      viewportHeight: liveSnapshot.height,
      safeInsets: liveSnapshot.safeInsets,
      isCoarsePointer: liveSnapshot.isCoarsePointer,
      forceLandscape,
    });
  }, [liveSnapshot, simulation, forceLandscape]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const { style, dataset } = document.documentElement;
    style.setProperty('--stage-scale', metrics.scale.toFixed(6));
    style.setProperty('--stage-rotated', metrics.rotated ? '1' : '0');
    style.setProperty('--stage-w', `${metrics.stageWidth}px`);
    style.setProperty('--stage-h', `${metrics.stageHeight}px`);
    style.setProperty('--stage-safe-top', `${metrics.stageSafeInsets.top}px`);
    style.setProperty('--stage-safe-right', `${metrics.stageSafeInsets.right}px`);
    style.setProperty('--stage-safe-bottom', `${metrics.stageSafeInsets.bottom}px`);
    style.setProperty('--stage-safe-left', `${metrics.stageSafeInsets.left}px`);
    if (metrics.rotated) {
      dataset.stageRotated = 'true';
    } else {
      delete dataset.stageRotated;
    }
  }, [
    metrics.scale,
    metrics.rotated,
    metrics.stageWidth,
    metrics.stageHeight,
    metrics.stageSafeInsets.top,
    metrics.stageSafeInsets.right,
    metrics.stageSafeInsets.bottom,
    metrics.stageSafeInsets.left,
  ]);

  const contextValue = useMemo<StageContextValue>(
    () => ({
      ...metrics,
      stageElRef,
      portalContainer,
      registerPortalContainer,
      viewportOffsetLeft: simulation ? 0 : liveSnapshot.offsetLeft,
      viewportOffsetTop: simulation ? 0 : liveSnapshot.offsetTop,
      simulation,
      setSimulation,
      showWireframe,
      setShowWireframe,
      isDebugLayoutEnabled,
      forceLandscape,
      setForceLandscape,
    }),
    [
      metrics,
      portalContainer,
      registerPortalContainer,
      liveSnapshot.offsetLeft,
      liveSnapshot.offsetTop,
      simulation,
      showWireframe,
      isDebugLayoutEnabled,
      forceLandscape,
    ],
  );

  return (
    <StageContext.Provider value={contextValue}>
      <div
        ref={safeProbeRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 -z-50 h-0 w-0 overflow-hidden opacity-0"
        style={{
          paddingTop: 'env(safe-area-inset-top, 0px)',
          paddingRight: 'env(safe-area-inset-right, 0px)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          paddingLeft: 'env(safe-area-inset-left, 0px)',
        }}
      />
      {children}
    </StageContext.Provider>
  );
};

export function useStage(): StageContextValue {
  return useContext(StageContext);
}
