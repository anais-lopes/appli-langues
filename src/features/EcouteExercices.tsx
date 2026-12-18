import { useMemo, useState } from 'react';
import type { Langue } from '../db/schema';
import { comparerSaisie } from '../contexte';
import { BoutonAudio } from '../ui/BoutonAudio';
import type { Repondre } from './lecons/Exercices';

/** Écouter la phrase, normalement ou au ralenti. */
function Ecouter({ cible, audio, langue }: { cible: string; audio?: string; langue: Langue }) {
  return (
    <div className="ecoute-bloc">
      <BoutonAudio texte={cible} langue={langue} fichier={audio} grand />
      <BoutonAudio texte={cible} langue={langue} fichier={audio} vitesse={0.7} etiquette="Écouter lentement" />
      <span className="muted">Écoute (et réécoute, autant que tu veux)</span>
    </div>
  );
}

function melangerSansIdentite(n: number): number[] {
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let essai = 0; essai < 10; essai++) {
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    if (n < 2 || idx.some((v, i) => v !== i)) break;
  }
  return idx;
}

interface Props {
  phrase: { cible: string; fr: string; audio?: string };
  langue: Langue;
  onRepondre: Repondre;
}

/** Écoute, puis remet les mots dans l'ordre, sans voir la traduction. */
export function OrdreEcoute({ phrase, langue, onRepondre }: Props) {
  const mots = useMemo(() => phrase.cible.trim().split(/\s+/), [phrase.cible]);
  const melange = useMemo(() => melangerSansIdentite(mots.length), [mots]);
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
      <h3 className="question">Écoute, puis remets les mots dans l'ordre.</h3>
      <Ecouter cible={phrase.cible} audio={phrase.audio} langue={langue} />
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
          <div className="latin">{phrase.cible}</div>
          <div className="muted">{phrase.fr}</div>
        </div>
      )}
    </>
  );
}

/** Dictée : écoute, puis écris la phrase. Les accents et lettres spéciales manquants sont tolérés (mais signalés). */
export function Dictee({ phrase, langue, onRepondre }: Props) {
  const [saisie, setSaisie] = useState('');
  const [verdict, setVerdict] = useState<ReturnType<typeof comparerSaisie> | null>(null);

  const verifier = () => {
    const v = comparerSaisie(saisie, phrase.cible);
    setVerdict(v);
    onRepondre(v === 'exact' || v === 'proche', saisie);
  };

  return (
    <>
      <h3 className="question">Écoute, puis écris la phrase.</h3>
      <Ecouter cible={phrase.cible} audio={phrase.audio} langue={langue} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (verdict === null && saisie.trim()) verifier();
        }}
      >
        <input
          className="recherche"
          type="text"
          placeholder="Ce que tu entends"
          value={saisie}
          disabled={verdict !== null}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => setSaisie(e.target.value)}
        />
        {verdict === null && (
          <button type="submit" className="primaire large" disabled={!saisie.trim()} style={{ marginTop: 10 }}>
            Vérifier
          </button>
        )}
      </form>
      {verdict !== null && (
        <div className={`explication ${verdict === 'exact' || verdict === 'proche' ? 'ok' : 'ko'}`}>
          <strong>
            {verdict === 'exact'
              ? 'Parfait !'
              : verdict === 'proche'
                ? 'Juste. Vérifie les accents et les lettres spéciales :'
                : 'Pas tout à fait. La bonne phrase :'}
          </strong>
          <div className="latin">{phrase.cible}</div>
          <div className="muted">{phrase.fr}</div>
        </div>
      )}
    </>
  );
}
