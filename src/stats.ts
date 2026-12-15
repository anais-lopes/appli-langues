import type { Attempt, Card, Competence, Langue, Progress } from './db/schema';
import type { Lecon } from './content/lecon';
import type { VocabItem } from './content/schema';
import { activitesDe } from './progression';
import { estCarteGrammaire, type Famille } from './grammaire';
import { estFaible, resumerRevision, type ModeRevision } from './srs/session';

/**
 * Statistiques de progression et plan d'apprentissage.
 * Tout est calculé à partir de tes données locales (cartes FSRS, tentatives, progression des leçons).
 *
 * Maîtrise d'une carte : sa « stabilité » FSRS (en jours) rapportée à 21 jours.
 * Avec les réglages de l'appli, une carte atteint ce seuil après environ 3 révisions réussies.
 */

export const JOURS_MAITRISE = 21;
export const SEUIL_MAITRISE = 80;
export const SEUIL_CONSOLIDER = 55;
export const MIN_ESSAIS = 5;

const actif = (c: Card): boolean => !c.suspendue && !c.deletedAt;
const moyenne = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;
const pct = (x: number): number => Math.round(100 * x);
const s = (n: number): string => (n > 1 ? 's' : '');

/** 0 (jamais révisée) à 1 (bien ancrée). */
export function maitriseCarte(c: Card): number {
  return c.fsrs.reps > 0 ? Math.min(1, c.fsrs.stability / JOURS_MAITRISE) : 0;
}

/* ---------- état d'un mot ---------- */

export type EtatMot = 'nouveau' | 'a-travailler' | 'en-cours' | 'maitrise';

/** État d'un mot d'après ses cartes (une par sens). */
export function etatMot(cartes: readonly Card[]): EtatMot {
  const a = cartes.filter(actif);
  if (!a.some((c) => c.fsrs.reps > 0)) return 'nouveau';
  const m = moyenne(a.map(maitriseCarte));
  if (m >= 0.8) return 'maitrise';
  if (a.some(estFaible) && m < 0.5) return 'a-travailler';
  return 'en-cours';
}

/* ---------- tentatives ---------- */

/** Les ids d'exercices sont de la forme « ar03.q1 » : langue + numéro de leçon. */
export function numeroLeconDe(itemId: string): { langue: Langue; numero: number } | null {
  const m = /^(es|kab|ar)(\d{2})\./.exec(itemId);
  return m ? { langue: m[1] as Langue, numero: Number(m[2]) } : null;
}

/** Garde la dernière tentative de chaque exercice (c'est elle qui reflète ce que tu sais maintenant). */
export function dernieresTentatives(attempts: readonly Attempt[]): Attempt[] {
  const m = new Map<string, Attempt>();
  for (const a of attempts) {
    const p = m.get(a.itemId);
    if (!p || a.date > p.date) m.set(a.itemId, a);
  }
  return [...m.values()];
}

/* ---------- compétences ---------- */

export type NiveauCompetence = 'maitrisee' | 'en-progres' | 'a-travailler' | 'non-evaluee';

export const LIBELLES_COMPETENCE: Record<Competence, string> = {
  vocabulaire: 'Vocabulaire',
  grammaire: 'Grammaire',
  lecture: 'Compréhension écrite',
  ecoute: 'Compréhension orale',
  'expression-ecrite': 'Expression écrite',
  'expression-orale': 'Expression orale',
  revision: 'Révision',
  autre: 'Autre',
};

export interface StatCompetence {
  competence: Competence;
  libelle: string;
  /** 0-100, ou null si pas assez de données. */
  score: number | null;
  /** Nombre de réponses (ou de cartes) sur lesquelles le score repose. */
  essais: number;
  niveau: NiveauCompetence;
  /** Ce sur quoi repose le score. */
  base: string;
}

function niveauDe(score: number | null, essais: number, minEssais: number): NiveauCompetence {
  if (score === null || essais < minEssais) return 'non-evaluee';
  if (score >= SEUIL_MAITRISE) return 'maitrisee';
  if (score >= 60) return 'en-progres';
  return 'a-travailler';
}

