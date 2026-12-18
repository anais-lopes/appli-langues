import { registerSW } from 'virtual:pwa-register';

/**
 * Mises à jour de l'appli.
 * Sur iPhone, une appli « fermée » reste souvent en mémoire : elle se réveille sans recharger la page, et le
 * navigateur ne cherche alors aucune nouvelle version (parfois pendant des jours). On force donc la vérification :
 * au démarrage, à chaque retour au premier plan, au retour du réseau, et toutes les 30 minutes.
 * Dès qu'une nouvelle version est installée, la page se recharge toute seule (mode « autoUpdate »).
 * Tes données (IndexedDB) ne sont jamais touchées.
 */

let enregistrement: ServiceWorkerRegistration | undefined;
const INTERVALLE_MS = 30 * 60 * 1000;

export function demarrerMisesAJour(): void {
  registerSW({
    immediate: true,
    onRegisteredSW(_url, r) {
      if (!r) return;
      enregistrement = r;
      const verifier = () => {
        if (navigator.onLine) void r.update().catch(() => undefined);
      };
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') verifier();
      });
      window.addEventListener('pageshow', verifier);
      window.addEventListener('online', verifier);
      window.setInterval(verifier, INTERVALLE_MS);
      verifier();
    },
  });
}

export type ResultatVerification = 'nouvelle-version' | 'a-jour' | 'hors-ligne' | 'indisponible';

/** Bouton « Rechercher une mise à jour » : si une version est trouvée, l'appli se recharge d'elle-même. */
export async function chercherMiseAJour(): Promise<ResultatVerification> {
  if (!enregistrement) return 'indisponible';
  if (!navigator.onLine) return 'hors-ligne';
  try {
    await enregistrement.update();
  } catch {
    return 'hors-ligne';
  }
  return enregistrement.installing || enregistrement.waiting ? 'nouvelle-version' : 'a-jour';
}

/**
 * Dernier recours si l'appli reste bloquée sur une vieille version : supprime le cache de l'appli (pas tes
 * données) et la recharge depuis Internet.
 */
export async function reinitialiserCacheAppli(): Promise<void> {
  const regs = (await navigator.serviceWorker?.getRegistrations?.()) ?? [];
  await Promise.all(regs.map((r) => r.unregister()));
  if ('caches' in window) await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
  window.location.reload();
}

export const VERSION_APPLI = {
  date: __BUILD_DATE__,
  commit: __COMMIT__,
};
