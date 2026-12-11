import Dexie, { type Table } from 'dexie';
import type {
  Attempt,
  Card,
  Goal,
  Progress,
  ReviewLog,
  Segment,
  Session,
  Settings,
} from './schema';

export class LanguesDB extends Dexie {
  settings!: Table<Settings, string>;
  goals!: Table<Goal, string>;
  progress!: Table<Progress, string>;
  cards!: Table<Card, string>;
  sessions!: Table<Session, string>;
  segments!: Table<Segment, string>;
  attempts!: Table<Attempt, string>;
  reviewLogs!: Table<ReviewLog, string>;

  constructor(name = 'appli-langues') {
    super(name);

    // IMPORTANT : ne jamais modifier une version existante.
    // Pour changer le schéma, ajouter .version(2).stores({...}).upgrade(...) ci-dessous.
    // C'est ce qui garantit que tes données survivent aux mises à jour de l'appli.
    this.version(1).stores({
      settings: 'id',
      goals: 'id, langue',
      progress: 'id, langue, uniteId',
      cards: 'id, langue, itemId, [langue+suspendue]',
      sessions: 'id, debut',
      segments: 'id, sessionId, langue, competence, debut',
      attempts: 'id, segmentId, itemId, langue, date',
      reviewLogs: 'id, cardId, date',
    });
  }
}

export const db = new LanguesDB();

export const uuid = (): string => crypto.randomUUID();