/* ---------- leçons ---------- */

export type StatutLecon = 'pas-commencee' | 'en-cours' | 'a-revoir' | 'a-consolider' | 'maitrisee';

export interface StatLecon {
  lecon: Lecon;
  /** 0 à 1 : part des activités terminées. */
  avancement: number;
  activitesFaites: number;
  activitesTotal: number;
  /** % d'exercices réussis (dernière tentative de chaque exercice), ou null. */
  reussite: number | null;
  /** Maîtrise des mots de la leçon en flashcards (0-100), ou null si pas encore révisés. */
  cartes: number | null;
  /** Moyenne de reussite et cartes, ou null. */
  score: number | null;
  /** Réussite par compétence (0-100). */
  parCompetence: Partial<Record<Competence, number>>;
  statut: StatutLecon;
}

/* ---------- plan d'apprentissage ---------- */

export type Action = { type: 'reviser'; mode: ModeRevision; ids?: string[]; famille?: Famille } | { type: 'lecon'; leconId: string };

export interface Suggestion {
  id: string;
  icone: string;
  titre: string;
  detail: string;
  bouton: string;
  action: Action;
}

export interface MotDifficile {
  item: VocabItem;
  lapses: number;
  difficulty: number;
  leconNumero: number | null;
  leconTitre: string | null;
}

export interface ResumeStats {
  lecons: number;
  maitrisees: number;
  aRevoir: number;
  motsSuivis: number;
  motsMaitrises: number;
  cartesDues: number;
}

export interface ResultatStats {
  competences: StatCompetence[];
  lecons: StatLecon[];
  motsDifficiles: MotDifficile[];
  nbMotsDifficiles: number;
  resume: ResumeStats;
  suggestions: Suggestion[];
}

export interface DonneesStats {
  langue: Langue;
  lecons: readonly Lecon[];
  progs: ReadonlyMap<string, Progress>;
  attempts: readonly Attempt[];
  cards: readonly Card[];
  items: ReadonlyMap<string, VocabItem>;
  now?: number;
}

function statLecons(d: DonneesStats, attempts: readonly Attempt[], cartes: readonly Card[]): StatLecon[] {
  return [...d.lecons]
    .sort((a, b) => a.numero - b.numero)
    .map((lecon) => {
      const acts = activitesDe(lecon);
      const p = d.progs.get(lecon.leconId);
      const faites = acts.filter((a) => p?.activites?.includes(a.cle)).length;
      const avancement = acts.length ? faites / acts.length : 0;

      const dern = dernieresTentatives(attempts.filter((a) => numeroLeconDe(a.itemId)?.numero === lecon.numero));
      const reussite = dern.length ? pct(dern.filter((a) => a.correct).length / dern.length) : null;
      const parCompetence: Partial<Record<Competence, number>> = {};
      for (const comp of new Set(dern.map((a) => a.competence))) {
        const g = dern.filter((a) => a.competence === comp);
        parCompetence[comp] = pct(g.filter((a) => a.correct).length / g.length);
      }

      const ids = new Set(lecon.expressions.map((e) => e.id));
      const cs = cartes.filter((c) => c.itemId && ids.has(c.itemId));
      const flash = cs.some((c) => c.fsrs.reps > 0) ? pct(moyenne(cs.map(maitriseCarte))) : null;

      const composantes = [reussite, flash].filter((x): x is number => x !== null);
      const score = composantes.length ? Math.round(moyenne(composantes)) : null;

      let statut: StatutLecon;
      if (faites === 0) statut = 'pas-commencee';
      else if (avancement < 1) statut = 'en-cours';
      else if (score === null) statut = 'a-consolider';
      else if (score >= SEUIL_MAITRISE) statut = 'maitrisee';
      else if (score >= SEUIL_CONSOLIDER) statut = 'a-consolider';
      else statut = 'a-revoir';

      return { lecon, avancement, activitesFaites: faites, activitesTotal: acts.length, reussite, cartes: flash, score, parCompetence, statut };
    });
}

