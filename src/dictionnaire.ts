import type { VocabItem } from './content/schema';

export type Sens = 'cible' | 'fr';

/** Minuscules, sans accents ni voyelles arabes : « Café » et « cafe » se valent. */
export const normaliser = (t: string): string => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** Clé de classement : on ignore la ponctuation de début (¿, ¡, guillemets…). */
const cle = (m: VocabItem, sens: Sens): string =>
  normaliser(sens === 'fr' ? m.fr : m.cible).replace(/^[^\p{L}\p{N}]+/u, '');

export function trierDictionnaire(mots: readonly VocabItem[], sens: Sens): { lettre: string; mots: VocabItem[] }[] {
  const tries = [...mots].sort((a, b) => cle(a, sens).localeCompare(cle(b, sens), 'fr'));
  const groupes: { lettre: string; mots: VocabItem[] }[] = [];
  for (const m of tries) {
    const lettre = (cle(m, sens)[0] ?? '#').toUpperCase();
    const dernier = groupes[groupes.length - 1];
    if (dernier?.lettre === lettre) dernier.mots.push(m);
    else groupes.push({ lettre, mots: [m] });
  }
  return groupes;
}
