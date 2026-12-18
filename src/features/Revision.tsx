import { useEffect, useMemo, useRef, useState } from 'react';
import { db } from '../db/db';
import type { Card, Competence, Langue } from '../db/schema';
import type { Lecon } from '../content/lecon';
import type { Pack, VocabItem } from '../content/schema';
import { elementsGrammaire, type ElementGram, type Famille } from '../grammaire';
import { contextesParItem, LANGUES_CONTEXTE, type Contexte } from '../contexte';
import { noterCarte, type Note } from '../srs/fsrs';
import { choisirCartes, type ModeRevision } from '../srs/session';
import { CarteFlash, construireFaces } from '../revision/faces';

interface Props {
  langue: Langue;
  packs: Pack[];
  lecons: Lecon[];
  /** 'tout' : vocabulaire et grammaire ensemble (revoir une leçon). */
  famille: Famille | 'tout';
  mode: ModeRevision;
  /** Ids des mots ciblés (modes « derniere » et « lecon »). */
  itemIds: string[];
  onFini: () => void;
  onSegment: (c: Competence) => Promise<void>;
}

/** Une session de révision : au plus TAILLE_SESSION cartes, les cartes ratées reviennent dans la session. */
export function Revision({ langue, packs, lecons, famille, mode, itemIds, onFini, onSegment }: Props) {
  const [file, setFile] = useState<Card[] | null>(null);
  const [initial, setInitial] = useState(0);
  const [rejouees, setRejouees] = useState(0);
  const [vus, setVus] = useState(0);
  const [bonnes, setBonnes] = useState(0);
  const [ratees, setRatees] = useState<string[]>([]);
  const enNotation = useRef(false);
  const debut = useRef(Date.now());
  const dejaNotees = useRef(new Set<string>());

  const items = new Map<string, VocabItem>();
  packs.forEach((p) => p.vocabulaire.forEach((v) => items.set(v.id, v)));
  const gram = famille === 'vocab' ? new Map<string, ElementGram>() : elementsGrammaire(lecons.filter((l) => l.langue === langue));
  // phrases de contexte (kabyle) : pour chaque mot, les autres phrases des leçons où il réapparaît
  const contextes = useMemo(
    () => (famille !== 'grammaire' && LANGUES_CONTEXTE.includes(langue) ? contextesParItem(lecons, langue) : new Map<string, Contexte[]>()),
    [lecons, langue, famille],
  );
  const connu = (id?: string | null): boolean =>
    Boolean(id) && ((famille !== 'grammaire' && items.has(id!)) || (famille !== 'vocab' && gram.has(id!)));

  const source = { items, gram, contextes };
  const faces = (id: string, sens: Card['sens'], reps = 0) => construireFaces(source, id, sens, reps);

  useEffect(() => {
    void (async () => {
      await onSegment('revision');
      const toutes = await db.cards.where('langue').equals(langue).toArray();
      const connues = toutes.filter((c) => connu(c.itemId));
      const choisies = choisirCartes(connues, mode, new Set(itemIds), Date.now());
      setInitial(choisies.length);
      setFile(choisies);
      debut.current = Date.now();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [langue, mode, famille]);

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
              const r = faces(id, 'cible-fr')?.resume;
              return r && (
                <div key={id} className="ratee">
                  {r.node}
                  <span className="fr-ligne">{r.fr}</span>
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
  const f = carte.itemId ? faces(carte.itemId, carte.sens, carte.fsrs.reps) : null;
  if (!f) return null;

  const total = initial + rejouees;

  const noter = async (note: Note) => {
    if (enNotation.current) return; // double appui : une seule note par carte
    enNotation.current = true;
    if (note < 3 && carte.itemId) setRatees((r) => (r.includes(carte.itemId!) ? r : [...r, carte.itemId!]));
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
      <CarteFlash key={`${carte.id}-${vus}`} f={f} langue={langue} onNote={noter} />
    </section>
  );
}

