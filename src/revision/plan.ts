import type { Attempt, Card, Langue } from '../db/schema';
import type { Lecon } from '../content/lecon';
import { cleExpression, localiser, phrasesDesLecons, type Phrase } from '../contexte';
import { espacerMemeMot, estFaible, melanger } from '../srs/session';

/**
 * Plan d'une session de révision de durée choisie (5 à 30 min).
 * Une session mélange :
 *  - des cartes (vocabulaire, grammaire) : ce que l'algorithme demande de revoir ;
 *  - des phrases à assembler (français → langue apprise) ;
 *  - des phrases à comprendre (QCM).
 * Les phrases viennent toutes des leçons (aucune n'est inventée). La difficulté monte par paliers :
 * on passe au palier suivant quand le palier courant est réussi à 75 % sur les 12 dernières tentatives.
 */

export const DUREES_MINUTES = [5, 10, 15, 20, 25, 30] as const;

/** Durée estimée de chaque type d'étape (secondes), pour remplir la durée choisie. */
export const COUT = {
  carte: 18,
  qcm: 15,
  assemblage: { 1: 30, 2: 40, 3: 55 } as Record<Niveau, number>,
  ecoute: { 1: 20, 2: 25, 3: 45, 4: 60 } as Record<Palier, number>,
};

export type Niveau = 1 | 2 | 3;
/** Écoute : 1 = court (QCM), 2 = phrase (QCM), 3 = remettre les mots dans l'ordre, 4 = dictée. */
export type Palier = 1 | 2 | 3 | 4;

export interface PhraseEtudiee extends Phrase {
  id: string;
  mots: string[];
  niveau: Niveau;
  /** ids des expressions des leçons qui apparaissent dans la phrase. */
  items: string[];
}

export type Etape =
  | { genre: 'carte'; carte: Card }
  | { genre: 'assemblage'; phrase: PhraseEtudiee }
  | { genre: 'qcm'; phrase: PhraseEtudiee; options: string[] }
  /** Écoute d'une phrase enregistrée ; `options` seulement aux paliers 1 et 2 (QCM). */
  | { genre: 'ecoute'; phrase: PhraseEtudiee; niveau: Palier; options?: string[] };

/** Une phrase convient à un palier d'écoute selon sa longueur (et si elle a un enregistrement). */
export function convientEcoute(p: Pick<PhraseEtudiee, 'mots' | 'audio'>, niveau: Palier): boolean {
  if (!p.audio) return false;
  const n = p.mots.length;
  return niveau === 1 ? n <= 4 : niveau === 2 ? n >= 5 && n <= 9 : niveau === 3 ? n >= 3 && n <= 9 : n >= 2 && n <= 7;
}

export const niveauDePhrase = (nbMots: number): Niveau => (nbMots <= 4 ? 1 : nbMots <= 7 ? 2 : 3);

