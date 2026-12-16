import { describe, expect, it } from 'vitest';
import type { ReviewLog, Segment } from '../src/db/schema';
import { activitesFaites, cleJour, grille, parJour, serie } from '../src/habitudes';
import { fichierRappel } from '../src/rappel';

const T = new Date(2026, 11, 16, 12).getTime();
const seg = (id: string, debut: number, competence: Segment['competence'], dureeActiveMs = 60_000): Segment => ({
  id, debut, competence, dureeActiveMs, sessionId: 's', langue: 'ar', updatedAt: debut,
});
const note = (date: number): ReviewLog => ({ id: String(date), cardId: 'c', note: 3, date, etatAvant: 0, ms: 1, updatedAt: date });

describe('suivi d\'habitude', () => {
  it('compte les sessions notées et les activités de 30 s ou plus', () => {
    const a = activitesFaites(
      [seg('1', T, 'revision'), seg('2', T + 100, 'revision'), seg('3', T + 200, 'ecoute'), seg('4', T + 300, 'lecture', 5_000)],
      [note(T + 110), note(T + 120)],
    );
    expect(a.map((x) => x.type)).toEqual(['revision', 'lecon']);
    expect(parJour(a).get(cleJour(T))).toEqual({ revisions: 1, lecons: 1 });
  });

  it('grille du lundi au dimanche et série de jours', () => {
    const g = grille(12, T);
    expect(g).toHaveLength(12);
    expect(g[11][0].getDay()).toBe(1);
    expect(g[11].map((d) => cleJour(d))).toContain(cleJour(T));
    const j = { revisions: 1, lecons: 0 };
    expect(serie(new Map([['2026-12-15', j], ['2026-12-14', j]]), T)).toBe(2);
    expect(serie(new Map([['2026-12-13', j]]), T)).toBe(0);
  });

  it('rappel quotidien à l\'heure choisie', () => {
    const ics = fichierRappel('07:30', 'https://exemple.test/', new Date(T));
    expect(ics).toContain('DTSTART:20261216T073000');
    expect(ics).toContain('RRULE:FREQ=DAILY');
  });
});
