import { describe, expect, it } from 'vitest';
import { chargerContenu } from '../src/content/loader';
import { trierDictionnaire, normaliser } from '../src/dictionnaire';
import type { Attempt, Card, Progress } from '../src/db/schema';
import { activitesDe } from '../src/progression';
import { nouvelleCarte } from '../src/srs/fsrs';
import { choisirCartes, estFaible } from '../src/srs/session';
import { calculerStats, etatMot } from '../src/stats';

const T = Date.UTC(2026, 11, 14, 12);
const { lecons } = chargerContenu();
const ar = lecons.filter((l) => l.langue === 'ar');
const lecon = ar[0];
const items = new Map(ar.flatMap((l) => l.expressions).map((e) => [e.id, e]));

function carte(id: string, stability: number, lapses = 0): Card {
  const c = nouvelleCarte('ar', id, 'cible-fr', T);
  Object.assign(c.fsrs, { reps: 1, stability, lapses, difficulty: 5, due: T + 86_400_000 });
  return c;
}

const essai = (itemId: string, correct: boolean): Attempt => ({
  id: itemId, itemId, correct, langue: 'ar', competence: 'ecoute', type: 'qcm', ms: 1, date: T, updatedAt: T,
});

const terminee: Progress = {
  id: `ar:${lecon.leconId}`, langue: 'ar', uniteId: lecon.leconId, statut: 'termine',
  derniereActivite: T, activites: activitesDe(lecon).map((a) => a.cle), updatedAt: T,
};

const stats = (cards: Card[], attempts: Attempt[], progs: Progress[] = [terminee]) =>
  calculerStats({ langue: 'ar', lecons: ar, items, cards, attempts, progs: new Map(progs.map((p) => [p.uniteId, p])), now: T });

describe('statistiques et plan', () => {
  it('sans données : rien à revoir, on propose la première leçon', () => {
    const r = stats([], [], []);
    expect(r.lecons.every((l) => l.statut === 'pas-commencee')).toBe(true);
    expect(r.suggestions.map((s) => s.action)).toEqual([{ type: 'lecon', leconId: lecon.leconId }]);
  });

  it('leçon terminée mais ratée : à revoir, proposée dans le plan', () => {
    const r = stats(lecon.expressions.map((e) => carte(e.id, 1, 1)), [essai('ar01.q1', false)]);
    expect(r.lecons[0].statut).toBe('a-revoir');
    expect(r.suggestions.some((s) => s.id === `revoir-${lecon.leconId}`)).toBe(true);
    expect(r.nbMotsDifficiles).toBe(lecon.expressions.length);
  });

  it('leçon réussie et mots ancrés : maîtrisée', () => {
    const r = stats(lecon.expressions.map((e) => carte(e.id, 30)), [essai('ar01.q1', true)]);
    expect(r.lecons[0].statut).toBe('maitrisee');
    expect(r.resume.motsMaitrises).toBe(lecon.expressions.length);
  });

  it('état d\'un mot et cartes difficiles', () => {
    const id = lecon.expressions[0].id;
    expect(etatMot([])).toBe('nouveau');
    expect(etatMot([carte(id, 2, 1)])).toBe('a-travailler');
    expect(etatMot([carte(id, 30)])).toBe('maitrise');
    expect(estFaible(carte(id, 30, 2))).toBe(false);
    const faibles = choisirCartes([carte(id, 2, 1), carte('ar.vocab.x.0001', 5)], 'faibles', new Set(), T);
    expect(faibles.map((c) => c.itemId)).toEqual([id]);
  });
});

describe('dictionnaire', () => {
  it('classe sans tenir compte des accents ni de la ponctuation', () => {
    const mot = (cible: string) => ({ id: cible, cible, fr: cible });
    const r = trierDictionnaire([mot('zumo'), mot('¿Dónde?'), mot('árbol')], 'cible');
    expect(r.map((g) => g.lettre)).toEqual(['A', 'D', 'Z']);
    expect(normaliser('Café')).toBe('cafe');
  });
});
