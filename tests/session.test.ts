import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { LanguesDB } from '../src/db/db';
import type { Card, Progress } from '../src/db/schema';
import { nouvelleCarte, noterCarte } from '../src/srs/fsrs';
import {
  choisirCartes,
  derniereLecon,
  espacerMemeMot,
  resumerRevision,
  TAILLE_SESSION,
} from '../src/srs/session';

const T = Date.UTC(2026, 11, 14, 12);
const JOUR = 86_400_000;
const id = (n: number) => `ar.vocab.test.${String(n).padStart(4, '0')}`;
const aucun = new Set<string>();
const sansHasard = () => 0.5;

function carte(n: number, dansJours = 0, sens: Card['sens'] = 'cible-fr'): Card {
  const c = nouvelleCarte('ar', id(n), sens, T);
  c.fsrs.due = T + dansJours * JOUR;
  return c;
}

describe('choix des cartes d\'une session', () => {
  it('« tout » : seulement les cartes dues, au plus TAILLE_SESSION', () => {
    const cartes = [
      ...Array.from({ length: 30 }, (_, i) => carte(i, -1)),
      ...Array.from({ length: 5 }, (_, i) => carte(100 + i, 3)),
    ];
    const r = choisirCartes(cartes, 'tout', aucun, T, TAILLE_SESSION, sansHasard);
    expect(r).toHaveLength(TAILLE_SESSION);
    expect(r.every((c) => c.fsrs.due <= T)).toBe(true);
  });

  it('« tout » : les cartes les plus en retard passent en premier', () => {
    const cartes = Array.from({ length: 25 }, (_, i) => carte(i, -(i + 1)));
    const ids = new Set(choisirCartes(cartes, 'tout', aucun, T, 20, sansHasard).map((c) => c.itemId));
    for (let i = 5; i < 25; i++) expect(ids.has(id(i))).toBe(true);
    for (let i = 0; i < 5; i++) expect(ids.has(id(i))).toBe(false);
  });

  it('« derniere » : les mots de la leçon, même s\'ils ne sont pas encore dus', () => {
    const cartes = [carte(1, 5), carte(2, 9), carte(3, 2), carte(4, -1)];
    const r = choisirCartes(cartes, 'derniere', new Set([id(1), id(2), id(3)]), T, 20, sansHasard);
    expect(r.map((c) => c.itemId).sort()).toEqual([id(1), id(2), id(3)]);
  });

  it('ignore les cartes suspendues et supprimées', () => {
    const a = carte(1);
    const b: Card = { ...carte(2), suspendue: true };
    const c: Card = { ...carte(3), deletedAt: T };
    expect(choisirCartes([a, b, c], 'tout', aucun, T, 20, sansHasard)).toEqual([a]);
  });

  it('ne place pas côte à côte les deux sens d\'un même mot', () => {
    const r = espacerMemeMot([
      carte(1, 0, 'cible-fr'), carte(1, 0, 'fr-cible'),
      carte(2, 0, 'cible-fr'), carte(2, 0, 'fr-cible'),
    ]);
    expect(r).toHaveLength(4);
    for (let i = 1; i < r.length; i++) expect(r[i].itemId).not.toBe(r[i - 1].itemId);
  });
});

describe('résumé et dernière leçon', () => {
  const p = (uniteId: string, derniereActivite: number, activites: string[]): Progress => ({
    id: `ar:${uniteId}`, langue: 'ar', uniteId, statut: 'en-cours', derniereActivite, activites, updatedAt: derniereActivite,
  });

  it('choisit la leçon la plus récente dont le vocabulaire est dans les flashcards', () => {
    const r = derniereLecon([
      p('ar.lecon.01', 100, ['expressions']),
      p('ar.lecon.02', 300, ['dialogue']),
      p('ar.lecon.03', 200, ['expressions']),
    ]);
    expect(r?.uniteId).toBe('ar.lecon.03');
    expect(derniereLecon([])).toBeNull();
  });

  it('compte les cartes dues et donne la prochaine échéance', () => {
    const r = resumerRevision([carte(1, -1), carte(2, 0), carte(3, 2), carte(4, 5)], T);
    expect(r).toEqual({ suivies: 4, dues: 2, prochaine: T + 2 * JOUR });
  });
});

describe('espacement', () => {
  it('l\'écart entre deux révisions s\'allonge à chaque réponse « Bien »', async () => {
    const db = new LanguesDB('srs-' + Math.random());
    let c = nouvelleCarte('ar', id(1), 'cible-fr', T);
    await db.cards.put(c);
    let now = T;
    const jours: number[] = [];
    for (let i = 0; i < 5; i++) {
      c = await noterCarte(db, c, 3, 1500, now);
      jours.push(Math.round((c.fsrs.due - now) / JOUR));
      now = c.fsrs.due;
    }
    console.log('Intervalles (jours) après 5 « Bien » :', jours.join(' → '));
    expect(jours[0]).toBeGreaterThanOrEqual(2);
    expect(jours[0]).toBeLessThanOrEqual(4);
    for (let i = 1; i < jours.length; i++) expect(jours[i]).toBeGreaterThan(jours[i - 1]);
  });
});
