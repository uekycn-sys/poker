import React, { useState } from 'react';
import { Eye, EyeOff, Monitor, Smartphone, Tablet, X } from 'lucide-react';
import { useStage } from './StageContext';
import { StageSimulationPreset } from './types';

export const DEBUG_VIEWPORT_PRESETS: StageSimulationPreset[] = [
  {
    id: 'iphone-17e-land',
    label: 'iPhone 17e 横屏+刘海',
    viewportWidth: 874,
    viewportHeight: 402,
    safeInsets: { top: 0, right: 59, bottom: 21, left: 59 },
    isCoarsePointer: true,
  },
  {
    id: 'iphone-17e-portrait',
    label: 'iPhone 17e 竖屏',
    viewportWidth: 402,
    viewportHeight: 874,
    safeInsets: { top: 59, right: 0, bottom: 34, left: 0 },
    isCoarsePointer: true,
  },
  {
    id: 'iphone-se-landscape',
    label: 'iPhone SE 横屏',
    viewportWidth: 667,
    viewportHeight: 375,
    safeInsets: { top: 0, right: 0, bottom: 0, left: 0 },
    isCoarsePointer: true,
  },
  {
    id: 'ipad-4-3',
    label: 'iPad 4:3',
    viewportWidth: 1024,
    viewportHeight: 768,
    safeInsets: { top: 0, right: 0, bottom: 0, left: 0 },
    isCoarsePointer: true,
  },
  {
    id: 'macbook-13-short',
    label: 'MacBook 13" 短高',
    viewportWidth: 1280,
    viewportHeight: 680,
    safeInsets: { top: 0, right: 0, bottom: 0, left: 0 },
    isCoarsePointer: false,
  },
  {
    id: 'ultrawide-21-9',
    label: '21:9 超宽屏',
    viewportWidth: 2560,
    viewportHeight: 1080,
    safeInsets: { top: 0, right: 0, bottom: 0, left: 0 },
    isCoarsePointer: false,
  },
];

export const StageDebugOverlay: React.FC = () => {
  const {
    isDebugLayoutEnabled,
    stageWidth,
    stageHeight,
    viewportWidth,
    viewportHeight,
    availWidth,
    availHeight,
    scale,
    rotated,
    safeInsets,
    simulation,
    setSimulation,
    showWireframe,
    setShowWireframe,
  } = useStage();

  const [collapsed, setCollapsed] = useState(false);

  if (!isDebugLayoutEnabled) return null;

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        className="fixed left-3 top-3 z-[200] flex items-center gap-1.5 rounded-full border border-cyan-400/70 bg-slate-950/90 px-3 py-1.5 font-mono text-[11px] font-bold text-cyan-300 shadow-2xl backdrop-blur cursor-pointer"
      >
        <Monitor className="h-3.5 w-3.5" />
        <span>
          Stage {stageWidth}×{stageHeight} {scale.toFixed(2)}x {rotated ? 'R90' : '0°'}
        </span>
      </button>
    );
  }

  return (
    <div
      data-testid="stage-debug-overlay"
      className="fixed left-3 top-3 z-[200] max-w-[92vw] rounded-2xl border border-cyan-400/60 bg-slate-950/92 p-2.5 text-slate-100 shadow-[0_20px_50px_rgba(0,0,0,0.85)] backdrop-blur-md"
    >
      <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-1.5">
        <div className="flex items-center gap-2 font-mono text-[11px] font-bold text-cyan-300">
          <span>STAGE {stageWidth}×{stageHeight}</span>
          <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-cyan-200">
            scale {scale.toFixed(3)}
          </span>
          <span
            className={`rounded px-1.5 py-0.5 ${
              rotated ? 'bg-amber-500/25 text-amber-200' : 'bg-emerald-500/20 text-emerald-200'
            }`}
          >
            {rotated ? 'ROTATE 90°' : 'LANDSCAPE'}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowWireframe(!showWireframe)}
            title="切换安全区线框"
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold cursor-pointer ${
              showWireframe
                ? 'bg-cyan-500/30 text-cyan-200 border border-cyan-400/50'
                : 'bg-white/5 text-slate-400 border border-white/10'
            }`}
          >
            {showWireframe ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            <span>线框</span>
          </button>
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            aria-label="折叠布局调试器"
            className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[10px] text-slate-300">
        <span>
          visualViewport: <strong className="text-white">{viewportWidth}×{viewportHeight}</strong>
        </span>
        <span>
          avail: <strong className="text-emerald-300">{availWidth}×{availHeight}</strong>
        </span>
        <span>
          safe(T/R/B/L):{' '}
          <strong className="text-amber-300">
            {safeInsets.top}/{safeInsets.right}/{safeInsets.bottom}/{safeInsets.left}
          </strong>
        </span>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => setSimulation(null)}
          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold cursor-pointer ${
            simulation === null
              ? 'bg-cyan-400 text-slate-950'
              : 'bg-white/10 text-slate-200 hover:bg-white/15'
          }`}
        >
          <Monitor className="h-3 w-3" /> 真实视口
        </button>

        {DEBUG_VIEWPORT_PRESETS.map((preset) => {
          const active = simulation?.id === preset.id;
          const Icon =
            preset.viewportWidth <= 880
              ? Smartphone
              : preset.viewportWidth <= 1050
                ? Tablet
                : Monitor;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => setSimulation(preset)}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold cursor-pointer ${
                active
                  ? 'bg-cyan-400 text-slate-950'
                  : 'bg-white/10 text-slate-200 hover:bg-white/15'
              }`}
            >
              <Icon className="h-3 w-3" /> {preset.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};
