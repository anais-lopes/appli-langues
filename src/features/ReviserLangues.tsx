import { useState } from 'react';
import type { Langue } from '../db/schema';
import { LANGUES } from '../langues';
import { ChoixDuree } from '../ui/ChoixDuree';

interface Props {
  /** Lance la session (la durée est choisie dans la fenêtre qui s'ouvre après le choix de la langue). */
  onLancer: (langue: Langue, minutes: number) => void;
}

/** Page « Réviser » : on choisit la langue, puis la durée dans une fenêtre, puis la session commence. */
export function ReviserLangues({ onLancer }: Props) {
  const [choisie, setChoisie] = useState<Langue | null>(null);
  const info = LANGUES.find((l) => l.code === choisie);

  return (
    <>
      <h2>Réviser</h2>
      <p className="muted">Dans quelle langue ?</p>
      <div className="cartes-langues">
        {LANGUES.map((l) => (
          <button
            key={l.code}
            type="button"
            className="carte-langue"
            style={{ ['--fond' as string]: l.fond, ['--couleur' as string]: l.couleur }}
            onClick={() => setChoisie(l.code)}
          >
            <span className="badge" aria-hidden="true">{l.symbole}</span>
            <span>
              <span className="nom">{l.nom}</span>
              <span className="detail">{l.sousTitre}</span>
            </span>
          </button>
        ))}
      </div>
      {info && choisie && (
        <ChoixDuree
          langue={info.nom}
          onAnnuler={() => setChoisie(null)}
          onChoix={(m) => {
            onLancer(choisie, m);
            setChoisie(null);
          }}
        />
      )}
    </>
  );
}
