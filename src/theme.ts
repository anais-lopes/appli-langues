import { useSyncExternalStore } from 'react';

/** Thème de l'appli : clair, sombre, ou « auto » (suit le réglage de l'appareil). */
export type Theme = 'clair' | 'sombre' | 'auto';

const CLE = 'appli-langues:theme';
const ecouteurs = new Set<() => void>();
let version = 0;

function lire(): Theme {
  try {
    const v = localStorage.getItem(CLE);
    return v === 'clair' || v === 'sombre' || v === 'auto' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

let courant: Theme = lire();

const systemeSombre = (): boolean =>
  typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);

export const estSombre = (t: Theme): boolean => t === 'sombre' || (t === 'auto' && systemeSombre());

function notifier(): void {
  version++;
  ecouteurs.forEach((f) => f());
}

/** Pose l'attribut data-theme sur <html> (les styles sombres sont dans theme.css). */
export function appliquerTheme(): void {
  const sombre = estSombre(courant);
  document.documentElement.dataset.theme = sombre ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', sombre ? '#14161a' : '#ffffff');
}

export function definirTheme(t: Theme): void {
  courant = t;
  try {
    localStorage.setItem(CLE, t);
  } catch {
    /* stockage indisponible : sans conséquence */
  }
  appliquerTheme();
  notifier();
}

/** À appeler une fois au démarrage, avant d'afficher l'appli. */
export function initialiserTheme(): void {
  appliquerTheme();
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
    if (courant === 'auto') {
      appliquerTheme();
      notifier();
    }
  });
}

export function useTheme(): { theme: Theme; sombre: boolean; definir: (t: Theme) => void } {
  useSyncExternalStore(
    (f) => {
      ecouteurs.add(f);
      return () => ecouteurs.delete(f);
    },
    () => version,
  );
  return { theme: courant, sombre: estSombre(courant), definir: definirTheme };
}