function statCompetences(d: DonneesStats, attempts: readonly Attempt[], cartes: readonly Card[], cartesGram: readonly Card[]): StatCompetence[] {
  const depuisTentatives = (competence: Competence, base: string): StatCompetence => {
    const r = attempts.filter((a) => a.competence === competence).sort((a, b) => b.date - a.date).slice(0, 60);
    const score = r.length ? pct(r.filter((a) => a.correct).length / r.length) : null;
    return { competence, libelle: LIBELLES_COMPETENCE[competence], score, essais: r.length, niveau: niveauDe(score, r.length, MIN_ESSAIS), base };
  };

  const revues = cartes.filter((c) => c.fsrs.reps > 0);
  const scoreVoc = revues.length ? pct(moyenne(revues.map(maitriseCarte))) : null;
  const vocabulaire: StatCompetence = {
    competence: 'vocabulaire',
    libelle: LIBELLES_COMPETENCE.vocabulaire,
    score: scoreVoc,
    essais: revues.length,
    niveau: niveauDe(scoreVoc, revues.length, 8),
    base: 'Tes flashcards : une carte compte davantage à chaque révision réussie.',
  };

  const avecGrammaire = d.lecons.filter((l) => l.grammaire.length > 0);
  const gFaites = avecGrammaire.filter((l) => d.progs.get(l.leconId)?.activites?.includes('grammaire')).length;
  // pas d'exercice noté : on ne peut parler ni de maîtrise ni de difficulté
  const niveauGram: NiveauCompetence = gFaites > 0 ? 'en-progres' : 'non-evaluee';
  const grevues = cartesGram.filter((c) => c.fsrs.reps > 0);
  const scoreCartesGram = grevues.length ? pct(moyenne(grevues.map(maitriseCarte))) : null;
  const grammaire: StatCompetence =
    scoreCartesGram !== null
      ? {
          competence: 'grammaire',
          libelle: LIBELLES_COMPETENCE.grammaire,
          score: scoreCartesGram,
          essais: grevues.length,
          niveau: niveauDe(scoreCartesGram, grevues.length, 8),
          base: 'Tes cartes de grammaire et de conjugaison : une carte compte davantage à chaque révision réussie.',
        }
      : {
          competence: 'grammaire',
          libelle: LIBELLES_COMPETENCE.grammaire,
          score: null,
          essais: gFaites,
          niveau: niveauGram,
          base: gFaites > 0
            ? 'Leçons de grammaire lues. Révise-les dans Révision > Grammaire pour mesurer ta maîtrise.'
            : 'Pas encore de leçon de grammaire terminée.',
        };

  const ecrite: StatCompetence = {
    competence: 'expression-ecrite',
    libelle: LIBELLES_COMPETENCE['expression-ecrite'],
    score: null,
    essais: 0,
    niveau: 'non-evaluee',
    base: 'Pas encore d\'exercices d\'écriture dans l\'appli.',
  };

  return [
    vocabulaire,
    depuisTentatives('ecoute', 'Réussite à tes derniers exercices d\'écoute.'),
    depuisTentatives('lecture', 'Réussite à tes derniers exercices de lecture.'),
    depuisTentatives('expression-orale', 'Réussite aux mises en situation.'),
    grammaire,
    ecrite,
  ];
}

export function motsDifficiles(
  cartes: readonly Card[],
  items: ReadonlyMap<string, VocabItem>,
  lecons: readonly Lecon[],
  limite = 8,
): { liste: MotDifficile[]; total: number } {
  const lecon = new Map<string, Lecon>();
  for (const l of lecons) for (const e of l.expressions) lecon.set(e.id, l);

  const parMot = new Map<string, { lapses: number; difficulty: number }>();
  for (const c of cartes) {
    if (!actif(c) || !c.itemId || !items.has(c.itemId) || !estFaible(c)) continue;
    const p = parMot.get(c.itemId) ?? { lapses: 0, difficulty: 0 };
    parMot.set(c.itemId, { lapses: Math.max(p.lapses, c.fsrs.lapses), difficulty: Math.max(p.difficulty, c.fsrs.difficulty) });
  }
  const tous = [...parMot.entries()]
    .map(([id, v]) => ({
      item: items.get(id)!,
      lapses: v.lapses,
      difficulty: v.difficulty,
      leconNumero: lecon.get(id)?.numero ?? null,
      leconTitre: lecon.get(id)?.titre ?? null,
    }))
    .sort((a, b) => b.lapses - a.lapses || b.difficulty - a.difficulty);
  return { liste: tous.slice(0, limite), total: tous.length };
}

