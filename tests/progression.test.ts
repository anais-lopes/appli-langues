import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { LanguesDB } from '../src/db/db';
import { leconSchema } from '../src/content/lecon';
import { activitesDe, enregistrerTentative, etatLecon, lireProgressions, validerActivite } from '../src/progression';

const lecon = leconSchema.parse(JSON.parse(readFileSync('content/ar/lecon-01-se-presenter.json', 'utf8')));

describe('progression des leçons', () => {
  it('passe de à-faire à en-cours puis terminée, avec le score moyen', async () => {
    const db = new LanguesDB('prog-' + Math.random());
    expect(etatLecon(undefined, lecon)).toBe('a-faire');

    let p = await validerActivite(db, lecon, 'dialogue', null, 1000);
    expect(etatLecon(p, lecon)).toBe('en-cours');

    const cles = activitesDe(lecon).map((a) => a.cle);
    for (const c of cles) p = await validerActivite(db, lecon, c, c === 'comprehension' ? 80 : c === 'situation' ? 60 : null, 2000);
    expect(etatLecon(p, lecon)).toBe('terminee');
    expect(p.statut).toBe('termine');
    expect(p.score).toBe(70);
    expect(p.fois).toBe(1);
  });

  it('permet de refaire une activité sans perdre le reste', async () => {
    const db = new LanguesDB('prog-' + Math.random());
    await validerActivite(db, lecon, 'comprehension', 50, 1000);
    await validerActivite(db, lecon, 'dialogue', null, 2000);
    const p = await validerActivite(db, lecon, 'comprehension', 90, 3000);
    expect(p.activites).toEqual(['comprehension', 'dialogue']);
    expect(p.scores?.comprehension).toBe(90);
    expect((await lireProgressions(db, 'ar')).get(lecon.leconId)?.score).toBe(90);
  });

  it('journalise les tentatives', async () => {
    const db = new LanguesDB('prog-' + Math.random());
    await enregistrerTentative(db, { segmentId: null, itemId: 'ar01.q1', langue: 'ar', competence: 'ecoute', type: 'qcm', correct: true, ms: 1200 });
    expect(await db.attempts.count()).toBe(1);
  });
});
