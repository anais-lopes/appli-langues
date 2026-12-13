// Types des données personnelles (stockées dans IndexedDB, synchronisées sur le Drive).
// Règles communes à tous les enregistrements :
//  - id : UUID (jamais un numéro auto-incrémenté), pour pouvoir fusionner iPhone/iPad sans conflit
//  - updatedAt : date de dernière modification (ms epoch), la version la plus récente gagne
//  - deletedAt : "suppression douce" ; on ne supprime jamais vraiment, sinon l'élément réapparaîtrait

export type Langue = 'es' | 'kab' | 'ar';

export type Competence =
  | 'vocabulaire'
  | 'grammaire'
  | 'lecture'
  | 'ecoute'
  | 'expression-ecrite'
  | 'expression-orale'
  | 'revision'
  | 'autre';

export interface Base {
  id: string;
  updatedAt: number;
  deletedAt?: number | null;
}

/* ---------- États (fusion : le plus récent gagne) ---------- */

export interface Settings extends Base {
  id: 'main';
  langueExplication: 'fr';
  /** Au-delà de ce délai sans interaction, le chrono se met en pause (secondes). */
  inactiviteSecondes: number;
  /** Date du dernier export/synchro réussi (ms epoch), pour l'affichage seulement. */
  derniereSynchro?: number | null;
}

export interface Goal extends Base {
  langue: Langue;
  minutesParSemaine?: number | null;
  minutesParJour?: number | null;
  actif: boolean;
}

export interface Progress extends Base {
  /** `${langue}:${uniteId}` */
  id: string;
  langue: Langue;
  /** Pour une leçon : son leconId (ex. "ar.lecon.01"). */
  uniteId: string;
  statut: 'nouveau' | 'en-cours' | 'termine';
  /** Moyenne (0-100) des activités notées, dernière réalisation. */
  score?: number | null;
  derniereActivite: number;
  /** Activités terminées d'une leçon (dialogue, expressions, comprehension, ...). */
  activites?: string[];
  /** Score (0-100) de la dernière réalisation de chaque activité notée. */
  scores?: Record<string, number>;
  /** Nombre de fois où la leçon a été terminée. */
  fois?: number;
}

/** État FSRS d'une carte (sérialisable : les dates sont en ms epoch). */
export interface FsrsState {
  due: number;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  /** 0 = Nouveau, 1 = Apprentissage, 2 = Révision, 3 = Ré-apprentissage */
  state: number;
  lastReview?: number | null;
}

export interface Card extends Base {
  langue: Langue;
  source: 'auto' | 'manuel';
  /** ID stable de l'élément du contenu pédagogique (ex. "es.vocab.cuisine.0012"). */
  itemId?: string | null;
  /** Sens de révision : mot cible -> français, ou français -> mot cible. */
  sens: 'cible-fr' | 'fr-cible';
  fsrs: FsrsState;
  suspendue: boolean;
}

/* ---------- Événements (fusion : union, jamais modifiés après création) ---------- */

export interface Session extends Base {
  debut: number;
  fin?: number | null;
  /** Temps actif cumulé (ms), hors pauses. */
  dureeActiveMs: number;
}

export interface Segment extends Base {
  sessionId: string;
  langue: Langue;
  competence: Competence;
  debut: number;
  fin?: number | null;
  dureeActiveMs: number;
}

export interface Attempt extends Base {
  segmentId?: string | null;
  itemId: string;
  langue: Langue;
  competence: Competence;
  type: string;
  correct: boolean;
  reponse?: string | null;
  ms: number;
  date: number;
}

export interface ReviewLog extends Base {
  cardId: string;
  /** 1 = Encore, 2 = Difficile, 3 = Bien, 4 = Facile */
  note: 1 | 2 | 3 | 4;
  date: number;
  etatAvant: number;
  ms: number;
}

/* ---------- Fichier d'export / de synchro ---------- */

export const TABLES_ETAT = ['settings', 'goals', 'progress', 'cards'] as const;
export const TABLES_EVENEMENTS = ['sessions', 'segments', 'attempts', 'reviewLogs'] as const;
export const TOUTES_TABLES = [...TABLES_ETAT, ...TABLES_EVENEMENTS] as const;
export type NomTable = (typeof TOUTES_TABLES)[number];

export interface Backup {
  format: 'appli-langues-backup';
  version: 1;
  exportedAt: number;
  tables: Record<NomTable, Base[]>;
}
