import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { chargerContenu } from '../src/content/loader';
import { LanguesDB } from '../src/db/db';
import type { Card } from '../src/db/schema';
import { elementsDeLecon, elementsGrammaire, estCarteGrammaire, sensGrammaire } from '../src/grammaire';
import { creerCartesGrammaire, nouvelleCarte } from '../src/srs/fsrs';
import { choisirCartes } from '../src/srs/session';
import { calculerStats } from '../src/stats';

const T = Date.UTC(2026, 11, 15, 12);
const { lecons } = chargerContenu();
const ar = lecons.filter((l) => l.langue === 'ar');
const attendu = ar.reduce((n, l) => n + l.grammaire.reduce((m, g) => m + 1 + g.exemples.length, 0), 0);

describe('cartes de grammaire', () => {
  it('une carte « règle » par point et une carte « phrase » par exemple, ids uniques', () => {
    const tous = elementsGrammaire(ar);
    expect(tous.size).toBe(attendu);
    const l = ar[0];
    const e = elementsDeLecon(l);
    expect(e[0].id).toBe('ar.gram.01.1');
    expect(e[1].id).toBe('ar.gram.01.1.1');
    expect(sensGrammaire(e[0])).toBe('cible-fr');
    expect(sensGrammaire(e[1])).toBe('fr-cible');
  });

  it('création idempotente, et séparée du vocabulaire', async () => {
    const db = new LanguesDB('test-gram');
    expect(await creerCartesGrammaire(db, 'ar', ar.slice(0, 2), T)).toBe(
      ar.slice(0, 2).flatMap(elementsDeLecon).length,
    );
    expect(await creerCartesGrammaire(db, 'ar', ar.slice(0, 2), T)).toBe(0);
    const cartes = await db.cards.toArray();
    expect(cartes.every(estCarteGrammaire)).toBe(true);
    const faibles: Card[] = cartes.map((c) => ({ ...c, fsrs: { ...c.fsrs, reps: 1, lapses: 1, stability: 2 } }));
    expect(choisirCartes(faibles, 'faibles', new Set(), T, 1000)).toHaveLength(cartes.length);
  });

  it('la compétence « grammaire » se mesure sur les cartes révisées', () => {
    const cards = [...elementsGrammaire(ar.slice(0, 1)).keys()].map((id) => {
      const c = nouvelleCarte('ar', id, 'cible-fr', T);
      Object.assign(c.fsrs, { reps: 3, stability: 30, due: T + 86_400_000 });
      return c;
    });
    const r = calculerStats({ langue: 'ar', lecons: ar, progs: new Map(), attempts: [], cards, items: new Map(), now: T });
    const g = r.competences.find((c) => c.competence === 'grammaire')!;
    expect(g.niveau).toBe('maitrisee');
    expect(g.score).toBe(100);
  });
});
