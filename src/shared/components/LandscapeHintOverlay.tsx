import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Maximize2, RotateCw, Smartphone, X } from 'lucide-react';
import { useStage } from '../stage';
import {
  enterFullscreenWithLandscape,
  isFullscreenSupported,
  useFullscreen,
} from './FullscreenButton';

export const LandscapeHintOverlay: React.FC = () => {
  const { isPortraitBlocked, rotated, setForceLandscape } = useStage();
  const { isFullscreen } = useFullscreen();
  const [dismissedHint, setDismissedHint] = useState<boolean>(false);

  const showFullscreenHint = rotated && isFullscreenSupported() && !isFullscreen && !dismissedHint;

  return (
    <>
      {/* Pure Landscape-Only Guard on Portrait Mobile */}
      <AnimatePresence>
        {isPortraitBlocked && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="请横屏使用"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="casino-room-bg safe-area-pad fixed inset-0 z-[120] flex flex-col items-center justify-center px-6 text-center"
          >
            <div className="hud-glass flex max-w-sm flex-col items-center rounded-3xl px-7 py-8 shadow-2xl">
              <motion.div
                animate={{ rotate: [0, 90, 90, 0] }}
                transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
                className="flex h-20 w-20 items-center justify-center rounded-2xl border border-amber-300/45 bg-amber-400/15 text-amber-300 shadow-inner"
              >
                <Smartphone className="h-10 w-10" />
              </motion.div>

              <h2 className="gold-foil-text mt-5 text-2xl font-black tracking-wide">
                请旋转手机至横屏
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-emerald-100/85">
                本游戏仅支持横屏展示。横置手机后将自动隐藏顶部系统状态栏，呈现完整大牌面与清晰字号。
              </p>

              {isFullscreenSupported() && (
                <button
                  type="button"
                  onClick={() => void enterFullscreenWithLandscape()}
                  className="game-btn-gold mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3 text-base font-black cursor-pointer"
                >
                  <Maximize2 className="h-4 w-4" /> 一键全屏横屏
                </button>
              )}

              <button
                type="button"
                onClick={() => setForceLandscape(true)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-bold text-amber-200/85 transition hover:bg-white/10 cursor-pointer"
              >
                <RotateCw className="h-3.5 w-3.5" /> 已锁定竖屏？点击强制旋转画面
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Optional Native Fullscreen Pill when forced into rotated view */}
      <AnimatePresence>
        {showFullscreenHint && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed right-3 bottom-3 z-[60] flex items-center gap-1.5"
          >
            <button
              type="button"
              onClick={() => {
                void enterFullscreenWithLandscape();
                setDismissedHint(true);
              }}
              className="game-btn-gold inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-black shadow-2xl cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" /> 原生全屏横屏
            </button>
            <button
              type="button"
              onClick={() => setDismissedHint(true)}
              aria-label="关闭全屏横屏提示"
              className="hud-glass rounded-full p-1.5 text-amber-200 hover:bg-white/15 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
