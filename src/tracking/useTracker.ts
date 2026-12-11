import { useEffect, useRef, useState } from 'react';
import { db } from '../db/db';
import { SessionTracker } from './sessionTracker';

/** Un seul chronomètre pour toute l'appli, branché sur la visibilité de l'écran et les interactions. */
export function useTracker() {
  const ref = useRef<SessionTracker>();
  if (!ref.current) ref.current = new SessionTracker(db);
  const tracker = ref.current;
  const [, setN] = useState(0);

  useEffect(() => {
    const onVis = () => tracker.setVisible(document.visibilityState === 'visible');
    const onInteract = () => tracker.interaction();
    const events = ['pointerdown', 'keydown', 'touchstart'] as const;
    document.addEventListener('visibilitychange', onVis);
    events.forEach((e) => window.addEventListener(e, onInteract, { passive: true }));
    const timer = window.setInterval(() => {
      void tracker.tickEtSauvegarde();
      setN((n) => n + 1); // rafraîchit l'affichage du chrono
    }, 1000);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      events.forEach((e) => window.removeEventListener(e, onInteract));
      window.clearInterval(timer);
    };
  }, [tracker]);

  return tracker;
}
