import type { LanguesDB } from './db/db';
import { uuid } from './db/db';
import type { Attempt, Competence, Langue, Progress } from './db/schema';
import type { Lecon } from './content/lecon';

export type CleActivite =
  | 'dialogue'
  | 'expressions'
  | 'comprehension'
  | 'lecture'
  | 'repetition'
  | 'grammaire'
  | 'situation';

export interface Activite {
  cle: CleActivite;
  titre: string;
  detail: string;
  icone: string;
  competence: Competence;
  couleur: 'violet' | 'bleu' | 'orange' | 'vert' | 'rose';
}

/** Les activités d'une leçon, dans l'ordre pédagogique (seules celles qui ont du contenu). */
export function activitesDe(l: Lecon): Activite[] {
  const a: Activite[] = [
    { cle: 'dialogue', titre: 'Dialogue', detail: 'Conversation authentique', icone: '💬', competence: 'ecoute', couleur: 'violet' },
    { cle: 'expressions', titre: 'Vocabulaire', detail: `${l.expressions.length} expressions utiles`, icone: '📖', competence: 'vocabulaire', couleur: 'bleu' },
  ];
  if (l.comprehension.length) {
    a.push({ cle: 'comprehension', titre: 'Compréhension orale', detail: 'Questions sur le dialogue', icone: '🎧', competence: 'ecoute', couleur: 'orange' });
  }
  if (l.lecture) {
    a.push({ cle: 'lecture', titre: 'Compréhension écrite', detail: l.lecture.titre, icone: '📰', competence: 'lecture', couleur: 'bleu' });
  }
  if (l.repetition.length) {
    a.push({ cle: 'repetition', titre: 'Expression orale', detail: 'Répéter à voix haute', icone: '🎤', competence: 'expression-orale', couleur: 'vert' });
  }
  if (l.grammaire.length) {
    a.push({ cle: 'grammaire', titre: 'Grammaire', detail: 'Les structures du dialogue', icone: '✏️', competence: 'grammaire', couleur: 'rose' });
  }
  if (l.miseEnSituation) {
    a.push({ cle: 'situation', titre: 'Mise en situation', detail: 'Réponds sans aide', icone: '🎭', competence: 'expression-orale', couleur: 'violet' });
  }
  return a;
}

export type EtatLecon = 'a-faire' | 'en-cours' | 'terminee';

export const idProgress = (langue: Langue, leconId: string): string => `${langue}:${leconId}`;

export function etatLecon(p: Progress | undefined, lecon: Lecon): EtatLecon {
  const faites = new Set(p?.activites ?? []);
  const cles = activitesDe(lecon).map((a) => a.cle);
  const n = cles.filter((c) => faites.has(c)).length;
  if (n === 0) return 'a-faire';
  return n === cles.length ? 'terminee' : 'en-cours';
}

/** Progressions (leçons) indexées par uniteId. */
export async function lireProgressions(db: LanguesDB, langue?: Langue): Promise<Map<string, Progress>> {
  const liste = langue ? await db.progress.where('langue').equals(langue).toArray() : await db.progress.toArray();
  return new Map(liste.filter((p) => !p.deletedAt).map((p) => [p.uniteId, p]));
}

/** Marque une activité comme terminée (avec un score 0-100 si elle est notée). Refaire une activité met à jour son score. */
export async function validerActivite(
  db: LanguesDB,
  lecon: Lecon,
  cle: CleActivite,
  score: number | null,
  now = Date.now(),
): Promise<Progress> {
  const id = idProgress(lecon.langue, lecon.leconId);
  const existant = await db.progress.get(id);
  const activites = new Set(existant?.activites ?? []);
  activites.add(cle);
  const scores: Record<string, number> = { ...(existant?.scores ?? {}) };
  if (score !== null) scores[cle] = score;
  const valeurs = Object.values(scores);
  const termine = activitesDe(lecon).every((a) => activites.has(a.cle));
  const maj: Progress = {
    ...existant,
    id,
    langue: lecon.langue,
    uniteId: lecon.leconId,
    statut: termine ? 'termine' : 'en-cours',
    score: valeurs.length ? Math.round(valeurs.reduce((s, v) => s + v, 0) / valeurs.length) : null,
    derniereActivite: now,
    activites: [...activites],
    scores,
    fois: (existant?.fois ?? 0) + (termine && existant?.statut !== 'termine' ? 1 : 0),
    updatedAt: now,
  };
  await db.progress.put(maj);
  return maj;
}

export interface Tentative {
  segmentId: string | null;
  itemId: string;
  langue: Langue;
  competence: Competence;
  type: string;
  correct: boolean;
  reponse?: string | null;
  ms: number;
}

/** Journal immuable de chaque réponse (sert aux statistiques et aux révisions ciblées). */
export async function enregistrerTentative(db: LanguesDB, t: Tentative, now = Date.now()): Promise<void> {
  const a: Attempt = {
    id: uuid(),
    segmentId: t.segmentId,
    itemId: t.itemId,
    langue: t.langue,
    competence: t.competence,
    type: t.type,
    correct: t.correct,
    reponse: t.reponse ?? null,
    ms: t.ms,
    date: now,
    updatedAt: now,
  };
  await db.attempts.put(a);
}
