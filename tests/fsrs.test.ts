import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { LanguesDB } from '../src/db/db';
import { cartesDues, creerCartesManquantes, noterCarte } from '../src/srs/fsrs';

describe('répétition espacée', () => {
  it('crée deux cartes (deux sens) par mot, sans doublon', async () => {
    const db = new LanguesDB('srs-' + Math.random());
    expect(await creerCartesManquantes(db, 'es', ['es.vocab.x.0001', 'es.vocab.x.0002'])).toBe(4);
    expect(await creerCartesManquantes(db, 'es', ['es.vocab.x.0001', 'es.vocab.x.0002'])).toBe(0);
  });

  it('repousse l\'échéance après une bonne réponse et journalise la révision', async () => {
    const db = new LanguesDB('srs-' + Math.random());
    const t0 = Date.UTC(2026, 11, 11, 12);
    await creerCartesManquantes(db, 'es', ['es.vocab.x.0001'], t0);
    const [carte] = await cartesDues(db, 'es', t0);
    const maj = await noterCarte(db, carte, 3, 2500, t0);
    expect(maj.fsrs.due).toBeGreaterThan(t0);
    expect(maj.fsrs.reps).toBe(1);
    expect(await db.reviewLogs.count()).toBe(1);
    // la carte n'est plus due immédiatement
    expect((await cartesDues(db, 'es', t0)).find((c) => c.id === carte.id)).toBeUndefined();
  });
});