function suggerer(
  stats: StatLecon[],
  competences: StatCompetence[],
  dues: number,
  nbDifficiles: number,
  gram: { dues: number; faibles: number },
): Suggestion[] {
  const r: Suggestion[] = [];
  const ouvrir = (l: StatLecon): Action => ({ type: 'lecon', leconId: l.lecon.leconId });
  const motsDe = (l: StatLecon): string[] => l.lecon.expressions.map((e) => e.id);

  if (dues > 0) {
    r.push({
      id: 'dues', icone: '🔁', titre: `Révise tes ${dues} carte${s(dues)} du jour`,
      detail: 'Les révisions espacées fixent le vocabulaire : le mieux est de les faire chaque jour.',
      bouton: 'Réviser', action: { type: 'reviser', mode: 'tout' },
    });
  }

  if (gram.dues > 0) {
    r.push({
      id: 'dues-grammaire', icone: '✏️', titre: `Révise ta grammaire : ${gram.dues} carte${s(gram.dues)}`,
      detail: 'Règles et phrases types des leçons déjà faites.',
      bouton: 'Réviser', action: { type: 'reviser', mode: 'tout', famille: 'grammaire' },
    });
  }

  const description = (l: StatLecon): { texte: string; cartesFaibles: boolean } => {
    const cartesFaibles = l.cartes !== null && (l.reussite === null || l.cartes < l.reussite);
    const parties = [l.reussite !== null ? `exercices ${l.reussite} %` : null, l.cartes !== null ? `mots ${l.cartes} %` : null].filter(Boolean);
    return { texte: `${parties.join(' · ')} — ${cartesFaibles ? 'révise ses mots en flashcards.' : 'refais ses exercices.'}`, cartesFaibles };
  };

  const parScore = (statut: StatutLecon) =>
    stats.filter((l) => l.statut === statut).sort((a, b) => (a.score ?? 0) - (b.score ?? 0));

  for (const l of parScore('a-revoir').slice(0, 2)) {
    const { texte, cartesFaibles } = description(l);
    r.push({
      id: `revoir-${l.lecon.leconId}`, icone: '⚠️', titre: `Revois la leçon ${l.lecon.numero} : ${l.lecon.titre}`,
      detail: texte, bouton: cartesFaibles ? 'Réviser ses mots' : 'Ouvrir la leçon',
      action: cartesFaibles ? { type: 'reviser', mode: 'lecon', ids: motsDe(l) } : ouvrir(l),
    });
  }

  const consolider = parScore('a-consolider')[0];
  if (consolider) {
    const { texte, cartesFaibles } = description(consolider);
    r.push({
      id: `consolider-${consolider.lecon.leconId}`, icone: '🧱', titre: `Consolide la leçon ${consolider.lecon.numero} : ${consolider.lecon.titre}`,
      detail: consolider.score !== null ? texte : 'Fais ses exercices et révise ses mots pour la valider.',
      bouton: cartesFaibles ? 'Réviser ses mots' : 'Ouvrir la leçon',
      action: cartesFaibles ? { type: 'reviser', mode: 'lecon', ids: motsDe(consolider) } : ouvrir(consolider),
    });
  }

  const faible = competences.filter((c) => c.niveau === 'a-travailler').sort((a, b) => (a.score ?? 0) - (b.score ?? 0))[0];
  if (faible) {
    if (faible.competence === 'grammaire') {
      r.push({
        id: 'comp-grammaire', icone: '🎯', titre: 'Travaille ta grammaire',
        detail: `Maîtrise de tes règles et phrases types : ${faible.score} %.`,
        bouton: 'Réviser', action: { type: 'reviser', mode: gram.faibles > 0 ? 'faibles' : 'tout', famille: 'grammaire' },
      });
    } else if (faible.competence === 'vocabulaire') {
      r.push({
        id: 'comp-vocabulaire', icone: '📖', titre: 'Travaille ton vocabulaire',
        detail: `Maîtrise des mots : ${faible.score} %. Les révisions régulières sont le meilleur remède.`,
        bouton: 'Réviser', action: { type: 'reviser', mode: nbDifficiles > 0 ? 'faibles' : 'tout' },
      });
    } else {
      const pire = stats
        .filter((l) => l.parCompetence[faible.competence] !== undefined)
        .sort((a, b) => (a.parCompetence[faible.competence] ?? 0) - (b.parCompetence[faible.competence] ?? 0))[0];
      if (pire) {
        r.push({
          id: `comp-${faible.competence}`, icone: '🎯', titre: `Travaille : ${faible.libelle.toLowerCase()}`,
          detail: `Réussite : ${faible.score} % sur tes derniers exercices. Le plus difficile : la leçon ${pire.lecon.numero} (${pire.parCompetence[faible.competence]} %).`,
          bouton: 'Ouvrir la leçon', action: ouvrir(pire),
        });
      }
    }
  }

  if (nbDifficiles >= 3) {
    r.push({
      id: 'difficiles', icone: '💪', titre: `Retravaille tes ${nbDifficiles} mots difficiles`,
      detail: 'Ce sont les mots que tu as oubliés ou jugés difficiles.',
      bouton: 'Réviser', action: { type: 'reviser', mode: 'faibles' },
    });
  }

  const enCours = stats.find((l) => l.statut === 'en-cours');
  if (enCours) {
    r.push({
      id: `suite-${enCours.lecon.leconId}`, icone: '▶️', titre: `Termine la leçon ${enCours.lecon.numero} : ${enCours.lecon.titre}`,
      detail: `${enCours.activitesFaites} activité${s(enCours.activitesFaites)} sur ${enCours.activitesTotal} terminée${s(enCours.activitesFaites)}.`,
      bouton: 'Continuer', action: ouvrir(enCours),
    });
  }
  const suivante = stats.find((l) => l.statut === 'pas-commencee');
  if (suivante) {
    r.push({
      id: `nouvelle-${suivante.lecon.leconId}`, icone: '✨', titre: `Continue avec la leçon ${suivante.lecon.numero} : ${suivante.lecon.titre}`,
      detail: suivante.lecon.resume, bouton: 'Commencer', action: ouvrir(suivante),
    });
  }
  return r.slice(0, 5);
}