function empreinte(t: string): string {
  let h = 5381;
  for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export const idPhrase = (langue: Langue, clePhrase: string): string => `${langue}.phrase.${empreinte(clePhrase)}`;

/** Les phrases des leçons qui contiennent au moins une expression déjà apprise (qui a une carte). */
export function phrasesEtudiables(lecons: readonly Lecon[], langue: Langue, itemsAvecCarte: ReadonlySet<string>): PhraseEtudiee[] {
  const delaLangue = lecons.filter((l) => l.langue === langue);
  const expressions = delaLangue
    .flatMap((l) => l.expressions)
    .filter((e) => itemsAvecCarte.has(e.id))
    .map((e) => ({ id: e.id, cle: cleExpression(e.cible) }))
    .filter((e): e is { id: string; cle: string[] } => e.cle !== null);
  const r: PhraseEtudiee[] = [];
  for (const p of phrasesDesLecons(delaLangue)) {
    const items = expressions.filter((e) => localiser(p.cible, e.cle)).map((e) => e.id);
    if (items.length === 0) continue;
    const mots = p.cible.trim().split(/\s+/);
    r.push({ ...p, id: idPhrase(langue, p.clePhrase), mots, niveau: niveauDePhrase(mots.length), items });
  }
  return r;
}

/**
 * Palier débloqué pour un type d'exercice (« assemblage », « qcm »…) : on monte d'un palier quand
 * les 12 dernières tentatives du palier courant (au moins 8) sont réussies à 75 % ou plus.
 */
export function niveauDebloque(attempts: readonly Attempt[], type: string, max: 3 | 4 = 3): Palier {
  let niveau: Palier = 1;
  for (const n of [1, 2, 3] as const) {
    if (n >= max) break;
    const recentes = attempts
      .filter((a) => a.type === `${type}-n${n}`)
      .sort((a, b) => b.date - a.date)
      .slice(0, 12);
    const reussies = recentes.filter((a) => a.correct).length;
    if (recentes.length >= 8 && reussies / recentes.length >= 0.75) niveau = (n + 1) as Palier;
    else break;
  }
  return niveau;
}

const JOUR = 86_400_000;

interface Parametres {
  minutes: number;
  now: number;
  /** Cartes de la langue qui existent dans le contenu (vocabulaire et grammaire). */
  cartes: readonly Card[];
  phrases: readonly PhraseEtudiee[];
  attempts: readonly Attempt[];
  hasard?: () => number;
}

const active = (c: Card): boolean => !c.suspendue && !c.deletedAt;

function coutEtape(e: Etape): number {
  return e.genre === 'carte'
    ? COUT.carte
    : e.genre === 'qcm'
      ? COUT.qcm
      : e.genre === 'ecoute'
        ? COUT.ecoute[e.niveau]
        : COUT.assemblage[e.phrase.niveau];
}

/** Distracteurs d'un QCM : les traductions de phrases de longueur proche, différentes de la bonne. */
function optionsQcm(p: PhraseEtudiee, toutes: readonly PhraseEtudiee[], hasard: () => number): string[] | null {
  const autres = toutes
    .filter((q) => q.id !== p.id && q.fr.trim().toLowerCase() !== p.fr.trim().toLowerCase())
    .sort((a, b) => Math.abs(a.fr.length - p.fr.length) - Math.abs(b.fr.length - p.fr.length));
  const proches = melanger(autres.slice(0, 10), hasard).slice(0, 3);
  const uniques = [...new Set(proches.map((q) => q.fr))];
  return uniques.length >= 3 ? [p.fr, ...uniques] : null;
}

/** Construit la liste d'étapes d'une session : un peu plus que la durée demandée, la session s'arrête à l'horloge. */
export function construireSession({ minutes, now, cartes, phrases, attempts, hasard = Math.random }: Parametres): Etape[] {
  const budget = minutes * 60 * 1.25;
  const actives = cartes.filter(active);

  // 1. cartes : d'abord celles à revoir, puis (si besoin) les prochaines échéances
  const dues = actives.filter((c) => c.fsrs.due <= now).sort((a, b) => a.fsrs.due - b.fsrs.due);
  const faibles = actives.filter((c) => c.fsrs.due > now && estFaible(c));
  const avance = actives.filter((c) => c.fsrs.due > now && !estFaible(c)).sort((a, b) => a.fsrs.due - b.fsrs.due);

  // 2. phrases : celles qui contiennent des cartes à revoir ou fragiles passent d'abord
  const cartesParItem = new Map<string, Card[]>();
  actives.forEach((c) => c.itemId && cartesParItem.set(c.itemId, [...(cartesParItem.get(c.itemId) ?? []), c]));
  const vues = new Map<string, number>();
  attempts.forEach((a) => vues.set(a.itemId, Math.max(vues.get(a.itemId) ?? 0, a.date)));
  const maxAssemblage = niveauDebloque(attempts, 'assemblage') as Niveau;
  const maxQcm = niveauDebloque(attempts, 'qcm') as Niveau;
  const maxEcoute = niveauDebloque(attempts, 'ecoute', 4);

  const note = (p: PhraseEtudiee, niveauMax: Niveau | null): number => {
    let s = hasard();
    for (const id of p.items) {
      for (const c of cartesParItem.get(id) ?? []) {
        if (c.fsrs.due <= now) s += 2;
        else if (estFaible(c)) s += 2;
        else s += 0.3;
      }
    }
    if (p.niveau === niveauMax) s += 1.5; // on s'exerce surtout au palier le plus haut débloqué
    const derniere = vues.get(p.id);
    if (derniere && now - derniere < 2 * JOUR) s -= 6;
    return s;
  };

  /** Palier d'écoute proposé : surtout le plus haut débloqué, parfois un palier plus facile pour consolider. */
  const palierChoisi = (): Palier => {
    if (maxEcoute === 1 || hasard() < 0.5) return maxEcoute;
    return (1 + Math.floor(hasard() * (maxEcoute - 1))) as Palier;
  };
  const ecoutables = phrases
    .filter((p) => p.audio)
    .map((p) => ({ p, s: note(p, null) }))
    .sort((a, b) => b.s - a.s);

  const assemblables = phrases
    .filter((p) => p.mots.length >= 3 && p.niveau <= maxAssemblage)
    .map((p) => ({ p, s: note(p, maxAssemblage) }))
    .sort((a, b) => b.s - a.s);
  const comprehensibles = phrases
    .filter((p) => p.niveau <= maxQcm)
    .map((p) => ({ p, s: note(p, maxQcm) }))
    .sort((a, b) => b.s - a.s);

  const exercices: Etape[] = [];
  const utilisees = new Set<string>();
  let ia = 0;
  let iq = 0;
  for (let k = 0; ia < assemblables.length || iq < comprehensibles.length || ecoutables.some((x) => !utilisees.has(x.p.id)); k++) {
    const tour = k % 3; // écoute, assemblage, compréhension écrite : l'oral passe en premier
    const prendre = (liste: typeof assemblables, i: number) => {
      while (i < liste.length && utilisees.has(liste[i].p.id)) i++;
      return i;
    };
    if (tour === 0) {
      const niveau = palierChoisi();
      for (const n of [niveau, ...[4, 3, 2, 1].filter((x) => x < niveau)] as Palier[]) {
        const choix = ecoutables.find((x) => !utilisees.has(x.p.id) && convientEcoute(x.p, n));
        if (!choix) continue;
        const options = n <= 2 ? optionsQcm(choix.p, phrases, hasard) : undefined;
        if (n <= 2 && !options) continue;
        exercices.push({ genre: 'ecoute', phrase: choix.p, niveau: n, options: options ?? undefined });
        utilisees.add(choix.p.id);
        break;
      }
    } else if (tour === 1) {
      ia = prendre(assemblables, ia);
      if (ia < assemblables.length) {
        const p = assemblables[ia++].p;
        exercices.push({ genre: 'assemblage', phrase: p });
        utilisees.add(p.id);
      }
    } else {
      iq = prendre(comprehensibles, iq);
      if (iq < comprehensibles.length) {
        const p = comprehensibles[iq++].p;
        const options = optionsQcm(p, phrases, hasard);
        if (options) {
          exercices.push({ genre: 'qcm', phrase: p, options });
          utilisees.add(p.id);
        }
      }
    }
    if (k > 4 * phrases.length + 10) break;
  }

  // 3. répartition du temps : ~60 % de cartes quand il y a aussi des exercices
  const partCartes = exercices.length > 0 ? 0.6 : 1;
  const choisies: Card[] = [];
  let tCartes = 0;
  const pioche = [...dues, ...melanger(faibles, hasard)];
  for (const c of pioche) {
    if (tCartes >= budget * partCartes) break;
    choisies.push(c);
    tCartes += COUT.carte;
  }
  const exercicesRetenus: Etape[] = [];
  let tEx = 0;
  for (const e of exercices) {
    if (tCartes + tEx >= budget) break;
    exercicesRetenus.push(e);
    tEx += coutEtape(e);
  }
  // pas assez de matière : on complète avec les cartes qui arrivent bientôt à échéance
  for (const c of avance) {
    if (tCartes + tEx >= budget * 0.8) break;
    choisies.push(c);
    tCartes += COUT.carte;
  }

  const etapesCartes: Etape[] = espacerMemeMot(melanger(choisies, hasard)).map((carte) => ({ genre: 'carte', carte }));
  return entrelacer(etapesCartes, exercicesRetenus);
}

/** Alterne cartes et exercices en gardant la proportion de chacun tout au long de la session. */
export function entrelacer(cartes: readonly Etape[], exercices: readonly Etape[]): Etape[] {
  const r: Etape[] = [];
  let i = 0;
  let j = 0;
  while (i < cartes.length || j < exercices.length) {
    const avCartes = cartes.length ? i / cartes.length : 1;
    const avEx = exercices.length ? j / exercices.length : 1;
    if (j >= exercices.length || (i < cartes.length && avCartes <= avEx)) r.push(cartes[i++]);
    else r.push(exercices[j++]);
  }
  return r;
}

export { coutEtape };
