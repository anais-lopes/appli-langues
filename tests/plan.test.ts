import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { leconSchema, type Lecon } from '../src/content/lecon';
import type { Attempt } from '../src/db/schema';
import { nouvelleCarte } from '../src/srs/fsrs';
import {
  convientEcoute,
  coutEtape,
  construireSession,
  entrelacer,
  niveauDebloque,
  niveauDePhrase,
  phrasesEtudiables,
  type Etape,
} from '../src/revision/plan';

const kab: Lecon[] = readdirSync(join('content', 'kab'))
  .filter((f) => f.endsWith('.json'))
  .map((f) => leconSchema.parse(JSON.parse(readFileSync(join('content', 'kab', f), 'utf8'))));

const NOW = Date.parse('2026-12-18T10:00:00Z');
const idsExpressions = kab.flatMap((l) => l.expressions.map((e) => e.id));

/** Générateur pseudo-aléatoire reproductible. */
function graine(n = 1): () => number {
  let x = n;
  return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

const cartes = (ids: string[], decalageJours = -1) =>
  ids.flatMap((id) =>
    (['cible-fr', 'fr-cible'] as const).map((sens) => {
      const c = nouvelleCarte('kab', id, sens, NOW);
      return { ...c, fsrs: { ...c.fsrs, due: NOW + decalageJours * 86_400_000 } };
    }),
  );

const tentative = (type: string, correct: boolean, date: number): Attempt => ({
  id: `${type}-${date}`, itemId: 'x', langue: 'kab', competence: 'expression-ecrite', type, correct, ms: 1000, date, updatedAt: date,
});

describe('phrases étudiables', () => {
  it('ne garde que les phrases qui contiennent une expression déjà apprise', () => {
    const toutes = phrasesEtudiables(kab, 'kab', new Set(idsExpressions));
    const peu = phrasesEtudiables(kab, 'kab', new Set(idsExpressions.slice(0, 5)));
    expect(toutes.length).toBeGreaterThan(100);
    expect(peu.length).toBeLessThan(toutes.length);
    expect(phrasesEtudiables(kab, 'kab', new Set()).length).toBe(0);
  });
  it('donne des ids stables et uniques', () => {
    const a = phrasesEtudiables(kab, 'kab', new Set(idsExpressions));
    const b = phrasesEtudiables(kab, 'kab', new Set(idsExpressions));
    expect(a.map((p) => p.id)).toEqual(b.map((p) => p.id));
    expect(new Set(a.map((p) => p.id)).size).toBe(a.length);
  });
  it('classe les paliers par longueur', () => {
    expect([niveauDePhrase(3), niveauDePhrase(5), niveauDePhrase(9)]).toEqual([1, 2, 3]);
  });
});

describe('difficulté progressive', () => {
  const serie = (type: string, ok: number, ko: number) =>
    [...Array(ok).fill(true), ...Array(ko).fill(false)].map((c: boolean, i) => tentative(type, c, 1000 + i));
  it('reste au palier 1 sans historique ou si trop peu de tentatives', () => {
    expect(niveauDebloque([], 'assemblage')).toBe(1);
    expect(niveauDebloque(serie('assemblage-n1', 6, 0), 'assemblage')).toBe(1);
  });
  it('monte quand le palier est réussi à 75 %', () => {
    expect(niveauDebloque(serie('assemblage-n1', 9, 3), 'assemblage')).toBe(2);
    expect(niveauDebloque(serie('assemblage-n1', 8, 4), 'assemblage')).toBe(1);
  });
  it('monte au palier 3 seulement si le palier 2 est réussi aussi', () => {
    const a = [...serie('assemblage-n1', 10, 0), ...serie('assemblage-n2', 10, 0)];
    expect(niveauDebloque(a, 'assemblage')).toBe(3);
    expect(niveauDebloque(serie('assemblage-n2', 10, 0), 'assemblage')).toBe(1);
  });
});

describe('construction de la session', () => {
  const phrases = phrasesEtudiables(kab, 'kab', new Set(idsExpressions));
  const dues = cartes(idsExpressions.slice(0, 80));

  it('une session plus longue contient plus d\'étapes', () => {
    const duree = (m: number) =>
      construireSession({ minutes: m, now: NOW, cartes: dues, phrases, attempts: [], hasard: graine(3) }).reduce((t, e) => t + coutEtape(e), 0);
    expect(duree(5)).toBeLessThan(duree(15));
    expect(duree(15)).toBeLessThan(duree(30));
  });

  it("remplit à peu près la durée demandée (jusqu'à +25 % de marge)", () => {
    for (const m of [5, 10, 30]) {
      const t = construireSession({ minutes: m, now: NOW, cartes: dues, phrases, attempts: [], hasard: graine(m) }).reduce((s, e) => s + coutEtape(e), 0);
      expect(t).toBeGreaterThanOrEqual(m * 60 * 0.9);
      expect(t).toBeLessThanOrEqual(m * 60 * 1.25 + 60);
    }
  });

  it('mélange cartes et exercices, sans répéter une phrase', () => {
    const e = construireSession({ minutes: 20, now: NOW, cartes: dues, phrases, attempts: [], hasard: graine(7) });
    const genres = new Set(e.map((x) => x.genre));
    expect(genres.has('carte') && genres.has('assemblage') && genres.has('qcm')).toBe(true);
    const ids = e.flatMap((x) => (x.genre === 'carte' ? [] : [x.phrase.id]));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('assemblage : palier 1 tant que rien n\'est débloqué', () => {
    const e = construireSession({ minutes: 30, now: NOW, cartes: dues, phrases, attempts: [], hasard: graine(5) });
    for (const x of e) if (x.genre !== 'carte') expect(x.phrase.niveau).toBe(1);
  });

  it('assemblage : propose des phrases plus longues une fois le palier 1 réussi', () => {
    const attempts = Array.from({ length: 10 }, (_, i) => tentative('assemblage-n1', true, NOW - i * 1000));
    const e = construireSession({ minutes: 30, now: NOW, cartes: dues, phrases, attempts, hasard: graine(5) });
    const niveaux = e.filter((x) => x.genre === 'assemblage').map((x) => (x as Extract<Etape, { genre: 'assemblage' }>).phrase.niveau);
    expect(Math.max(...niveaux)).toBe(2);
  });

  it('QCM : 4 options distinctes, la bonne en premier', () => {
    const e = construireSession({ minutes: 30, now: NOW, cartes: dues, phrases, attempts: [], hasard: graine(9) });
    const qcm = e.filter((x): x is Extract<Etape, { genre: 'qcm' }> => x.genre === 'qcm');
    expect(qcm.length).toBeGreaterThan(0);
    for (const q of qcm) {
      expect(q.options).toHaveLength(4);
      expect(new Set(q.options).size).toBe(4);
      expect(q.options[0]).toBe(q.phrase.fr);
    }
  });

  it("sans cartes à revoir, propose quand même des exercices et complète avec les prochaines cartes", () => {
    const futures = cartes(idsExpressions.slice(0, 40), +2);
    const e = construireSession({ minutes: 10, now: NOW, cartes: futures, phrases, attempts: [], hasard: graine(2) });
    expect(e.length).toBeGreaterThan(0);
    expect(e.some((x) => x.genre !== 'carte')).toBe(true);
  });

  it('session vide quand il n\'y a rien du tout', () => {
    expect(construireSession({ minutes: 10, now: NOW, cartes: [], phrases: [], attempts: [] })).toEqual([]);
  });

  it('entrelacer garde la proportion de chaque type', () => {
    const c: Etape[] = Array.from({ length: 6 }, () => ({ genre: 'carte', carte: dues[0] }));
    const x: Etape[] = Array.from({ length: 3 }, () => ({ genre: 'qcm', phrase: phrases[0], options: ['a', 'b', 'c', 'd'] }));
    const r = entrelacer(c, x);
    expect(r).toHaveLength(9);
    expect(r.slice(0, 3).filter((e) => e.genre === 'qcm').length).toBeGreaterThanOrEqual(1);
  });
});

describe('écoute progressive', () => {
  const phrases = phrasesEtudiables(kab, 'kab', new Set(idsExpressions));
  const dues = cartes(idsExpressions.slice(0, 80));
  const ecoutes = (attempts: Attempt[], seed: number, minutes = 30) =>
    construireSession({ minutes, now: NOW, cartes: dues, phrases, attempts, hasard: graine(seed) }).filter(
      (x): x is Extract<Etape, { genre: 'ecoute' }> => x.genre === 'ecoute',
    );
  const reussis = (type: string, n = 10) => Array.from({ length: n }, (_, i) => tentative(type, true, NOW - i * 1000));

  it('les phrases des leçons ont leur enregistrement', () => {
    expect(phrases.filter((p) => p.audio).length).toBeGreaterThan(100);
  });

  it('une session contient des exercices d\'écoute, toujours avec un enregistrement', () => {
    const e = ecoutes([], 4);
    expect(e.length).toBeGreaterThan(2);
    for (const x of e) expect(x.phrase.audio).toBeTruthy();
  });

  it('commence au palier 1 : phrases courtes, QCM à 4 options', () => {
    for (const x of ecoutes([], 11)) {
      expect(x.niveau).toBe(1);
      expect(x.phrase.mots.length).toBeLessThanOrEqual(4);
      expect(x.options).toHaveLength(4);
      expect(x.options![0]).toBe(x.phrase.fr);
    }
  });

  it('monte au palier 2 (phrases plus longues) puis 3 (ordre) puis 4 (dictée) quand les précédents sont réussis', () => {
    const p1 = reussis('ecoute-n1');
    const niv = (a: Attempt[]) => new Set(ecoutes(a, 21).map((x) => x.niveau));
    expect(Math.max(...niv(p1))).toBe(2);
    const p2 = [...p1, ...reussis('ecoute-n2')];
    expect(Math.max(...niv(p2))).toBe(3);
    const p3 = [...p2, ...reussis('ecoute-n3')];
    expect(Math.max(...niv(p3))).toBe(4);
  });

  it('aux paliers 3 et 4, pas de QCM : la phrase est à reconstruire ou à écrire', () => {
    const tout = [...reussis('ecoute-n1'), ...reussis('ecoute-n2'), ...reussis('ecoute-n3')];
    const e = ecoutes(tout, 8).filter((x) => x.niveau >= 3);
    expect(e.length).toBeGreaterThan(0);
    for (const x of e) expect(x.options).toBeUndefined();
  });

  it('chaque palier reçoit des phrases de la bonne longueur', () => {
    const tout = [...reussis('ecoute-n1'), ...reussis('ecoute-n2'), ...reussis('ecoute-n3')];
    for (const x of ecoutes(tout, 31)) expect(convientEcoute(x.phrase, x.niveau)).toBe(true);
  });

  it('une phrase sans enregistrement ne convient à aucun palier', () => {
    for (const n of [1, 2, 3, 4] as const) expect(convientEcoute({ mots: ['a', 'b', 'c'], audio: undefined }, n)).toBe(false);
  });

  it('palier 4 débloqué seulement après trois paliers réussis', () => {
    expect(niveauDebloque([...reussis('ecoute-n1'), ...reussis('ecoute-n2')], 'ecoute', 4)).toBe(3);
    expect(niveauDebloque([...reussis('ecoute-n1'), ...reussis('ecoute-n2'), ...reussis('ecoute-n3')], 'ecoute', 4)).toBe(4);
  });

  it('une même phrase n\'est jamais proposée deux fois dans une session', () => {
    const e = construireSession({ minutes: 30, now: NOW, cartes: dues, phrases, attempts: [], hasard: graine(13) });
    const ids = e.flatMap((x) => (x.genre === 'carte' ? [] : [x.phrase.id]));
    expect(new Set(ids).size).toBe(ids.length);
  });
});
