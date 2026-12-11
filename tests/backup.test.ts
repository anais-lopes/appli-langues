import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { LanguesDB } from '../src/db/db';
import { exportBackup, importBackup, mergeRecords, parseBackup } from '../src/db/backup';
import type { Goal, Segment } from '../src/db/schema';

const goal = (id: string, updatedAt: number, minutes: number, deletedAt?: number): Goal => ({
  id, updatedAt, langue: 'es', minutesParSemaine: minutes, actif: true, deletedAt,
});

describe('mergeRecords', () => {
  it('garde la version la plus récente', () => {
    const r = mergeRecords([goal('a', 1, 60)], [goal('a', 2, 90)]);
    expect(r).toHaveLength(1);
    expect(r[0].minutesParSemaine).toBe(90);
  });

  it('garde la version locale en cas d\'égalité', () => {
    const r = mergeRecords([goal('a', 5, 60)], [goal('a', 5, 90)]);
    expect(r[0].minutesParSemaine).toBe(60);
  });

  it('fait l\'union des éléments distincts', () => {
    expect(mergeRecords([goal('a', 1, 1)], [goal('b', 1, 1)])).toHaveLength(2);
  });

  it('propage une suppression douce plus récente', () => {
    const r = mergeRecords([goal('a', 1, 60)], [goal('a', 3, 60, 3)]);
    expect(r[0].deletedAt).toBe(3);
  });
});

describe('export / import', () => {
  let a: LanguesDB;
  let b: LanguesDB;

  beforeEach(async () => {
    a = new LanguesDB('test-a-' + Math.random());
    b = new LanguesDB('test-b-' + Math.random());
  });

  const seg = (id: string, t: number): Segment => ({
    id, sessionId: 's', langue: 'es', competence: 'vocabulaire',
    debut: t, fin: t + 1000, dureeActiveMs: 1000, updatedAt: t,
  });

  it('fusionne iPhone et iPad sans perte ni doublon', async () => {
    await a.segments.bulkPut([seg('1', 10), seg('2', 20)]);
    await b.segments.bulkPut([seg('2', 20), seg('3', 30)]);

    const report = await importBackup(a, await exportBackup(b));
    expect(report.ajoutes).toBe(1);
    expect((await a.segments.toArray()).map((s) => s.id).sort()).toEqual(['1', '2', '3']);

    // idempotent : réimporter ne change rien
    const again = await importBackup(a, await exportBackup(b));
    expect(again).toEqual({ ajoutes: 0, misAJour: 0 });
  });

  it('ne supprime jamais de données locales', async () => {
    await a.segments.put(seg('local', 5));
    await importBackup(a, await exportBackup(b)); // b est vide
    expect(await a.segments.count()).toBe(1);
  });

  it('rejette un fichier invalide avec un message lisible', () => {
    expect(() => parseBackup({ format: 'autre' })).toThrow(/invalide/);
  });

  it('accepte un export valide après aller-retour JSON', async () => {
    await a.segments.put(seg('x', 1));
    const json = JSON.parse(JSON.stringify(await exportBackup(a)));
    expect(() => parseBackup(json)).not.toThrow();
  });
});
