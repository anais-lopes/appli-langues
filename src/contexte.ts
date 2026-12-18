import type { Lecon } from './content/lecon';
import type { Langue } from './db/schema';

/**
 * Révision « en contexte » : au lieu du mot seul, on montre le mot dans une AUTRE phrase des leçons
 * (dialogues, lectures, exemples de grammaire, expressions). Aucune phrase n'est inventée :
 * on réutilise uniquement des phrases déjà présentes (et validées) dans le contenu.
 */

/** Langues pour lesquelles la révision en contexte est active. */
export const LANGUES_CONTEXTE: readonly Langue[] = ['kab'];

export interface Contexte {
  /** Phrase dans la langue apprise. */
  cible: string;
  /** Traduction française de la phrase entière. */
  fr: string;
  /** Position (début inclus, fin exclue) du mot ou de l'expression recherchée dans `cible`. */
  debut: number;
  fin: number;
}

interface Jeton {
  norm: string;
  debut: number;
  fin: number;
}

const ALIAS: Record<string, string> = { '’': "'", 'ʼ': "'", '`': "'", '´': "'", 'γ': 'ɣ', 'Ɣ': 'ɣ', 'ε': 'ɛ', 'Ɛ': 'ɛ' };

const normalise = (t: string): string =>
  t.normalize('NFC').toLowerCase().replace(/[’ʼ`´γƔεƐ]/g, (c) => ALIAS[c] ?? c);

/** Découpe une phrase en mots (le tiret sépare : « isem-ik » → « isem », « ik »), avec leurs positions. */
export function decouper(phrase: string): Jeton[] {
  const r: Jeton[] = [];
  for (const m of phrase.matchAll(/[\p{L}\p{N}'’]+/gu)) {
    r.push({ norm: normalise(m[0]), debut: m.index ?? 0, fin: (m.index ?? 0) + m[0].length });
  }
  return r;
}

/**
 * Mots-clés d'une expression : tous ses mots, sauf les petits suffixes de fin (« -k », « -i », « -t »…),
 * qui ne font que préciser « toi », « moi », « le ». Retourne null s'il ne reste aucun vrai mot (≥ 3 lettres).
 */
export function cleExpression(cible: string): string[] | null {
  const cle = decouper(cible).map((j) => j.norm);
  while (cle.length > 1 && cle[cle.length - 1].length <= 2) cle.pop();
  return cle.some((m) => m.length >= 3) ? cle : null;
}

/** Cherche la suite de mots `cle` dans `phrase`. */
export function localiser(phrase: string, cle: readonly string[]): { debut: number; fin: number } | null {
  const jetons = decouper(phrase);
  for (let i = 0; i + cle.length <= jetons.length; i++) {
    if (cle.every((m, k) => jetons[i + k].norm === m)) return { debut: jetons[i].debut, fin: jetons[i + cle.length - 1].fin };
  }
  return null;
}

export interface Phrase {
  cible: string;
  fr: string;
  /** Phrase normalisée (mots en minuscules séparés par des espaces) : sert d'identité. */
  clePhrase: string;
  /** Enregistrement audio natif, s'il existe. */
  audio?: string;
}

const MAX_MOTS = 12;
const MAX_CONTEXTES = 4;

export function phrasesDesLecons(lecons: readonly Lecon[]): Phrase[] {
  const vues = new Map<string, Phrase>();
  const r: Phrase[] = [];
  const ajouter = (cible: string, fr: string, audio?: string) => {
    const jetons = decouper(cible);
    if (jetons.length === 0 || jetons.length > MAX_MOTS) return;
    const clePhrase = jetons.map((j) => j.norm).join(' ');
    const deja = vues.get(clePhrase);
    if (deja) {
      if (!deja.audio && audio) deja.audio = audio; // la même phrase, vue ailleurs avec son enregistrement
      return;
    }
    const p: Phrase = { cible, fr, clePhrase, audio };
    vues.set(clePhrase, p);
    r.push(p);
  };
  // les phrases « naturelles » d'abord (dialogues, lectures, grammaire), puis les expressions
  for (const l of lecons) for (const d of l.dialogue) ajouter(d.cible, d.fr, d.audio);
  for (const l of lecons) for (const t of l.lecture?.texte ?? []) ajouter(t.cible, t.fr);
  for (const l of lecons) for (const g of l.grammaire) for (const x of g.exemples) ajouter(x.cible, x.fr);
  for (const l of lecons) for (const e of l.expressions) if (e.exemple) ajouter(e.exemple.cible, e.exemple.fr);
  for (const l of lecons) for (const e of l.expressions) ajouter(e.cible, e.fr, e.audio);
  return r;
}

/**
 * Pour chaque expression des leçons : les autres phrases où elle réapparaît (4 au plus).
 * Une expression sans autre phrase n'a pas d'entrée dans le résultat.
 */
export function contextesParItem(lecons: readonly Lecon[], langue: Langue): Map<string, Contexte[]> {
  const delaLangue = lecons.filter((l) => l.langue === langue);
  const phrases = phrasesDesLecons(delaLangue);
  const resultat = new Map<string, Contexte[]>();
  for (const l of delaLangue) {
    for (const e of l.expressions) {
      const cle = cleExpression(e.cible);
      if (!cle) continue;
      const propre = decouper(e.cible).map((j) => j.norm).join(' ');
      const trouves: Contexte[] = [];
      for (const p of phrases) {
        if (p.clePhrase === propre) continue; // pas la phrase même de la carte
        const pos = localiser(p.cible, cle);
        if (pos) trouves.push({ cible: p.cible, fr: p.fr, ...pos });
        if (trouves.length === MAX_CONTEXTES) break;
      }
      if (trouves.length > 0) resultat.set(e.id, trouves);
    }
  }
  return resultat;
}

/**
 * Quel contexte montrer à la révision numéro `reps` d'une carte ?
 * 1re fois (reps = 0) et une fois sur trois : la carte classique (undefined) ; sinon on fait tourner les contextes.
 */
export function choisirContexte(contextes: readonly Contexte[] | undefined, reps: number): Contexte | undefined {
  if (!contextes || contextes.length === 0 || reps % 3 === 0) return undefined;
  const rang = Math.floor(reps / 3) * 2 + (reps % 3) - 1;
  return contextes[rang % contextes.length];
}

/** Version « tolérante » : sans majuscules, accents, points souscrits ; ɣ ≈ gh et ɛ ≈ 3 (clavier d'iPhone). */
const simplifie = (t: string): string =>
  normalise(t)
    .replace(/ɣ/g, 'gh')
    .replace(/ɛ/g, '3')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const brut = (t: string): string => normalise(t).replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();

export type Verdict = 'exact' | 'proche' | 'faux' | 'vide';

/** Compare ce qui a été écrit au mot attendu. « proche » = bon, mais accents ou lettres spéciales à vérifier. */
export function comparerSaisie(saisie: string, attendu: string): Verdict {
  if (!saisie.trim()) return 'vide';
  if (brut(saisie) === brut(attendu)) return 'exact';
  return simplifie(saisie) === simplifie(attendu) ? 'proche' : 'faux';
}
