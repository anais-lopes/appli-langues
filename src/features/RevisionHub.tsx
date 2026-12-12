import { useState } from 'react';
import type { Competence, Langue } from '../db/schema';
import type { Pack } from '../content/schema';
import { LANGUES, infoLangue } from '../langues';
import { Revision } from './Revision';
import { Vocabulaire } from './Vocabulaire';

interface Props {
  packs: Pack[];
  initiale: Langue | null;
  onSegment: (l: Langue, c: Competence) => Promise<void>;
}

export function RevisionHub({ packs, initiale, onSegment }: Props) {
  const [mode, setMode] = useState<'flash' | 'vocab'>('flash');
  const [langue, setLangue] = useState<Langue | null>(initiale);

  const packsLangue = langue ? packs.filter((p) => p.langue === langue) : [];

  return (
    <>
      <h2>Révision</h2>
      <p className="muted">Revois ce que tu as appris à travers des situations concrètes.</p>

      <div className="segments" role="tablist">
        <button className={mode === 'flash' ? 'actif' : ''} onClick={() => setMode('flash')}>Flashcards</button>
        <button className={mode === 'vocab' ? 'actif' : ''} onClick={() => setMode('vocab')}>Vocabulaire</button>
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
                  onClick={() => setLangue(l.code)}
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
            <button style={{ padding: '2px 10px', fontSize: 13 }} onClick={() => setLangue(null)}>Changer</button>
          </p>
          {mode === 'flash' ? (
            <Revision
              key={langue}
              langue={langue}
              packs={packsLangue}
              onFini={() => setLangue(null)}
              onSegment={(c) => onSegment(langue, c)}
            />
          ) : (
            <Vocabulaire packs={packsLangue} />
          )}
        </>
      )}
    </>
  );
}
