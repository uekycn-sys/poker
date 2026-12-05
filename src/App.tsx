import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import {
  BankruptcyAidModal,
  LandscapeHintOverlay,
  StageProvider,
  soundEngine,
  speechEngine,
  usePlayerStore,
} from './shared';
import { GameLaunchOptions, getGameById } from './games';
import { Lobby } from './pages/Lobby';

const LazyStageDebugOverlay = lazy(() =>
  import('./shared/stage/StageDebugOverlay').then((m) => ({ default: m.StageDebugOverlay })),
);

function isDebugLayoutActive(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('debug') === 'layout';
  } catch {
    return false;
  }
}

function parseHashGameId(): string | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash;
  const match = /^#\/game\/([a-z0-9-]+)$/i.exec(hash);
  if (!match) return null;
  const game = getGameById(match[1]);
  return game && game.status === 'available' && game.component ? game.id : null;
}

export function App() {
  const sfxEnabled = usePlayerStore((s) => s.sfxEnabled);
  const voiceEnabled = usePlayerStore((s) => s.voiceEnabled);

  const [activeGameId, setActiveGameId] = useState<string | null>(() => parseHashGameId());
  const [launchOptions, setLaunchOptions] = useState<GameLaunchOptions | undefined>(undefined);

  useEffect(() => {
    soundEngine.setEnabled(sfxEnabled);
    speechEngine.setEnabled(voiceEnabled);
  }, [sfxEnabled, voiceEnabled]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.elderMode = 'true';
    }
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      setActiveGameId(parseHashGameId());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleLaunchGame = useCallback((gameId: string, options?: GameLaunchOptions) => {
    const target = getGameById(gameId);
    if (!target || target.status !== 'available' || !target.component) return;
    setLaunchOptions(options);
    setActiveGameId(gameId);
    if (typeof window !== 'undefined') {
      window.location.hash = `#/game/${gameId}`;
    }
  }, []);

  const handleExitToLobby = useCallback(() => {
    setLaunchOptions(undefined);
    setActiveGameId(null);
    if (typeof window !== 'undefined') {
      window.location.hash = '#/';
    }
  }, []);

  const activeGame = getGameById(activeGameId);
  const ActiveComponent =
    activeGame && activeGame.status === 'available' ? activeGame.component : undefined;
  const showDebugOverlay = isDebugLayoutActive();

  return (
    <StageProvider>
      <div id="app-stage">
        {ActiveComponent ? (
          <Suspense
            fallback={
              <div className="casino-room-bg fixed inset-0 flex items-center justify-center text-sm font-bold text-amber-200/80">
                正在加载游戏模块…
              </div>
            }
          >
            <ActiveComponent onExitToLobby={handleExitToLobby} launchOptions={launchOptions} />
          </Suspense>
        ) : (
          <Lobby onLaunchGame={handleLaunchGame} />
        )}
        <BankruptcyAidModal />
        <LandscapeHintOverlay />
        {showDebugOverlay && (
          <Suspense fallback={null}>
            <LazyStageDebugOverlay />
          </Suspense>
        )}
      </div>
    </StageProvider>
  );
}

export default App;
