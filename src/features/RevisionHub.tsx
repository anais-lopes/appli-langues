import { useEffect, useMemo, useState } from 'react';
import { db } from '../db/db';
import type { Card, Competence, Langue, Progress } from '../db/schema';
import type { Pack } from '../content/schema';
import { lireProgressions } from '../progression';
import { creerCartesManquantes } from '../srs/fsrs';
import { choisirCartes, derniereLecon, resumerRevision, TAILLE_SESSION, type ModeRevision } from '../srs/session';
import { ChoixLangue } from '../ui/ChoixLangue';
import { Revision } from './Revision';

export interface DemandeRevision {
  mode: ModeRevision;
  ids?: string[];
}

interface Props {
  packs: Pack[];
  langue: Langue;
  onLangue: (l: Langue) => void;
  /** Révision demandée depuis le plan d'apprentissage : la session démarre directement. */
  demande: DemandeRevision | null;
  onSegment: (l: Langue, c: Competence) => Promise<void>;
}

function quand(ts: number, now: number): string {
  const h = (ts - now) / 3_600_000;
  if (h < 1) return 'dans moins d\'une heure';
  if (h < 24) return `dans ${Math.round(h)} h`;
  const j = Math.round(h / 24);
  return j <= 1 ? 'demain' : `dans ${j} jours`;
}

export function RevisionHub({ packs, langue, onLangue, demande, onSegment }: Props) {
  const [session, setSession] = useState<DemandeRevision | null>(demande);
  const [run, setRun] = useState(0);
  const [donnees, setDonnees] = useState<{ langue: Langue; cartes: Card[]; progs: Map<string, Progress> } | null>(null);

  const packsLangue = useMemo(() => packs.filter((p) => p.langue === langue), [packs, langue]);

  // (re)charge les cartes et la progression au retour sur l'écran de choix
  useEffect(() => {
    if (session) return;
    let actif = true;
    void (async () => {
      // les packs de vocabulaire « libres » (hors leçons) ont leurs cartes créées d'office ;
      // celles des leçons sont créées quand on termine l'activité « Vocabulaire ».
      const libres = packsLangue.filter((p) => p.theme !== 'lecon').flatMap((p) => p.vocabulaire.map((v) => v.id));
      if (libres.length) await creerCartesManquantes(db, langue, libres);
      const [cartes, progs] = await Promise.all([
        db.cards.where('langue').equals(langue).toArray(),
        lireProgressions(db, langue),
      ]);
      if (actif) setDonnees({ langue, cartes, progs });
    })();
    return () => {
      actif = false;
    };
  }, [langue, session, packsLangue]);

  const lancer = (d: DemandeRevision) => {
    setRun((r) => r + 1);
    setSession(d);
  };

  if (session) {
    return (
      <>
        <h2>Révision</h2>
        <Revision
          key={`${langue}-${run}`}
          langue={langue}
          packs={packsLangue}
          mode={session.mode}
          itemIds={session.ids ?? []}
          onFini={() => setSession(null)}
          onSegment={(c) => onSegment(langue, c)}
        />
      </>
    );
  }

  const choix = () => {
    if (!donnees || donnees.langue !== langue) return <p className="muted">Chargement…</p>;
    const now = Date.now();
    const mots = new Set(packsLangue.flatMap((p) => p.vocabulaire.map((v) => v.id)));
    const suivies = donnees.cartes.filter((c) => c.itemId && mots.has(c.itemId) && !c.suspendue && !c.deletedAt);
    const resume = resumerRevision(suivies, now);
    const nb = (mode: ModeRevision, ids: string[] = []) =>
      choisirCartes(suivies, mode, new Set(ids), now, Number.MAX_SAFE_INTEGER).length;

    const derniere = derniereLecon(donnees.progs.values());
    const packDerniere = derniere ? packsLangue.find((p) => p.packId === derniere.uniteId) : undefined;
    const idsDerniere = packDerniere?.vocabulaire.map((v) => v.id) ?? [];
    const faibles = nb('faibles');
    const themes = packsLangue
      .map((p) => {
        const ids = p.vocabulaire.map((v) => v.id);
        const dues = suivies.filter((c) => ids.includes(c.itemId!) && c.fsrs.due <= now).length;
        return { pack: p, ids, cartes: nb('lecon', ids), dues };
      })
      .filter((t) => t.cartes > 0);

    if (resume.suivies === 0) {
      return (
        <section className="carte-ui du-jour">
          <p>Tu n'as pas encore de cartes dans cette langue.</p>
          <p className="muted">Termine l'activité « Vocabulaire » d'une leçon pour commencer.</p>
        </section>
      );
    }

    return (
      <>
        <section className="carte-ui du-jour">
          <div className="score">{resume.dues}</div>
          {resume.dues > 0 ? (
            <>
              <p>carte(s) à revoir aujourd'hui</p>
              <button type="button" className="primaire large" onClick={() => lancer({ mode: 'tout' })}>
                Commencer ({Math.min(resume.dues, TAILLE_SESSION)} cartes)
              </button>
            </>
          ) : (
            <p>
              Tu es à jour.
              {resume.prochaine && ` Prochaine révision ${quand(resume.prochaine, now)}.`}
            </p>
          )}
        </section>

        <h3>Réviser autre chose</h3>
        <button type="button" className="carte-ui activite" disabled={faibles === 0} style={faibles === 0 ? { opacity: 0.55 } : undefined} onClick={() => lancer({ mode: 'faibles' })}>
          <span className="ic ic-rose">💪</span>
          <span className="corps">
            <span className="titre">Mes mots difficiles</span>
            <span className="muted">{faibles > 0 ? `${faibles} carte(s) oubliée(s) ou difficile(s)` : 'Aucun pour l\'instant.'}</span>
          </span>
        </button>
        {packDerniere && nb('derniere', idsDerniere) > 0 && (
          <button type="button" className="carte-ui activite" onClick={() => lancer({ mode: 'derniere', ids: idsDerniere })}>
            <span className="ic ic-violet">🕐</span>
            <span className="corps">
              <span className="titre">Dernière leçon</span>
              <span className="muted">{packDerniere.titre}</span>
            </span>
          </button>
        )}

        {themes.length > 0 && <h3>Par leçon ou thème</h3>}
        {themes.map((t) => (
          <button key={t.pack.packId} type="button" className="carte-ui activite" onClick={() => lancer({ mode: 'lecon', ids: t.ids })}>
            <span className="corps">
              <span className="titre">{t.pack.titre}</span>
              <span className="muted">{t.cartes} cartes{t.dues ? ` · ${t.dues} à revoir` : ''}</span>
            </span>
          </button>
        ))}
      </>
    );
  };

  return (
    <>
      <h2>Révision</h2>
      <ChoixLangue langue={langue} onChange={onLangue} />
      {choix()}
    </>
  );
}
