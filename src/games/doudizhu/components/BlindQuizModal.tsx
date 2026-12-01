import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Brain, CheckCircle2, Coins, XCircle } from 'lucide-react';
import { StagePortal } from '../../../shared/stage';
import { useDoudizhuGameStore } from '../store/doudizhuGameStore';

export const BlindQuizModal: React.FC = () => {
  const quiz = useDoudizhuGameStore((s) => s.activeBlindQuiz);
  const feedback = useDoudizhuGameStore((s) => s.blindQuizFeedback);
  const answerBlindQuiz = useDoudizhuGameStore((s) => s.answerBlindQuiz);
  const dismissBlindQuiz = useDoudizhuGameStore((s) => s.dismissBlindQuiz);

  return (
    <StagePortal>
      <AnimatePresence>
        {quiz && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="max-h-[92%] w-full max-w-lg overflow-y-auto rounded-3xl border border-amber-300/60 bg-gradient-to-b from-emerald-950 via-[#07261b] to-[#041810] p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3.5 py-1 text-sm font-black text-amber-300">
                  <Brain className="h-4.5 w-4.5" /> 盲记抽测训练
                </span>
                <span className="inline-flex items-center gap-1 font-mono tabular-nums text-sm font-black text-amber-300">
                  <Coins className="h-4.5 w-4.5" /> 答对 +{quiz.rewardBeans} 金币
                </span>
              </div>

              <h3 className="mt-3 text-xl font-black text-amber-50">{quiz.prompt}</h3>
              <p className="mt-1 text-sm font-bold text-emerald-200/80">
                不包含你手中的牌，请回忆前面已经打出的牌张！
              </p>

              <div className="mt-4 grid grid-cols-2 gap-3">
                {quiz.options.map((opt) => {
                  const isSelected = feedback?.selected === opt;
                  const isCorrectOpt = opt === quiz.correctText;
                  let cls = 'border-white/15 bg-white/5 text-amber-100 hover:bg-white/10';
                  if (feedback) {
                    if (isCorrectOpt) {
                      cls = 'border-emerald-400 bg-emerald-500/25 text-emerald-200';
                    } else if (isSelected) {
                      cls = 'border-rose-400 bg-rose-500/25 text-rose-200';
                    } else {
                      cls = 'border-white/10 bg-white/5 text-slate-400 opacity-60';
                    }
                  }
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={Boolean(feedback)}
                      onClick={() => answerBlindQuiz(opt)}
                      className={`flex min-h-[48px] items-center justify-between rounded-2xl border px-4 py-3 text-base font-black transition cursor-pointer ${cls}`}
                    >
                      <span>{opt}</span>
                      {feedback && isCorrectOpt && <CheckCircle2 className="h-5 w-5 text-emerald-300" />}
                      {feedback && isSelected && !isCorrectOpt && (
                        <XCircle className="h-5 w-5 text-rose-300" />
                      )}
                    </button>
                  );
                })}
              </div>

              {feedback && (
                <div className="mt-4 space-y-3">
                  <div
                    className={`rounded-xl p-3 text-sm font-black ${
                      feedback.isCorrect
                        ? 'bg-emerald-500/20 text-emerald-200'
                        : 'bg-rose-500/20 text-rose-200'
                    }`}
                  >
                    {feedback.isCorrect
                      ? `记牌精准！已获得 +${quiz.rewardBeans} 通用金币奖励。`
                      : `记忆有偏差，正确答案是：${feedback.correctText}`}
                  </div>
                  <button
                    type="button"
                    onClick={dismissBlindQuiz}
                    className="game-btn-gold min-h-[46px] w-full rounded-xl py-2.5 text-base font-black cursor-pointer"
                  >
                    继续对局
                  </button>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </StagePortal>
  );
};
