import { useEffect, useRef, useState, type ReactNode } from 'react';
import { db } from '../db/db';
import type { Card, Competence, Langue } from '../db/schema';
import type { Pack, VocabItem } from '../content/schema';
import { noterCarte, type Note } from '../srs/fsrs';
import { choisirCartes, type ModeRevision } from '../srs/session';
import { Mot } from '../ui/Mot';
import { BoutonAudio } from '../ui/BoutonAudio';

interface Props {
  langue: Langue;
  packs: Pack[];
  mode: ModeRevision;
  /** Ids des mots ciblés (modes « derniere » et « lecon »). */
  itemIds: string[];
  onFini: () => void;
  onSegment: (c: Competence) => Promise<void>;
}

/* Les trois réponses : croix rouge = non su, disque à moitié plein orange = à moitié su, coche verte = su. */
const Icone = ({ children }: { children: ReactNode }) => (
  <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
const IconeCroix = () => (
  <Icone><path d="M6 6l12 12M18 6L6 18" /></Icone>
);
const IconeCoche = () => (
  <Icone><path d="M4.5 12.5l5 5L19.5 7" /></Icone>
);
const IconeMoitie = () => (
  <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true">
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none" />
  </svg>
);

/** Une session de révision : au plus TAILLE_SESSION cartes, les cartes ratées reviennent dans la session. */
export function Revision({ langue, packs, mode, itemIds, onFini, onSegment }: Props) {
  const [file, setFile] = useState<Card[] | null>(null);
  const [initial, setInitial] = useState(0);
  const [rejouees, setRejouees] = useState(0);
  const [vus, setVus] = useState(0);
  const [bonnes, setBonnes] = useState(0);
  const [retourne, setRetourne] = useState(false);
  const [ratees, setRatees] = useState<string[]>([]);
  const enNotation = useRef(false);
  const debut = useRef(Date.now());
  const dejaNotees = useRef(new Set<string>());

  const items = new Map<string, VocabItem>();
  packs.forEach((p) => p.vocabulaire.forEach((v) => items.set(v.id, v)));

  useEffect(() => {
    void (async () => {
      await onSegment('revision');
      const toutes = await db.cards.where('langue').equals(langue).toArray();
      const connues = toutes.filter((c) => c.itemId && items.has(c.itemId));
      const choisies = choisirCartes(connues, mode, new Set(itemIds), Date.now());
      setInitial(choisies.length);
      setFile(choisies);
      debut.current = Date.now();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [langue, mode]);

  if (!file) return <p className="muted">Chargement…</p>;

  if (initial === 0) {
    return (
      <section className="carte-ui">
        <p>Rien à réviser pour l'instant. Reviens plus tard.</p>
        <button className="primaire" onClick={onFini}>Retour</button>
      </section>
    );
  }

  if (file.length === 0) {
    const pct = Math.round((100 * bonnes) / initial);
    return (
      <section className="carte-ui resultat">
        <p className="muted">Session terminée</p>
        <div className="score">{pct} %</div>
        <p>{bonnes} carte(s) sue(s) du premier coup sur {initial}.</p>
        {ratees.length > 0 && (
          <div className="liste-ratees">
            <strong>À retravailler</strong>
            {ratees.map((id) => {
              const m = items.get(id)!;
              return (
                <div key={id} className="ratee">
                  <Mot m={m} />
                  <span className="fr-ligne">{m.fr}</span>
                </div>
              );
            })}
          </div>
        )}
        <p className="muted">Chaque carte reviendra toute seule, de plus en plus espacée si tu la connais bien.</p>
        <div className="rangee" style={{ justifyContent: 'center' }}>
          <button className="primaire" onClick={onFini}>Terminer</button>
        </div>
      </section>
    );
  }

  const carte = file[0];
  const item = carte.itemId ? items.get(carte.itemId) : undefined;
  if (!item) return null;

  const total = initial + rejouees;
  const cibleNode = <Mot m={item} grand />;
  const recto = carte.sens === 'cible-fr' ? cibleNode : item.fr;
  const verso = carte.sens === 'cible-fr' ? item.fr : cibleNode;

  const noter = async (note: Note) => {
    if (enNotation.current) return; // double appui : une seule note par carte
    enNotation.current = true;
    if (note < 3) setRatees((r) => (r.includes(item.id) ? r : [...r, item.id]));
    const maj = await noterCarte(db, carte, note, Date.now() - debut.current);
    const premiere = !dejaNotees.current.has(carte.id);
    dejaNotees.current.add(carte.id);
    const reste = file.slice(1);
    if (premiere) {
      if (note >= 3) setBonnes((b) => b + 1);
      if (note === 1) {
        // carte ratée : elle revient quelques cartes plus tard, dans la même session
        reste.splice(Math.min(4, reste.length), 0, maj);
        setRejouees((r) => r + 1);
      }
    }
    setVus((v) => v + 1);
    setRetourne(false);
    debut.current = Date.now();
    setFile(reste);
    enNotation.current = false;
  };

  return (
    <section className="carte-ui flash">
      <button type="button" className="lien quitter" onClick={onFini}>← Arrêter</button>
      <div className="progression">
        <div className="muted">{vus + 1} / {total}</div>
        <div className="barre"><span style={{ width: `${(vus / total) * 100}%` }} /></div>
      </div>
      <div className="recto">{recto}</div>
      {retourne ? (
        <>
          <div className="verso">{verso}</div>
          <BoutonAudio texte={item.ecriture ?? item.cible} langue={langue} fichier={item.audio} />
          {item.translit && <div className="muted">{item.translit}</div>}
          {item.note && <div className="muted">{item.note}</div>}
          {item.exemple && (
            <div className="muted">
              <Mot m={item.exemple} />
              <br />
              {item.exemple.fr}
            </div>
          )}
          <div className="notes" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            <button
              className="n1"
              aria-label="Non su"
              title="Non su"
              style={{ color: '#e03131', padding: '14px 4px' }}
              onClick={() => noter(1)}
            >
              <IconeCroix />
            </button>
            <button
              className="n2"
              aria-label="Su à moitié, à retravailler"
              title="Su à moitié, à retravailler"
              style={{ padding: '14px 4px' }}
              onClick={() => noter(2)}
            >
              <IconeMoitie />
            </button>
            <button
              className="n3"
              aria-label="Su"
              title="Su"
              style={{ padding: '14px 4px' }}
              onClick={() => noter(3)}
            >
              <IconeCoche />
            </button>
          </div>
        </>
      ) : (
        <button className="primaire large" onClick={() => setRetourne(true)}>Voir la réponse</button>
      )}
    </section>
  );
}
