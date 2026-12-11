import { createEmptyCard, fsrs, generatorParameters, type Card as FsrsCard, type Grade } from 'ts-fsrs';
import type { LanguesDB } from '../db/db';
import { uuid } from '../db/db';
import type { Card, FsrsState, Langue, ReviewLog } from '../db/schema';

const scheduler = fsrs(generatorParameters({ enable_fuzz: true }));

export type Note = 1 | 2 | 3 | 4; // Encore, Difficile, Bien, Facile

function versEtat(c: FsrsCard): FsrsState {
  return {
    due: c.due.getTime(),
    stability: c.stability,
    difficulty: c.difficulty,
    elapsedDays: c.elapsed_days,
    scheduledDays: c.scheduled_days,
    reps: c.reps,
    lapses: c.lapses,
    state: c.state as number,
    lastReview: c.last_review ? c.last_review.getTime() : null,
  };
}

function versFsrs(e: FsrsState): FsrsCard {
  return {
    due: new Date(e.due),
    stability: e.stability,
    difficulty: e.difficulty,
    elapsed_days: e.elapsedDays,
    scheduled_days: e.scheduledDays,
    reps: e.reps,
    lapses: e.lapses,
    state: e.state,
    last_review: e.lastReview ? new Date(e.lastReview) : undefined,
  } as FsrsCard;
}

export function nouvelleCarte(
  langue: Langue,
  itemId: string,
  sens: Card['sens'],
  now = Date.now(),
): Card {
  return {
    id: uuid(),
    langue,
    source: 'auto',
    itemId,
    sens,
    fsrs: versEtat(createEmptyCard(new Date(now))),
    suspendue: false,
    updatedAt: now,
  };
}

/** Crée les cartes manquantes (une par sens) pour une liste d'items de vocabulaire. */
export async function creerCartesManquantes(
  db: LanguesDB,
  langue: Langue,
  itemIds: string[],
  now = Date.now(),
): Promise<number> {
  const existantes = await db.cards.where('langue').equals(langue).toArray();
  const cles = new Set(existantes.map((c) => `${c.itemId}|${c.sens}`));
  const aCreer: Card[] = [];
  for (const itemId of itemIds) {
    for (const sens of ['cible-fr', 'fr-cible'] as const) {
      if (!cles.has(`${itemId}|${sens}`)) aCreer.push(nouvelleCarte(langue, itemId, sens, now));
    }
  }
  if (aCreer.length) await db.cards.bulkPut(aCreer);
  return aCreer.length;
}

/** Cartes à réviser maintenant (échéance dépassée, non suspendues, non supprimées). */
export async function cartesDues(db: LanguesDB, langue: Langue, now = Date.now()): Promise<Card[]> {
  const toutes = await db.cards.where('langue').equals(langue).toArray();
  return toutes
    .filter((c) => !c.suspendue && !c.deletedAt && c.fsrs.due <= now)
    .sort((a, b) => a.fsrs.due - b.fsrs.due);
}

/** Enregistre une révision : met à jour la carte (FSRS) et écrit un journal immuable. */
export async function noterCarte(
  db: LanguesDB,
  carte: Card,
  note: Note,
  ms: number,
  now = Date.now(),
): Promise<Card> {
  const resultat = scheduler.next(versFsrs(carte.fsrs), new Date(now), note as Grade);
  const maj: Card = { ...carte, fsrs: versEtat(resultat.card), updatedAt: now };
  const log: ReviewLog = {
    id: uuid(),
    cardId: carte.id,
    note,
    date: now,
    etatAvant: carte.fsrs.state,
    ms,
    updatedAt: now,
  };
  await db.transaction('rw', db.cards, db.reviewLogs, async () => {
    await db.cards.put(maj);
    await db.reviewLogs.put(log);
  });
  return maj;
}
