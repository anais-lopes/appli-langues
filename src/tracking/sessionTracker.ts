import type { LanguesDB } from '../db/db';
import { uuid } from '../db/db';
import type { Competence, Langue, Segment, Session } from '../db/schema';

/**
 * Chronomètre de temps ACTIF.
 *  - Une session peut enchaîner plusieurs langues/compétences : le temps est donc
 *    rattaché à des segments (langue × compétence).
 *  - Le temps ne compte que si l'écran est visible ET qu'il y a eu une interaction
 *    dans les `inactiviteMs` dernières millisecondes.
 *  - Le segment en cours est sauvegardé régulièrement (checkpoint) : si l'appli est
 *    coupée par iOS, on perd au plus quelques secondes.
 *
 * Les dépendances (horloge, planificateur) sont injectables pour permettre les tests.
 */
export interface TrackerOptions {
  inactiviteMs?: number;
  checkpointMs?: number;
  now?: () => number;
}

export type EtatTracker = 'arret' | 'actif' | 'pause';

export class SessionTracker {
  private session: Session | null = null;
  private segment: Segment | null = null;
  private etat: EtatTracker = 'arret';

  private lastTick = 0;
  private lastInteraction = 0;
  private visible = true;
  private lastCheckpoint = 0;

  private readonly inactiviteMs: number;
  private readonly checkpointMs: number;
  private readonly now: () => number;

  constructor(
    private readonly db: LanguesDB,
    opts: TrackerOptions = {},
  ) {
    this.inactiviteMs = opts.inactiviteMs ?? 120_000;
    this.checkpointMs = opts.checkpointMs ?? 15_000;
    this.now = opts.now ?? Date.now;
  }

  get statut(): EtatTracker {
    return this.etat;
  }
  get sessionCourante(): Session | null {
    return this.session;
  }
  get segmentCourant(): Segment | null {
    return this.segment;
  }

  async demarrer(): Promise<void> {
    if (this.session) return;
    const t = this.now();
    this.session = { id: uuid(), debut: t, fin: null, dureeActiveMs: 0, updatedAt: t };
    await this.db.sessions.put(this.session);
    this.lastTick = t;
    this.lastInteraction = t;
    this.lastCheckpoint = t;
    this.etat = 'actif';
  }

  /** Démarre (ou change de) segment : ferme le précédent s'il existe. */
  async commencerSegment(langue: Langue, competence: Competence): Promise<void> {
    if (!this.session) await this.demarrer();
    this.tick();
    await this.fermerSegment();
    const t = this.now();
    this.segment = {
      id: uuid(),
      sessionId: this.session!.id,
      langue,
      competence,
      debut: t,
      fin: null,
      dureeActiveMs: 0,
      updatedAt: t,
    };
    await this.db.segments.put(this.segment);
  }

  /** À appeler à chaque interaction (clic, saisie, réponse…). Sort de la pause. */
  interaction(): void {
    const t = this.now();
    this.tick();
    this.lastInteraction = t;
    if (this.etat === 'pause' && this.visible) {
      this.etat = 'actif';
      this.lastTick = t;
    }
  }

  /** À brancher sur l'événement `visibilitychange`. */
  setVisible(visible: boolean): void {
    this.tick();
    this.visible = visible;
    if (visible) {
      this.lastTick = this.now();
      // revenir sur l'appli ne compte pas comme une interaction : on reste en pause
    }
  }

  pause(): void {
    this.tick();
    if (this.etat === 'actif') this.etat = 'pause';
  }

  reprendre(): void {
    if (this.etat === 'pause') {
      this.etat = 'actif';
      this.lastInteraction = this.now();
      this.lastTick = this.now();
    }
  }

  /** À appeler régulièrement (ex. toutes les secondes) : accumule et sauvegarde. */
  async tickEtSauvegarde(): Promise<void> {
    this.tick();
    if (this.session && this.now() - this.lastCheckpoint >= this.checkpointMs) {
      await this.sauvegarder();
    }
  }

  async terminer(): Promise<Session | null> {
    if (!this.session) return null;
    this.tick();
    await this.fermerSegment();
    const t = this.now();
    this.session.fin = t;
    this.session.updatedAt = t;
    await this.db.sessions.put(this.session);
    const fini = this.session;
    this.session = null;
    this.segment = null;
    this.etat = 'arret';
    return fini;
  }

  /* ---------- interne ---------- */

  /** Ajoute au segment/à la session le temps écoulé depuis le dernier tick, s'il est "actif". */
  private tick(): void {
    const t = this.now();
    if (this.etat === 'actif') {
      const limite = this.lastInteraction + this.inactiviteMs;
      // on ne compte que jusqu'à la limite d'inactivité
      const finCompte = Math.min(t, limite);
      const delta = Math.max(0, finCompte - this.lastTick);
      if (this.visible && delta > 0) {
        if (this.session) this.session.dureeActiveMs += delta;
        if (this.segment) this.segment.dureeActiveMs += delta;
      }
      if (t >= limite) this.etat = 'pause';
    }
    this.lastTick = t;
  }

  private async sauvegarder(): Promise<void> {
    const t = this.now();
    this.lastCheckpoint = t;
    if (this.session) {
      this.session.updatedAt = t;
      await this.db.sessions.put(this.session);
    }
    if (this.segment) {
      this.segment.updatedAt = t;
      await this.db.segments.put(this.segment);
    }
  }

  private async fermerSegment(): Promise<void> {
    if (!this.segment) return;
    const t = this.now();
    this.segment.fin = t;
    this.segment.updatedAt = t;
    await this.db.segments.put(this.segment);
    this.segment = null;
  }
}
