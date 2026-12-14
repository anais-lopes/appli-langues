import type { Card, Progress } from '../db/schema';

/** Nombre de cartes par session de révision. */
export const TAILLE_SESSION = 20;

/**
 * Quatre façons de réviser :
 *  - 'tout'     : tout ce qui a déjà été vu et que l'algorithme demande de revoir maintenant ;
 *  - 'faibles'  : les mots oubliés ou jugés difficiles (qu'ils soient « dus » ou non) ;
 *  - 'derniere' : les mots de la dernière leçon travaillée ;
 *  - 'lecon'    : les mots d'une leçon choisie.
 */
export type ModeRevision = 'tout' | 'faibles' | 'derniere' | 'lecon';

const active = (c: Card): boolean => !c.suspendue && !c.deletedAt;
const estDue = (c: Card, now: number): boolean => c.fsrs.due <= now;

/**
 * Carte « difficile » : déjà révisée, pas encore bien ancrée (stabilité < 21 jours),
 * et oubliée au moins une fois ou jugée difficile.
 */
export function estFaible(c: Card): boolean {
  return c.fsrs.reps > 0 && c.fsrs.stability < 21 && (c.fsrs.lapses > 0 || c.fsrs.difficulty >= 6);
}

/** Mélange de Fisher-Yates (le générateur est injectable pour les tests). */
export function melanger<T>(liste: readonly T[], hasard: () => number = Math.random): T[] {
  const r = [...liste];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(hasard() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

/** Évite que les deux sens d'un même mot se suivent (la 2e carte donnerait la réponse de la 1re). */
export function espacerMemeMot(cartes: readonly Card[]): Card[] {
  const r = [...cartes];
  for (let i = 1; i < r.length; i++) {
    if (!r[i].itemId || r[i].itemId !== r[i - 1].itemId) continue;
    const k = r.findIndex((c, j) => j > i && c.itemId !== r[i - 1].itemId);
    if (k !== -1) [r[i], r[k]] = [r[k], r[i]];
  }
  return r;
}

/**
 * Choisit les cartes d'une session (au plus `taille`).
 *  - 'tout'     : cartes dues, les plus en retard d'abord ;
 *  - 'faibles'  : cartes difficiles (voir estFaible) ;
 *  - 'derniere' et 'lecon' : cartes des mots de `itemIds`, les plus anciennes échéances d'abord.
 */
export function choisirCartes(
  cartes: readonly Card[],
  mode: ModeRevision,
  itemIds: ReadonlySet<string>,
  now: number,
  taille: number = TAILLE_SESSION,
  hasard: () => number = Math.random,
): Card[] {
  const base = cartes.filter(active);
  const retenues =
    mode === 'tout'
      ? base.filter((c) => estDue(c, now))
      : mode === 'faibles'
        ? base.filter(estFaible)
        : base.filter((c) => c.itemId && itemIds.has(c.itemId));
  const choisies = [...retenues].sort((a, b) => a.fsrs.due - b.fsrs.due).slice(0, taille);
  return espacerMemeMot(melanger(choisies, hasard));
}

export interface ResumeRevision {
  /** Cartes suivies (actives). */
  suivies: number;
  /** Cartes à revoir maintenant. */
  dues: number;
  /** Prochaine échéance parmi les cartes pas encore dues (ms), ou null. */
  prochaine: number | null;
}

export function resumerRevision(cartes: readonly Card[], now: number): ResumeRevision {
  const actives = cartes.filter(active);
  const futures = actives.filter((c) => !estDue(c, now)).map((c) => c.fsrs.due);
  return {
    suivies: actives.length,
    dues: actives.length - futures.length,
    prochaine: futures.length ? Math.min(...futures) : null,
  };
}

/** Dernière leçon travaillée dont le vocabulaire a été ajouté aux flashcards. */
export function derniereLecon(progs: Iterable<Progress>): Progress | null {
  let meilleure: Progress | null = null;
  for (const p of progs) {
    if (p.deletedAt || !p.activites?.includes('expressions')) continue;
    if (!meilleure || p.derniereActivite > meilleure.derniereActivite) meilleure = p;
  }
  return meilleure;
}
