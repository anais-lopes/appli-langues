import { useEffect, useRef, useState } from 'react';
import { db } from '../db/db';
import type { Card, Competence, Langue } from '../db/schema';
import type { Pack, VocabItem } from '../content/schema';
import { cartesDues, creerCartesManquantes, noterCarte, type Note } from '../srs/fsrs';

interface Props {
  langue: Langue;
  packs: Pack[];
  onFini: () => void;
  onSegment: (c: Competence) => Promise<void>;
}

export function Revision({ langue, packs, onFini, onSegment }: Props) {
  const [file, setFile] = useState<Card[] | null>(null);
  const [retourne, setRetourne] = useState(false);
  const debut = useRef(Date.now());

  const items = new Map<string, VocabItem>();
  packs.forEach((p) => p.vocabulaire.forEach((v) => items.set(v.id, v)));

  useEffect(() => {
    void (async () => {
      await onSegment('revision');
      await creerCartesManquantes(db, langue, [...items.keys()]);
      setFile(await cartesDues(db, langue));
      debut.current = Date.now();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [langue]);

  if (!file) return <p className="muted">Chargement…</p>;
  if (file.length === 0) {
    return (
      <section className="carte-ui">
        <p>Rien à réviser pour l'instant.</p>
        <button onClick={onFini}>Retour</button>
      </section>
    );
  }

  const carte = file[0];
  const item = carte.itemId ? items.get(carte.itemId) : undefined;
  if (!item) {
    // contenu supprimé : on ignore la carte
    setFile(file.slice(1));
    return null;
  }

  const recto = carte.sens === 'cible-fr' ? item.cible : item.fr;
  const verso = carte.sens === 'cible-fr' ? item.fr : item.cible;

  const noter = async (note: Note) => {
    await noterCarte(db, carte, note, Date.now() - debut.current);
    setRetourne(false);
    debut.current = Date.now();
    setFile(file.slice(1));
  };

  return (
    <section className="carte-ui flash">
      <div className="muted">{file.length} carte(s) restante(s)</div>
      <div className="recto">{recto}</div>
      {retourne ? (
        <>
          <div className="verso">{verso}</div>
          {item.translit && <div className="muted">{item.translit}</div>}
          {item.exemple && (
            <div className="muted">
              {item.exemple.cible}
              <br />
              {item.exemple.fr}
            </div>
          )}
          <div className="rangee">
            <button onClick={() => noter(1)}>Encore</button>
            <button onClick={() => noter(2)}>Difficile</button>
            <button className="primaire" onClick={() => noter(3)}>Bien</button>
            <button onClick={() => noter(4)}>Facile</button>
          </div>
        </>
      ) : (
        <button className="primaire" onClick={() => setRetourne(true)}>Afficher la réponse</button>
      )}
    </section>
  );
}
