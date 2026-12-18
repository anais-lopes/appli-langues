import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { leconSchema, type Lecon } from '../src/content/lecon';
import {
  choisirContexte,
  cleExpression,
  comparerSaisie,
  contextesParItem,
  localiser,
  type Contexte,
} from '../src/contexte';

function lecons(langue: string): Lecon[] {
  const dir = join('content', langue);
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => leconSchema.parse(JSON.parse(readFileSync(join(dir, f), 'utf8'))));
}

describe('mots-clés', () => {
  it('retire les petits suffixes de fin', () => {
    expect(cleExpression('Isem-ik?')).toEqual(['isem']);
    expect(cleExpression('Ẓriɣ-t.')).toEqual(['ẓriɣ']);
    expect(cleExpression('D gma.')).toEqual(['d', 'gma']);
  });
  it('refuse une expression sans vrai mot', () => {
    expect(cleExpression('Ya!')).toBeNull();
  });
  it('localise la suite de mots et donne ses positions', () => {
    const p = 'D gma-k wa?';
    const pos = localiser(p, ['d', 'gma']);
    expect(pos && p.slice(pos.debut, pos.fin)).toBe('D gma');
    expect(localiser('Aru isem-ik.', ['isem'])).toEqual({ debut: 4, fin: 8 });
    expect(localiser('Azul a Tom.', ['gma'])).toBeNull();
  });
});

describe('contextes à partir des leçons de kabyle', () => {
  const kab = lecons('kab');
  const parItem = contextesParItem(kab, 'kab');

  it('trouve des phrases de contexte pour une bonne partie des expressions courtes', () => {
    expect(parItem.size).toBeGreaterThanOrEqual(40);
  });

  it("chaque contexte contient bien le mot, n'est pas la phrase de la carte et a sa traduction", () => {
    const expr = new Map(kab.flatMap((l) => l.expressions).map((e) => [e.id, e]));
    for (const [id, liste] of parItem) {
      const cle = cleExpression(expr.get(id)!.cible)!;
      expect(liste.length).toBeLessThanOrEqual(4);
      for (const c of liste) {
        expect(c.fr.length).toBeGreaterThan(0);
        expect(localiser(c.cible, cle)).toEqual({ debut: c.debut, fin: c.fin });
        expect(c.cible).not.toBe(expr.get(id)!.cible);
      }
    }
  });

  it("n'invente rien pour les autres langues", () => {
    expect(contextesParItem(kab, 'ar').size).toBe(0);
  });
});

describe('choix du contexte', () => {
  const ctx: Contexte[] = [0, 1, 2].map((i) => ({ cible: `phrase ${i}`, fr: 'x', debut: 0, fin: 6 }));
  it('carte classique à la 1re révision puis une fois sur trois', () => {
    expect(choisirContexte(ctx, 0)).toBeUndefined();
    expect(choisirContexte(ctx, 3)).toBeUndefined();
    expect(choisirContexte(ctx, 6)).toBeUndefined();
  });
  it('fait tourner les contextes entre-temps', () => {
    const vus = [1, 2, 4, 5, 7, 8].map((r) => choisirContexte(ctx, r)!.cible);
    expect(new Set(vus).size).toBe(3);
  });
  it('rien sans contexte', () => {
    expect(choisirContexte(undefined, 1)).toBeUndefined();
    expect(choisirContexte([], 1)).toBeUndefined();
  });
});

describe('correction de la saisie', () => {
  it('exact, proche, faux, vide', () => {
    expect(comparerSaisie('Yelha', 'yelha')).toBe('exact');
    expect(comparerSaisie('ččiɣ', 'ččiɣ')).toBe('exact');
    expect(comparerSaisie('cciɣ', 'ččiɣ')).toBe('proche');
    expect(comparerSaisie('cigh', 'ččiɣ')).toBe('faux');
    expect(comparerSaisie('ccigh', 'ččiɣ')).toBe('proche');
    expect(comparerSaisie('yelhaa', 'yelha')).toBe('faux');
    expect(comparerSaisie('  ', 'yelha')).toBe('vide');
  });
});
