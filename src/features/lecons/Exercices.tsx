import { useMemo, useRef, useState } from 'react';
import { db } from '../../db/db';
import type { Competence, Langue } from '../../db/schema';
import type { Exercice } from '../../content/lecon';
import { enregistrerTentative } from '../../progression';
import { Mot, OptionAff, texteOption } from '../../ui/Mot';
import { BoutonAudio } from '../../ui/BoutonAudio';

interface Props {
  exercices: Exercice[];
  langue: Langue;
  competence: Competence;
  segmentId: () => string | null;
  onTermine: (scorePct: number) => void;
}

export type Repondre = (correct: boolean, reponse: string) => void;

function melangerIndices(n: number, eviterIdentite: boolean): number[] {
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let essai = 0; essai < 10; essai++) {
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    if (!eviterIdentite || n < 2 || idx.some((v, i) => v !== i)) break;
  }
  return idx;
}

/* ---------- QCM (les options sont mélangées : la bonne réponse change de place) ---------- */
export function Qcm({ ex, langue, onRepondre }: { ex: Extract<Exercice, { type: 'qcm' }>; langue: Langue; onRepondre: Repondre }) {
  const [choix, setChoix] = useState<number | null>(null);
  const [texte, setTexte] = useState(false);
  // dépend de valeurs stables (et non de l'objet `ex`, recréé à chaque affichage par les sessions de révision),
  // sinon les choix se remélangent à chaque rafraîchissement de l'écran
  const ordre = useMemo(() => melangerIndices(ex.options.length, false), [ex.id, ex.options.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const choisir = (n: number) => {
    if (choix !== null) return;
    setChoix(n);
    onRepondre(n === ex.reponse, texteOption(ex.options[n]));
  };

  return (
    <>
      {ex.ecoute && (
        <div className="ecoute-bloc">
          <BoutonAudio texte={ex.ecoute.ecriture ?? ex.ecoute.cible} langue={langue} fichier={ex.ecoute.audio} grand />
          <span className="muted">Écoute, puis réponds</span>
          <button type="button" className="lien" onClick={() => setTexte((t) => !t)}>
            {texte ? 'Masquer le texte' : 'Voir le texte'}
          </button>
          {texte && <Mot m={ex.ecoute} />}
        </div>
      )}
      <h3 className="question">{ex.question}</h3>
      <div className="options">
        {ordre.map((n) => {
          const o = ex.options[n];
          const etat = choix === null ? '' : n === ex.reponse ? 'juste' : n === choix ? 'faux' : 'neutre';
          return (
            <button key={n} type="button" className={`option ${etat}`} disabled={choix !== null} onClick={() => choisir(n)}>
              <OptionAff o={o} />
            </button>
          );
        })}
      </div>
      {choix !== null && ex.explication && <p className="explication">{ex.explication}</p>}
    </>
  );
}

/* ---------- Remise en ordre ---------- */
export function Ordre({ ex, langue, onRepondre }: { ex: Extract<Exercice, { type: 'ordre' }>; langue: Langue; onRepondre: Repondre }) {
  const mots = useMemo(() => ex.phrase.cible.trim().split(/\s+/), [ex.phrase.cible]);
  const melange = useMemo(() => melangerIndices(mots.length, true), [mots]);
  const [choisis, setChoisis] = useState<number[]>([]);
  const [verifie, setVerifie] = useState<boolean | null>(null);

  const disponibles = melange.filter((k) => !choisis.includes(k));
  const verifier = () => {
    const reponse = choisis.map((k) => mots[k]).join(' ');
    const ok = reponse === mots.join(' ');
    setVerifie(ok);
    onRepondre(ok, reponse);
  };

  return (
    <>
      <h3 className="question">{ex.consigne}</h3>
      <p className="fr-consigne">« {ex.fr} »</p>
      <div className="zone-reponse" aria-label="Ta phrase">
        {choisis.map((k) => (
          <button key={k} type="button" className="jeton" disabled={verifie !== null} onClick={() => setChoisis(choisis.filter((x) => x !== k))}>
            {mots[k]}
          </button>
        ))}
      </div>
      <div className="zone-mots">
        {disponibles.map((k) => (
          <button key={k} type="button" className="jeton" disabled={verifie !== null} onClick={() => setChoisis([...choisis, k])}>
            {mots[k]}
          </button>
        ))}
      </div>
      {verifie === null ? (
        <button type="button" className="primaire large" disabled={choisis.length !== mots.length} onClick={verifier}>
          Vérifier
        </button>
      ) : (
        <div className={`explication ${verifie ? 'ok' : 'ko'}`}>
          <strong>{verifie ? 'Bien joué !' : 'Pas tout à fait. La bonne phrase :'}</strong>
          <div><Mot m={ex.phrase} /></div>
          <BoutonAudio texte={ex.phrase.ecriture ?? ex.phrase.cible} langue={langue} />
          {ex.explication && <p>{ex.explication}</p>}
        </div>
      )}
    </>
  );
}

/* ---------- Association ---------- */
function Association({ ex, onRepondre }: { ex: Extract<Exercice, { type: 'association' }>; onRepondre: Repondre }) {
  const ordreDroite = useMemo(() => melangerIndices(ex.paires.length, true), [ex.id, ex.paires.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const [selectionne, setSelectionne] = useState<number | null>(null);
  const [trouves, setTrouves] = useState<number[]>([]);
  const [erreurs, setErreurs] = useState(0);
  const [faux, setFaux] = useState<number | null>(null);

  const clicDroite = (k: number) => {
    if (selectionne === null || trouves.includes(k)) return;
    if (k === selectionne) {
      const nv = [...trouves, k];
      setTrouves(nv);
      setSelectionne(null);
      if (nv.length === ex.paires.length) onRepondre(erreurs === 0, `${erreurs} erreur(s)`);
    } else {
      setErreurs((e) => e + 1);
      setFaux(k);
      window.setTimeout(() => setFaux(null), 500);
    }
  };

  return (
    <>
      <h3 className="question">{ex.consigne}</h3>
      <div className="assoc">
        <div className="colonne">
          {ex.paires.map((p, k) => (
            <button
              key={k}
              type="button"
              className={`cellule ${trouves.includes(k) ? 'trouve' : selectionne === k ? 'selection' : ''}`}
              disabled={trouves.includes(k)}
              onClick={() => setSelectionne(k)}
            >
              <OptionAff o={p.gauche} />
            </button>
          ))}
        </div>
        <div className="colonne">
          {ordreDroite.map((k) => (
            <button
              key={k}
              type="button"
              className={`cellule ${trouves.includes(k) ? 'trouve' : faux === k ? 'secoue' : ''}`}
              disabled={trouves.includes(k)}
              onClick={() => clicDroite(k)}
            >
              <OptionAff o={ex.paires[k].droite} />
            </button>
          ))}
        </div>
      </div>
      {trouves.length === ex.paires.length && (
        <p className="explication">{erreurs === 0 ? 'Sans faute !' : `${erreurs} erreur(s) avant de tout trouver.`}</p>
      )}
    </>
  );
}

/* ---------- Série d'exercices ---------- */
export function Exercices({ exercices, langue, competence, segmentId, onTermine }: Props) {
  const [i, setI] = useState(0);
  const [bonnes, setBonnes] = useState(0);
  const [repondu, setRepondu] = useState<boolean | null>(null);
  const debut = useRef(Date.now());

  if (i >= exercices.length) {
    const pct = Math.round((100 * bonnes) / exercices.length);
    return (
      <section className="carte-ui resultat">
        <p className="muted">Résultat</p>
        <div className="score">{pct} %</div>
        <p>{bonnes} bonne(s) réponse(s) sur {exercices.length}.{pct < 60 ? ' Tu peux recommencer pour progresser.' : ' Bravo !'}</p>
        <div className="rangee" style={{ justifyContent: 'center' }}>
          <button type="button" onClick={() => { setI(0); setBonnes(0); setRepondu(null); debut.current = Date.now(); }}>
            Recommencer
          </button>
          <button type="button" className="primaire" onClick={() => onTermine(pct)}>Terminer</button>
        </div>
      </section>
    );
  }

  const ex = exercices[i];
  const repondre: Repondre = (correct, reponse) => {
    setRepondu(correct);
    if (correct) setBonnes((b) => b + 1);
    void enregistrerTentative(db, {
      segmentId: segmentId(),
      itemId: ex.id,
      langue,
      competence,
      type: ex.type,
      correct,
      reponse,
      ms: Date.now() - debut.current,
    });
  };
  const suivant = () => {
    setI(i + 1);
    setRepondu(null);
    debut.current = Date.now();
  };

  return (
    <section>
      <div className="barre fine"><span style={{ width: `${(i / exercices.length) * 100}%` }} /></div>
      <p className="muted">Exercice {i + 1} sur {exercices.length}</p>
      <div key={ex.id}>
        {ex.type === 'qcm' && <Qcm ex={ex} langue={langue} onRepondre={repondre} />}
        {ex.type === 'ordre' && <Ordre ex={ex} langue={langue} onRepondre={repondre} />}
        {ex.type === 'association' && <Association ex={ex} onRepondre={repondre} />}
      </div>
      {repondu !== null && (
        <button type="button" className="primaire large" style={{ marginTop: 14 }} onClick={suivant}>
          {i + 1 >= exercices.length ? 'Voir le résultat' : 'Suivant'}
        </button>
      )}
    </section>
  );
}
