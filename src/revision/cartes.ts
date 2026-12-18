import { db } from '../db/db';
import type { Langue, Progress } from '../db/schema';
import type { Lecon } from '../content/lecon';
import type { Pack } from '../content/schema';
import { lireProgressions } from '../progression';
import { creerCartesGrammaire, creerCartesManquantes } from '../srs/fsrs';

/**
 * Crée les cartes qui doivent exister avant de réviser :
 *  - celles des packs de vocabulaire « libres » (hors leçons) : créées d'office ;
 *  - celles des leçons : créées quand on termine l'activité « Vocabulaire » de la leçon (ailleurs) ;
 *  - la grammaire d'une leçon : créée quand on termine son activité « Grammaire ».
 * Retourne la progression de la langue (utile à l'appelant).
 */
export async function assurerCartes(langue: Langue, packs: readonly Pack[], lecons: readonly Lecon[]): Promise<Map<string, Progress>> {
  const progs = await lireProgressions(db, langue);
  const libres = packs.filter((p) => p.langue === langue && p.theme !== 'lecon').flatMap((p) => p.vocabulaire.map((v) => v.id));
  if (libres.length) await creerCartesManquantes(db, langue, libres);
  const faites = lecons.filter((l) => l.langue === langue && progs.get(l.leconId)?.activites?.includes('grammaire'));
  if (faites.length) await creerCartesGrammaire(db, langue, faites);
  return progs;
}
