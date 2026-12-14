import { useEffect, useState } from 'react';
import { db } from '../../db/db';
import type { Competence, Progress } from '../../db/schema';
import type { Lecon as LeconT } from '../../content/lecon';
import { activitesDe, idProgress, validerActivite, type CleActivite } from '../../progression';
import { Dialogue, Expressions, Grammaire, Repetition } from './Activites';
import { Exercices } from './Exercices';
import { Lecture } from './Lecture';

interface Props {
  lecon: LeconT;
  onSegment: (c: Competence) => Promise<void>;
  segmentId: () => string | null;
}

export function Lecon({ lecon, onSegment, segmentId }: Props) {
  const [prog, setProg] = useState<Progress | undefined>();
  const [cle, setCle] = useState<CleActivite | null>(null);
  const activites = activitesDe(lecon);

  useEffect(() => {
    void db.progress.get(idProgress(lecon.langue, lecon.leconId)).then(setProg);
  }, [lecon]);

  const ouvrir = async (c: CleActivite, competence: Competence) => {
    await onSegment(competence);
    setCle(c);
  };

  const terminer = async (c: CleActivite, score: number | null) => {
    setProg(await validerActivite(db, lecon, c, score));
    setCle(null);
  };

  if (cle) {
    const act = activites.find((a) => a.cle === cle)!;
    const fin = (score: number | null = null) => void terminer(cle, score);
    return (
      <>
        <div className="entete-activite">
          <button type="button" className="lien" onClick={() => setCle(null)}>← Quitter l'activité</button>
        </div>
        {cle === 'dialogue' && <Dialogue lecon={lecon} onTermine={() => fin()} />}
        {cle === 'expressions' && <Expressions lecon={lecon} onTermine={() => fin()} />}
        {cle === 'repetition' && <Repetition lecon={lecon} onTermine={() => fin()} />}
        {cle === 'grammaire' && <Grammaire lecon={lecon} onTermine={() => fin()} />}
        {cle === 'comprehension' && (
          <Exercices
            exercices={lecon.comprehension}
            langue={lecon.langue}
            competence={act.competence}
            segmentId={segmentId}
            onTermine={fin}
          />
        )}
        {cle === 'lecture' && lecon.lecture && (
          <Lecture lecon={lecon} lecture={lecon.lecture} segmentId={segmentId} onTermine={fin} />
        )}
        {cle === 'situation' && lecon.miseEnSituation && (
          <>
            <h2>Mise en situation</h2>
            <p className="muted">{lecon.miseEnSituation.contexte}</p>
            <Exercices
              exercices={lecon.miseEnSituation.etapes}
              langue={lecon.langue}
              competence={act.competence}
              segmentId={segmentId}
              onTermine={fin}
            />
          </>
        )}
      </>
    );
  }

  const faites = new Set(prog?.activites ?? []);
  return (
    <>
      <div className="banniere" style={{ ['--couleur' as string]: '#18C98B' }}>
        <div className="banniere-emoji">{lecon.emoji}</div>
        <p className="etiquette">Leçon {lecon.numero} · {lecon.niveau}</p>
        <h2>{lecon.titre}</h2>
        <p>{lecon.resume}</p>
      </div>
      <div className="carte-ui objectif">
        <strong>La situation</strong>
        <p>{lecon.situation.contexte}</p>
        <strong>Objectif</strong>
        <p>{lecon.situation.objectif}</p>
      </div>
      <h3>Les activités</h3>
      {activites.map((a) => (
        <button
          key={a.cle}
          type="button"
          className="carte-ui activite"
          onClick={() => void ouvrir(a.cle, a.competence)}
        >
          <span className={`ic ic-${a.couleur}`}>{a.icone}</span>
          <span className="corps">
            <span className="titre">{a.titre}</span>
            <span className="muted">
              {a.detail}{prog?.scores?.[a.cle] != null ? ` · ${prog.scores[a.cle]} %` : ''}
            </span>
          </span>
          {faites.has(a.cle) && <span className="puce vert">✓</span>}
        </button>
      ))}
    </>
  );
}
