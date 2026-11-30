import React from 'react';
import { createPortal } from 'react-dom';
import { useStage } from './StageContext';

interface StagePortalProps {
  children: React.ReactNode;
}

/**
 * Renders modal overlays inside the 1280x720 Logical Stage top layer (#stage-portal-root)
 * whenever a GameStageShell is active, preventing `position: fixed` breakdown inside
 * CSS-transformed ancestors. Falls back to `document.body` outside table views.
 */
export const StagePortal: React.FC<StagePortalProps> = ({ children }) => {
  const { portalContainer } = useStage();

  if (portalContainer) {
    return createPortal(children, portalContainer);
  }

  if (typeof document !== 'undefined') {
    return createPortal(children, document.body);
  }

  return <>{children}</>;
};
