import React from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, CheckCircle2, Coins, Home, Play, Puzzle, Star } from 'lucide-react';
import { ENDGAME_PUZZLES } from '../engine';
import { GameStageShell } from '../../../shared/stage';
import { useDoudizhuProfileStore } from '../store/doudizhuProfileStore';
import { useDoudizhuGameStore } from '../store/doudizhuGameStore';
import { RoleBadge } from './RoleIcons';

interface PuzzleLobbyProps {
  onExitToLobby: () => void;
}

export const PuzzleLobby: React.FC<PuzzleLobbyProps> = ({ onExitToLobby }) => {
  const clearedPuzzles = useDoudizhuProfileStore((s) => s.clearedPuzzles);
  const returnToHub = useDoudizhuGameStore((s) => s.returnToHub);
  const startPuzzle = useDoudizhuGameStore((s) => s.startPuzzle);

  return (
    <GameStageShell theme="emerald">
      <div className="h-full w-full overflow-y-auto px-5 py-3">
        <div className="space-y-4">
          <header className="flex items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-black/35 px-4 py-3 backdrop-blur-md shadow-2xl">
            <div className="flex min-w-0 items-center gap-3 whitespace-nowrap">
              <button
                type="button"
                onClick={onExitToLobby}
                className="flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2 text-sm font-bold text-amber-200 hover:bg-amber-500/20 cursor-pointer"
              >
                <Home className="h-4 w-4" /> 棋牌大厅
              </button>
              <button
                type="button"
                onClick={returnToHub}
                className="flex shrink-0 items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-sm font-bold text-amber-100 hover:bg-white/10 cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" /> 斗地主专区
              </button>
              <div className="min-w-0">
                <h1 className="flex items-center gap-2 truncate text-xl font-black text-amber-50">
                  <Puzzle className="h-5 w-5 shrink-0 text-emerald-300" /> 残局大师训练营
                </h1>
              </div>
            </div>

            <div className="shrink-0 rounded-2xl border border-amber-300/35 bg-amber-400/15 px-4 py-2 font-mono tabular-nums text-sm font-black text-amber-200 whitespace-nowrap">
              通关进度：{clearedPuzzles.length} / {ENDGAME_PUZZLES.length}
            </div>
          </header>

          <div className="grid grid-cols-3 gap-3.5 pb-3">
            {ENDGAME_PUZZLES.map((puzzle, idx) => {
              const cleared = clearedPuzzles.includes(puzzle.id);
              return (
                <motion.div
                  key={puzzle.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.025 }}
                  className={`flex flex-col justify-between rounded-2xl border p-4 shadow-xl backdrop-blur ${
                    cleared
                      ? 'border-emerald-400/45 bg-emerald-950/80'
                      : 'border-amber-400/25 bg-black/35'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="shrink-0 rounded-lg bg-amber-400/20 px-2 py-0.5 font-mono tabular-nums text-xs font-black text-amber-300">
                          #{String(puzzle.number).padStart(2, '0')}
                        </span>
                        <h2 className="truncate text-base font-black text-amber-50">{puzzle.title}</h2>
                      </div>

                      {cleared ? (
                        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-emerald-300">
                          <CheckCircle2 className="h-4 w-4" /> 已通关
                        </span>
                      ) : (
                        <span className="inline-flex shrink-0 items-center gap-1 font-mono tabular-nums text-xs font-bold text-amber-300">
                          <Coins className="h-3.5 w-3.5" /> +{puzzle.rewardBeans}
                        </span>
                      )}
                    </div>

                    <div className="mt-2 flex items-center gap-2 text-xs">
                      <RoleBadge role={puzzle.landlordSeat === 0 ? 'landlord' : 'farmer'} size="sm" />
                      <span className="text-emerald-100/85">{puzzle.tag}</span>
                      <span className="ml-auto flex items-center gap-0.5 text-amber-300">
                        {Array.from({ length: 5 }).map((_, sIdx) => (
                          <Star
                            key={sIdx}
                            className={`h-3.5 w-3.5 ${
                              sIdx < puzzle.difficultyStars ? 'fill-amber-300' : 'opacity-25'
                            }`}
                          />
                        ))}
                      </span>
                    </div>

                    <p className="mt-2 text-xs leading-relaxed text-emerald-100/85">
                      {puzzle.description}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => startPuzzle(puzzle)}
                    className="mt-3.5 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 py-2.5 text-sm font-black text-emerald-950 shadow-lg transition hover:brightness-105 cursor-pointer"
                  >
                    <Play className="h-4 w-4 fill-current" /> {cleared ? '再次挑战' : '进入挑战'}
                  </button>
                </motion.div>
              );
            })}
          </div>
        </div>
      </div>
    </GameStageShell>
  );
};
