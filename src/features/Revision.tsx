import { useEffect, useRef, useState } from 'react';
import { db } from '../db/db';
import type { Card, Competence, Langue } from '../db/schema';
import type { Pack, VocabItem } from '../content/schema';
import { cartesDues, creerCartesManquantes, noterCarte, type Note } from '../srs/fsrs';
import { Mot } from '../ui/Mot';

interface Props {
  langue: Langue;
  packs: Pack[];
  onFini: () => void;
  onSegment: (c: Competence) => Promise<void>;
}

export function Revision({ langue, packs, onFini, onSegment }: Props) {
  const [file, setFile] = useState<Card[] | null>(null);
  const [total, setTotal] = useState(0);
  const [retourne, setRetourne] = useState(false);
  const debut = useRef(Date.now());

  const items = new Map<string, VocabItem>();
  packs.forEach((p) => p.vocabulaire.forEach((v) => items.set(v.id, v)));

  useEffect(() => {
    void (async () => {
      await onSegment('revision');
      await creerCartesManquantes(db, langue, [...items.keys()]);
      const dues = await cartesDues(db, langue);
      setTotal(dues.length);
      setFile(dues);
      debut.current = Date.now();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [langue]);

  if (!file) return <p className="muted">Chargement…</p>;
  if (file.length === 0) {
    return (
      <section className="carte-ui">
        <p>Rien à réviser pour l'instant. Reviens plus tard.</p>
        <button className="primaire" onClick={onFini}>Retour</button>
      </section>
    );
  }

  const carte = file[0];
  const item = carte.itemId ? items.get(carte.itemId) : undefined;
  if (!item) {
    setFile(file.slice(1));
    return null;
  }

  // Pour l'arabe, le mot s'affiche avec son écriture arabe + sa translittération.
  const cibleNode = <Mot m={item} grand />;
  const recto = carte.sens === 'cible-fr' ? cibleNode : item.fr;
  const verso = carte.sens === 'cible-fr' ? item.fr : cibleNode;
  const fait = total - file.length;

  const noter = async (note: Note) => {
    await noterCarte(db, carte, note, Date.now() - debut.current);
    setRetourne(false);
    debut.current = Date.now();
    setFile(file.slice(1));
  };

  return (
    <section className="carte-ui flash">
      <div className="progression">
        <div className="muted">{fait + 1} / {total}</div>
        <div className="barre"><span style={{ width: `${(fait / total) * 100}%` }} /></div>
      </div>
      <div className="recto">{recto}</div>
      {retourne ? (
        <>
          <div className="verso">{verso}</div>
          {item.translit && <div className="muted">{item.translit}</div>}
          {item.note && <div className="muted">{item.note}</div>}
          {item.exemple && (
            <div className="muted">
              <Mot m={item.exemple} />
              <br />
              {item.exemple.fr}
            </div>
          )}
          <div className="notes">
            <button className="n1" onClick={() => noter(1)}>Encore</button>
            <button className="n2" onClick={() => noter(2)}>Difficile</button>
            <button className="n3" onClick={() => noter(3)}>Bien</button>
            <button className="n4" onClick={() => noter(4)}>Facile</button>
          </div>
        </>
      ) : (
        <button className="primaire large" onClick={() => setRetourne(true)}>Voir la réponse</button>
      )}
    </section>
  );
}