export function calculerStats(d: DonneesStats): ResultatStats {
  const now = d.now ?? Date.now();
  const attempts = d.attempts.filter((a) => a.langue === d.langue && !a.deletedAt);
  const cartes = d.cards.filter((c) => c.langue === d.langue && actif(c) && c.itemId && d.items.has(c.itemId));

  const lecons = statLecons(d, attempts, cartes);
  const cartesGram = d.cards.filter((c) => c.langue === d.langue && actif(c) && estCarteGrammaire(c));
  const competences = statCompetences(d, attempts, cartes, cartesGram);
  const { liste, total } = motsDifficiles(cartes, d.items, d.lecons);
  const dues = resumerRevision(cartes, now).dues;

  const parMot = new Map<string, Card[]>();
  for (const c of cartes) {
    const id = c.itemId as string;
    parMot.set(id, [...(parMot.get(id) ?? []), c]);
  }
  const resume: ResumeStats = {
    lecons: lecons.length,
    maitrisees: lecons.filter((l) => l.statut === 'maitrisee').length,
    aRevoir: lecons.filter((l) => l.statut === 'a-revoir').length,
    motsSuivis: parMot.size,
    motsMaitrises: [...parMot.values()].filter((cs) => etatMot(cs) === 'maitrise').length,
    cartesDues: dues,
  };

  return { competences, lecons, motsDifficiles: liste, nbMotsDifficiles: total, resume, suggestions: suggerer(lecons, competences, dues, total, { dues: resumerRevision(cartesGram, now).dues, faibles: cartesGram.filter(estFaible).length }) };
}
