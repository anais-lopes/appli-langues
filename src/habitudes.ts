import type { Langue, ReviewLog, Segment } from './db/schema';

/**
 * Suivi d'habitude, calculé à partir des données déjà enregistrées (l'historique compte aussi) :
 *  - une révision = une session de flashcards où au moins une carte a été notée ;
 *  - une leçon = une activité de leçon ouverte avec au moins 30 secondes de temps actif.
 */
export const DUREE_MIN_ACTIVITE = 30_000;

export interface Activite {
  date: number;
  langue: Langue;
  type: 'revision' | 'lecon';
}

export interface Jour {
  revisions: number;
  lecons: number;
}

export function activitesFaites(segments: readonly Segment[], logs: readonly ReviewLog[]): Activite[] {
  const tries = segments.filter((s) => !s.deletedAt).sort((a, b) => a.debut - b.debut);
  const dates = logs.filter((l) => !l.deletedAt).map((l) => l.date).sort((a, b) => a - b);

  // fin réelle d'un segment : le début du suivant dans la même session
  const suivant = new Map<string, number>();
  const fins = new Map<string, number>();
  for (let i = tries.length - 1; i >= 0; i--) {
    const s = tries[i];
    fins.set(s.id, suivant.get(s.sessionId) ?? Infinity);
    suivant.set(s.sessionId, s.debut);
  }

  const resultat: Activite[] = [];
  const prises = new Set<number>(); // une carte notée ne compte que pour une seule session
  // du plus récent au plus ancien : chaque note revient à la session ouverte juste avant
  for (let i = tries.length - 1; i >= 0; i--) {
    const s = tries[i];
    if (s.competence === 'revision') {
      let notee = false;
      dates.forEach((d, k) => {
        if (d >= s.debut && d < fins.get(s.id)! && !prises.has(k)) {
          prises.add(k);
          notee = true;
        }
      });
      if (notee) resultat.push({ date: s.debut, langue: s.langue, type: 'revision' });
    } else if (s.dureeActiveMs >= DUREE_MIN_ACTIVITE) {
      resultat.push({ date: s.debut, langue: s.langue, type: 'lecon' });
    }
  }
  return resultat.reverse();
}

/** Clé « AAAA-MM-JJ » dans le fuseau de l'appareil. */
export function cleJour(date: number | Date): string {
  const d = new Date(date);
  const deux = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
}

export function parJour(activites: readonly Activite[]): Map<string, Jour> {
  const m = new Map<string, Jour>();
  for (const a of activites) {
    const cle = cleJour(a.date);
    const j = m.get(cle) ?? { revisions: 0, lecons: 0 };
    if (a.type === 'revision') j.revisions++;
    else j.lecons++;
    m.set(cle, j);
  }
  return m;
}

/** Les `semaines` dernières semaines (lundi en premier), la semaine en cours en dernier. */
export function grille(semaines: number, maintenant: number): Date[][] {
  const lundi = new Date(maintenant);
  lundi.setHours(12, 0, 0, 0); // midi : insensible aux changements d'heure
  lundi.setDate(lundi.getDate() - ((lundi.getDay() + 6) % 7) - 7 * (semaines - 1));
  return Array.from({ length: semaines }, (_, s) =>
    Array.from({ length: 7 }, (_, j) => {
      const d = new Date(lundi);
      d.setDate(lundi.getDate() + 7 * s + j);
      return d;
    }),
  );
}

/** Jours consécutifs avec au moins une activité (la série tient encore si aujourd'hui est vide). */
export function serie(jours: ReadonlyMap<string, Jour>, maintenant: number): number {
  const d = new Date(maintenant);
  d.setHours(12, 0, 0, 0);
  if (!jours.has(cleJour(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (jours.has(cleJour(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
