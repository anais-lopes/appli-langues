import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { LanguesDB } from '../src/db/db';
import { SessionTracker } from '../src/tracking/sessionTracker';

function setup(inactiviteMs = 120_000) {
  const db = new LanguesDB('trk-' + Math.random());
  let t = 1_000_000;
  const tracker = new SessionTracker(db, { inactiviteMs, checkpointMs: 15_000, now: () => t });
  const avance = (ms: number) => { t += ms; };
  return { db, tracker, avance };
}

describe('SessionTracker', () => {
  it('compte le temps actif tant qu\'il y a des interactions', async () => {
    const { tracker, avance } = setup();
    await tracker.demarrer();
    await tracker.commencerSegment('es', 'vocabulaire');
    avance(30_000); tracker.interaction();
    avance(30_000); tracker.interaction();
    const s = await tracker.terminer();
    expect(s!.dureeActiveMs).toBe(60_000);
  });

  it('s\'arrête de compter après le délai d\'inactivité', async () => {
    const { tracker, avance } = setup(120_000);
    await tracker.demarrer();
    await tracker.commencerSegment('es', 'vocabulaire');
    avance(10 * 60_000); // 10 minutes sans rien faire
    const s = await tracker.terminer();
    expect(s!.dureeActiveMs).toBe(120_000);
    expect(tracker.statut).toBe('arret');
  });

  it('ne compte pas le temps quand l\'écran est caché', async () => {
    const { tracker, avance } = setup();
    await tracker.demarrer();
    await tracker.commencerSegment('ar', 'vocabulaire');
    avance(20_000); tracker.interaction();
    tracker.setVisible(false);
    avance(60_000);
    tracker.setVisible(true);
    avance(10_000); tracker.interaction();
    const s = await tracker.terminer();
    expect(s!.dureeActiveMs).toBe(30_000);
  });

  it('ne compte pas le temps en pause manuelle', async () => {
    const { tracker, avance } = setup();
    await tracker.demarrer();
    await tracker.commencerSegment('kab', 'ecoute');
    avance(10_000);
    tracker.pause();
    avance(50_000);
    tracker.reprendre();
    avance(10_000); tracker.interaction();
    const s = await tracker.terminer();
    expect(s!.dureeActiveMs).toBe(20_000);
  });

  it('répartit le temps par segment (langue × compétence)', async () => {
    const { db, tracker, avance } = setup();
    await tracker.demarrer();
    await tracker.commencerSegment('es', 'grammaire');
    avance(40_000); tracker.interaction();
    await tracker.commencerSegment('kab', 'vocabulaire');
    avance(20_000); tracker.interaction();
    await tracker.terminer();

    const segs = await db.segments.toArray();
    expect(segs).toHaveLength(2);
    const es = segs.find((s) => s.langue === 'es')!;
    const kab = segs.find((s) => s.langue === 'kab')!;
    expect(es.dureeActiveMs).toBe(40_000);
    expect(kab.dureeActiveMs).toBe(20_000);
    expect(es.fin).not.toBeNull();
  });

  it('sauvegarde un checkpoint régulièrement', async () => {
    const { db, tracker, avance } = setup();
    await tracker.demarrer();
    await tracker.commencerSegment('es', 'vocabulaire');
    avance(20_000); tracker.interaction();
    await tracker.tickEtSauvegarde();
    const [s] = await db.sessions.toArray();
    expect(s.dureeActiveMs).toBe(20_000);
  });
});
