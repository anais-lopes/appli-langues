import { useEffect, useMemo, useState } from 'react';
import { db } from '../db/db';
import type { Card, Competence, Langue, Progress } from '../db/schema';
import type { Pack } from '../content/schema';
import { LANGUES, infoLangue } from '../langues';
import { lireProgressions } from '../progression';
import { creerCartesManquantes } from '../srs/fsrs';
import {
  choisirCartes,
  derniereLecon,
  resumerRevision,
  TAILLE_SESSION,
  type ModeRevision,
} from '../srs/session';
import { Revision } from './Revision';
import { Vocabulaire } from './Vocabulaire';

interface Props {
  packs: Pack[];
  initiale: Langue | null;
  onSegment: (l: Langue, c: Competence) => Promise<void>;
}

function quand(ts: number, now: number): string {
  const h = (ts - now) / 3_600_000;
  if (h < 1) return 'dans moins d\'une heure';
  if (h < 24) return `dans ${Math.round(h)} h`;
  const j = Math.round(h / 24);
  return j <= 1 ? 'demain' : `dans ${j} jours`;
}

export function RevisionHub({ packs, initiale, onSegment }: Props) {
  const [mode, setMode] = useState<'flash' | 'vocab'>('flash');
  const [langue, setLangue] = useState<Langue | null>(initiale);
  const [session, setSession] = useState<ModeRevision | null>(null);
  const [run, setRun] = useState(0);
  const [cartes, setCartes] = useState<Card[] | null>(null);
  const [progs, setProgs] = useState<Map<string, Progress>>(new Map());

  const packsLangue = useMemo(() => (langue ? packs.filter((p) => p.langue === langue) : []), [packs, langue]);

  // (re)charge les cartes et la progression au retour sur l'écran de choix
  useEffect(() => {
    if (!langue || session) return;
    let actif = true;
    void (async () => {
      // les packs de vocabulaire « libres » (hors leçons) ont leurs cartes créées d'office ;
      // celles des leçons sont créées quand on termine l'activité « Vocabulaire ».
      const libres = packsLangue.filter((p) => p.theme !== 'lecon').flatMap((p) => p.vocabulaire.map((v) => v.id));
      if (libres.length) await creerCartesManquantes(db, langue, libres);
      const [toutes, p] = await Promise.all([
        db.cards.where('langue').equals(langue).toArray(),
        lireProgressions(db, langue),
      ]);
      if (actif) {
        setCartes(toutes);
        setProgs(p);
      }
    })();
    return () => {
      actif = false;
    };
  }, [langue, session, packsLangue]);

  const now = Date.now();
  const mots = new Set(packsLangue.flatMap((p) => p.vocabulaire.map((v) => v.id)));
  const suivies = (cartes ?? []).filter((c) => c.itemId && mots.has(c.itemId) && !c.suspendue && !c.deletedAt);
  const resume = resumerRevision(suivies, now);
  const derniere = derniereLecon(progs.values());
  const packDerniere = derniere ? packsLangue.find((p) => p.packId === derniere.uniteId) : undefined;
  const idsDerniere = packDerniere ? packDerniere.vocabulaire.map((v) => v.id) : [];
  const nbDerniere = choisirCartes(suivies, 'derniere', new Set(idsDerniere), now).length;
  const nbMots = new Set(suivies.map((c) => c.itemId)).size;

  const lancer = (m: ModeRevision) => {
    setRun((r) => r + 1);
    setSession(m);
  };

  const choix = () => {
    if (cartes === null) return <p className="muted">Chargement…</p>;
    return (
      <>
        <h3>Choisis une révision</h3>
        <p className="muted">
          Sessions de {TAILLE_SESSION} cartes maximum. Chaque carte revient automatiquement : d'abord après 1 à 3 jours,
          puis de plus en plus espacée si tu la connais bien. Une carte ratée revient dans la même session.
        </p>

        <button
          type="button"
          className="carte-ui activite"
          disabled={nbDerniere === 0}
          style={nbDerniere === 0 ? { opacity: 0.55 } : undefined}
          onClick={() => lancer('derniere')}
        >
          <span className="ic ic-violet">🕐</span>
          <span className="corps">
            <span className="titre">Dernière leçon</span>
            <span className="muted">
              {packDerniere && nbDerniere > 0
                ? `${packDerniere.titre} · ${Math.min(nbDerniere, TAILLE_SESSION)} cartes`
                : 'Termine l\'activité « Vocabulaire » d\'une leçon pour la débloquer.'}
            </span>
          </span>
        </button>

        <button
          type="button"
          className="carte-ui activite"
          disabled={resume.dues === 0}
          style={resume.dues === 0 ? { opacity: 0.55 } : undefined}
          onClick={() => lancer('tout')}
        >
          <span className="ic ic-vert">🔁</span>
          <span className="corps">
            <span className="titre">Tout ce que j'ai vu</span>
            <span className="muted">
              {resume.dues > 0
                ? `${resume.dues} carte(s) à revoir${resume.dues > TAILLE_SESSION ? ` · session de ${TAILLE_SESSION}` : ''}`
                : resume.prochaine
                  ? `Rien à revoir pour l'instant · prochaine révision ${quand(resume.prochaine, now)}`
                  : 'Termine l\'activité « Vocabulaire » d\'une leçon pour commencer.'}
            </span>
          </span>
        </button>

        {resume.suivies > 0 && (
          <p className="muted">Tu suis {resume.suivies} cartes ({nbMots} mots et expressions).</p>
        )}
      </>
    );
  };

  return (
    <>
      <h2>Révision</h2>
      <p className="muted">Revois ce que tu as appris à travers des situations concrètes.</p>

      <div className="segments" role="tablist">
        <button className={mode === 'flash' ? 'actif' : ''} onClick={() => setMode('flash')}>Flashcards</button>
        <button
          className={mode === 'vocab' ? 'actif' : ''}
          onClick={() => {
            setMode('vocab');
            setSession(null);
          }}
        >
          Vocabulaire
        </button>
      </div>

      {!langue ? (
        <>
          <h3>Choisir une langue</h3>
          <div className="cartes-langues">
            {LANGUES.map((l) => {
              const n = packs.filter((p) => p.langue === l.code).reduce((s, p) => s + p.vocabulaire.length, 0);
              return (
                <button
                  key={l.code}
                  className="carte-langue"
                  style={{ ['--fond' as string]: l.fond, ['--couleur' as string]: l.couleur }}
                  onClick={() => {
                    setCartes(null);
                    setLangue(l.code);
                  }}
                >
                  <span className="badge" aria-hidden="true">{l.titre.slice(0, 3)}</span>
                  <span>
                    <span className="nom">{l.nom}</span>
                    <span className="detail">{n} mots</span>
                  </span>
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <>
          <p className="muted">
            {infoLangue(langue).nom} ·{' '}
            <button
              style={{ padding: '2px 10px', fontSize: 13 }}
              onClick={() => {
                setLangue(null);
                setSession(null);
                setCartes(null);
              }}
            >
              Changer
            </button>
          </p>
          {mode === 'vocab' ? (
            <Vocabulaire packs={packsLangue} />
          ) : session ? (
            <Revision
              key={`${langue}-${session}-${run}`}
              langue={langue}
              packs={packsLangue}
              mode={session}
              itemIds={idsDerniere}
              onFini={() => setSession(null)}
              onSegment={(c) => onSegment(langue, c)}
            />
          ) : (
            choix()
          )}
        </>
      )}
    </>
  );
}
