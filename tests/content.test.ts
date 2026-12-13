import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { packSchema } from '../src/content/schema';
import { leconSchema } from '../src/content/lecon';
import { chargerContenu } from '../src/content/loader';

function jsonFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? jsonFiles(p) : p.endsWith('.json') ? [p] : [];
  });
}

describe('contenu pédagogique', () => {
  const fichiers = jsonFiles('content');

  it('contient au moins un pack ou une leçon', () => {
    expect(fichiers.length).toBeGreaterThan(0);
  });

  for (const f of fichiers) {
    it(`${f} est valide`, () => {
      const brut = JSON.parse(readFileSync(f, 'utf8'));
      const schema = brut.type === 'lecon' ? leconSchema : packSchema;
      const res = schema.safeParse(brut);
      expect(res.success, res.success ? '' : JSON.stringify(res.error.issues)).toBe(true);
    });
  }

  it('charge packs et leçons sans erreur', () => {
    const source = Object.fromEntries(fichiers.map((f) => [f, JSON.parse(readFileSync(f, 'utf8'))]));
    const { packs, lecons, erreurs } = chargerContenu(source);
    expect(erreurs).toEqual([]);
    expect(packs.length + lecons.length).toBe(fichiers.length);
    expect(lecons.map((l) => l.numero)).toEqual([...lecons.map((l) => l.numero)].sort((a, b) => a - b));
  });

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

describe('leçons : cohérence', () => {
  const base = () => JSON.parse(readFileSync('content/ar/lecon-01-se-presenter.json', 'utf8'));

  it('rejette un personnage inconnu dans le dialogue', () => {
    const l = base();
    l.dialogue[0].personnage = 'inconnu';
    expect(leconSchema.safeParse(l).success).toBe(false);
  });

  it('rejette une bonne réponse hors des options', () => {
    const l = base();
    l.comprehension[0].reponse = 9;
    expect(leconSchema.safeParse(l).success).toBe(false);
  });

  it('rejette une expression à répéter qui n\'existe pas', () => {
    const l = base();
    l.repetition.push('ar.vocab.presenter.9999');
    expect(leconSchema.safeParse(l).success).toBe(false);
  });

  it('rejette des ids d\'exercice en double', () => {
    const l = base();
    l.comprehension[1].id = l.comprehension[0].id;
    expect(leconSchema.safeParse(l).success).toBe(false);
  });
});
