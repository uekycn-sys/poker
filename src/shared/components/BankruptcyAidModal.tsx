import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Coins, Sparkles } from 'lucide-react';
import { usePlayerStore } from '../store/playerStore';
import { StagePortal } from '../stage';
import { ChipBurstOverlay } from './ChipAnimation';

export const BankruptcyAidModal: React.FC = () => {
  const pendingAidAnimation = usePlayerStore((s) => s.pendingAidAnimation);
  const lastAidGrant = usePlayerStore((s) => s.lastAidGrant);
  const chips = usePlayerStore((s) => s.chips);
  const dismissAidAnimation = usePlayerStore((s) => s.dismissAidAnimation);

  return (
    <StagePortal>
      <AnimatePresence>
        {pendingAidAnimation && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.85, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 320, damping: 22 }}
              className="relative max-h-[94%] w-full max-w-md overflow-y-auto rounded-3xl border border-amber-300/70 bg-gradient-to-b from-amber-950/95 via-emerald-950 to-emerald-950 p-6 text-center shadow-2xl"
            >
              <ChipBurstOverlay triggerKey={pendingAidAnimation} count={16} />

              <motion.div
                animate={{ rotate: [0, -8, 8, -5, 5, 0], scale: [1, 1.08, 1] }}
                transition={{ duration: 0.75 }}
                className="relative z-10 mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-300/60 bg-amber-400/20 text-amber-300 shadow-inner"
              >
                <Coins className="h-9 w-9" />
              </motion.div>

              <div className="relative z-10 mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3.5 py-1 text-sm font-black text-amber-300">
                <Sparkles className="h-4 w-4" /> 破产补助已到账
              </div>
              <h3 className="relative z-10 mt-2 text-2xl font-black text-amber-100">
                东山再起补给金
              </h3>
              <p className="relative z-10 mt-1.5 text-sm font-bold text-emerald-200/85">
                检测到您的通用筹码 / 欢乐豆不足 1,000，俱乐部已自动为您发放助战补给！
              </p>

              <div className="relative z-10 my-3.5 rounded-2xl border border-amber-400/30 bg-black/35 py-3">
                <div className="font-mono tabular-nums text-4xl font-black text-amber-300">
                  +{lastAidGrant.toLocaleString()}
                </div>
                <div className="mt-1 tabular-nums text-sm font-bold text-emerald-200/85">
                  当前通用资产：{chips.toLocaleString()}
                </div>
              </div>

              <button
                type="button"
                onClick={dismissAidAnimation}
                className="game-btn-gold relative z-10 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl py-2.5 text-base font-black cursor-pointer"
              >
                <CheckCircle2 className="h-5 w-5" /> 开心收下，继续征战
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </StagePortal>
  );
};
