import { useState } from 'react';
import type { Lecon } from '../../content/lecon';
import { BoutonAudio } from '../../ui/BoutonAudio';
import { Exercices } from './Exercices';

type LectureT = NonNullable<Lecon['lecture']>;

interface Props {
  lecon: Lecon;
  lecture: LectureT;
  segmentId: () => string | null;
  onTermine: (scorePct: number) => void;
}

interface TexteProps {
  lecon: Lecon;
  lecture: LectureT;
  translit: boolean;
  traduction: boolean;
}

function Texte({ lecon, lecture, translit, traduction }: TexteProps) {
  return (
    <div className="carte-ui">
      {lecture.texte.map((l, i) => (
        <div key={i} className={i > 0 ? 'exemple' : undefined}>
          <div className="expr-tete">
            <div>
              {l.ecriture ? (
                <>
                  <div className="ar" dir="rtl" lang="ar">{l.ecriture}</div>
                  {translit && <div className="translit-ligne">{l.cible}</div>}
                </>
              ) : (
                <div className="latin">{l.cible}</div>
              )}
              {traduction && <div className="fr-ligne">{l.fr}</div>}
            </div>
            <BoutonAudio texte={l.ecriture ?? l.cible} langue={lecon.langue} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Compréhension écrite : 1) lire  2) répondre (texte relisible, sans traduction)  3) correction avec traduction. */
export function Lecture({ lecon, lecture, segmentId, onTermine }: Props) {
  const [etape, setEtape] = useState<'texte' | 'questions' | 'correction'>('texte');
  const [translit, setTranslit] = useState(true);
  const [score, setScore] = useState(0);
  const avecEcriture = lecture.texte.some((l) => l.ecriture);

  if (etape === 'questions') {
    return (
      <>
        <details style={{ marginBottom: 12 }}>
          <summary className="lien">Relire le texte</summary>
          <Texte lecon={lecon} lecture={lecture} translit={translit} traduction={false} />
        </details>
        <Exercices
          exercices={lecture.questions}
          langue={lecon.langue}
          competence="lecture"
          segmentId={segmentId}
          onTermine={(pct) => {
            setScore(pct);
            setEtape('correction');
          }}
        />
      </>
    );
  }

  if (etape === 'correction') {
    return (
      <section>
        <h2>Le texte et sa traduction</h2>
        <p className="muted">Tu as obtenu {score} % aux questions. Relis le texte avec sa traduction.</p>
        <Texte lecon={lecon} lecture={lecture} translit traduction />
        <button type="button" className="primaire large" style={{ marginTop: 14 }} onClick={() => onTermine(score)}>
          Terminer
        </button>
      </section>
    );
  }

  return (
    <section>
      <h2>{lecture.titre}</h2>
      <p className="muted">{lecture.consigne}</p>
      {avecEcriture && (
        <div className="filtres">
          <button type="button" aria-pressed={translit} className={translit ? 'actif' : ''} onClick={() => setTranslit(!translit)}>
            Translittération
          </button>
        </div>
      )}
      <Texte lecon={lecon} lecture={lecture} translit={translit} traduction={false} />
      <button type="button" className="primaire large" style={{ marginTop: 14 }} onClick={() => setEtape('questions')}>
        J'ai lu : répondre aux questions
      </button>
    </section>
  );
}
