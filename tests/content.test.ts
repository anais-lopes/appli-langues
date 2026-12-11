import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { packSchema } from '../src/content/schema';

function jsonFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? jsonFiles(p) : p.endsWith('.json') ? [p] : [];
  });
}

describe('contenu pédagogique', () => {
  const fichiers = jsonFiles('content');

  it('contient au moins un pack', () => {
    expect(fichiers.length).toBeGreaterThan(0);
  });

  for (const f of fichiers) {
    it(`${f} est valide`, () => {
      const res = packSchema.safeParse(JSON.parse(readFileSync(f, 'utf8')));
      expect(res.success, res.success ? '' : JSON.stringify(res.error.issues)).toBe(true);
    });
  }

  it('rejette un id en double', () => {
    const v = { id: 'es.vocab.x.0001', cible: 'a', fr: 'b' };
    const res = packSchema.safeParse({
      packId: 'p', langue: 'es', titre: 't', theme: 'x', niveau: 'A1', version: 1,
      vocabulaire: [v, v],
    });
    expect(res.success).toBe(false);
  });

  it('rejette un id d\'une autre langue', () => {
    const res = packSchema.safeParse({
      packId: 'p', langue: 'es', titre: 't', theme: 'x', niveau: 'A1', version: 1,
      vocabulaire: [{ id: 'ar.vocab.x.0001', cible: 'a', fr: 'b' }],
    });
    expect(res.success).toBe(false);
  });
});
