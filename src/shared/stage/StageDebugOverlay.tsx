import React, { useCallback, useEffect, useState } from 'react';
import { Crosshair, Eye, EyeOff, Monitor, Smartphone, Tablet, X } from 'lucide-react';
import { useStage } from './StageContext';
import { StageSimulationPreset } from './types';

export const DEBUG_VIEWPORT_PRESETS: StageSimulationPreset[] = [
  {
    id: 'iphone-17e-844',
    label: 'iPhone 17e 844×390',
    viewportWidth: 844,
    viewportHeight: 390,
    safeInsets: { top: 0, right: 47, bottom: 21, left: 47 },
    isCoarsePointer: true,
  },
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

interface HitAuditBox {
  label: string;
  left: number;
  top: number;
  width: number;
  height: number;
  ok: boolean;
  hitDesc: string;
}

function describeElement(el: Element | null): string {
  if (!el) return 'null';
  const tag = el.tagName.toLowerCase();
  const id = el.id ? `#${el.id}` : '';
  const cls =
    typeof el.className === 'string' && el.className.trim()
      ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}`
      : '';
  return `${tag}${id}${cls}`;
}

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
  const [showHitAudit, setShowHitAudit] = useState(false);
  const [hitBoxes, setHitBoxes] = useState<HitAuditBox[]>([]);

  const measureHitBoxes = useCallback(() => {
    if (typeof document === 'undefined') return;
    const buttons = Array.from(document.querySelectorAll<HTMLElement>('[data-hud-btn]'));
    const next: HitAuditBox[] = buttons.map((btn) => {
      const rect = btn.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const hit = document.elementFromPoint(cx, cy);
      const ok = Boolean(hit && (btn === hit || btn.contains(hit)));
      return {
        label: btn.dataset.hudBtn || btn.textContent?.trim() || 'btn',
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        ok,
        hitDesc: ok ? 'HIT' : describeElement(hit),
      };
    });
    setHitBoxes(next);
  }, []);

  useEffect(() => {
    if (!isDebugLayoutEnabled || !showHitAudit) {
      setHitBoxes([]);
      return;
    }
    measureHitBoxes();
    const timer = window.setInterval(measureHitBoxes, 500);
    window.addEventListener('resize', measureHitBoxes);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('resize', measureHitBoxes);
    };
  }, [isDebugLayoutEnabled, showHitAudit, measureHitBoxes, scale, rotated, stageWidth, stageHeight]);

  if (!isDebugLayoutEnabled) return null;

  return (
    <>
      {showHitAudit && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[190] overflow-hidden"
        >
          {hitBoxes.map((box, idx) => (
            <div
              key={`${box.label}-${idx}`}
              style={{
                left: box.left,
                top: box.top,
                width: box.width,
                height: box.height,
              }}
              className={`absolute border-2 ${
                box.ok ? 'border-emerald-400 bg-emerald-400/15' : 'border-rose-500 bg-rose-500/25'
              }`}
            >
              <span
                className={`absolute -bottom-4 left-0 whitespace-nowrap rounded px-1 font-mono text-[9px] font-bold ${
                  box.ok ? 'bg-emerald-950/90 text-emerald-200' : 'bg-rose-950/95 text-rose-200'
                }`}
              >
                {box.label} {Math.round(box.width)}×{Math.round(box.height)} · {box.hitDesc}
              </span>
            </div>
          ))}
        </div>
      )}

      {collapsed ? (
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
      ) : (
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
                onClick={() => setShowHitAudit(!showHitAudit)}
                title="高亮顶部按钮 getBoundingClientRect 与 elementFromPoint 命中检测"
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold cursor-pointer ${
                  showHitAudit
                    ? 'bg-emerald-500/30 text-emerald-200 border border-emerald-400/50'
                    : 'bg-white/5 text-slate-400 border border-white/10'
                }`}
              >
                <Crosshair className="h-3 w-3" />
                <span>热区自检</span>
              </button>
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
      )}
    </>
  );
};
