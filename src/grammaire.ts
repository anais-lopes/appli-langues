import type { Lecon } from './content/lecon';
import type { Card, Langue } from './db/schema';

/** Ce que l'on révise : le vocabulaire, ou la grammaire / conjugaison (règles et phrases types des leçons). */
export type Famille = 'vocab' | 'grammaire';

export interface ExempleGram {
  cible: string;
  ecriture?: string;
  fr: string;
}

/**
 * Un élément de grammaire à réviser, tiré des « points de grammaire » d'une leçon :
 *  - une carte « règle » par point (je retrouve la règle),
 *  - une carte « phrase » par exemple (je traduis le français vers la langue).
 * Les ids sont construits à partir de la position dans la leçon : si tu réordonnes les points
 * d'une leçon, ajoute plutôt les nouveaux à la fin pour garder l'historique de révision.
 */
export interface ElementGram {
  id: string;
  langue: Langue;
  leconId: string;
  numero: number;
  leconTitre: string;
  regle: string;
  explication: string;
  exemples: ExempleGram[];
  /** Présent pour une carte « phrase », absent pour une carte « règle ». */
  exemple?: ExempleGram;
}

export const estCarteGrammaire = (c: Pick<Card, 'itemId'>): boolean => Boolean(c.itemId?.includes('.gram.'));

export const sensGrammaire = (e: ElementGram): Card['sens'] => (e.exemple ? 'fr-cible' : 'cible-fr');

export function elementsDeLecon(l: Lecon): ElementGram[] {
  const num = String(l.numero).padStart(2, '0');
  const r: ElementGram[] = [];
  l.grammaire.forEach((g, p) => {
    const base = { langue: l.langue, leconId: l.leconId, numero: l.numero, leconTitre: l.titre, regle: g.titre, explication: g.explication, exemples: g.exemples };
    r.push({ ...base, id: `${l.langue}.gram.${num}.${p + 1}` });
    g.exemples.forEach((ex, e) => r.push({ ...base, id: `${l.langue}.gram.${num}.${p + 1}.${e + 1}`, exemple: ex }));
  });
  return r;
}

export function elementsGrammaire(lecons: readonly Lecon[]): Map<string, ElementGram> {
  return new Map(lecons.flatMap(elementsDeLecon).map((e) => [e.id, e]));
}
