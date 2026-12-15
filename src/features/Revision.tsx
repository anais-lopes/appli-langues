import { useEffect, useRef, useState, type ReactNode } from 'react';
import { db } from '../db/db';
import type { Card, Competence, Langue } from '../db/schema';
import type { Lecon } from '../content/lecon';
import type { Pack, VocabItem } from '../content/schema';
import { elementsGrammaire, type ElementGram, type Famille } from '../grammaire';
import { noterCarte, type Note } from '../srs/fsrs';
import { choisirCartes, type ModeRevision } from '../srs/session';
import { Mot } from '../ui/Mot';
import { BoutonAudio } from '../ui/BoutonAudio';

interface Props {
  langue: Langue;
  packs: Pack[];
  lecons: Lecon[];
  famille: Famille;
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

interface Faces {
  etiquette?: string;
  recto: ReactNode;
  verso: ReactNode;
  long?: boolean;
  audio?: { texte: string; fichier?: string };
  details: ReactNode;
  resume: { node: ReactNode; fr: string };
}

/** Une session de révision : au plus TAILLE_SESSION cartes, les cartes ratées reviennent dans la session. */
export function Revision({ langue, packs, lecons, famille, mode, itemIds, onFini, onSegment }: Props) {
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
  const gram = famille === 'grammaire' ? elementsGrammaire(lecons.filter((l) => l.langue === langue)) : new Map<string, ElementGram>();
  const connu = (id?: string | null): boolean => Boolean(id) && (famille === 'grammaire' ? gram.has(id!) : items.has(id!));

  /** Ce qu'on affiche pour une carte : recto, verso, audio éventuel, détails et résumé (liste des cartes ratées). */
  const faces = (id: string, sens: Card['sens']): Faces | null => {
    const g = gram.get(id);
    if (g) {
      const ex = g.exemple;
      if (ex) {
        const cible = <Mot m={ex} grand />;
        return {
          etiquette: sens === 'fr-cible' ? 'Traduis' : 'Que veut dire cette phrase ?',
          recto: sens === 'fr-cible' ? ex.fr : cible,
          verso: sens === 'fr-cible' ? cible : ex.fr,
          long: sens === 'fr-cible',
          audio: { texte: ex.ecriture ?? ex.cible },
          details: (
            <div className="detail-gram muted">
              <strong>{g.regle}</strong>
              <div>{g.explication}</div>
            </div>
          ),
          resume: { node: <Mot m={ex} />, fr: ex.fr },
        };
      }
      return {
        etiquette: 'Rappelle la règle',
        recto: g.regle,
        verso: g.explication,
        long: true,
        details: (
          <div className="detail-gram">
            {g.exemples.map((x, k) => (
              <div key={k} className="exemple">
                <Mot m={x} />
                <div className="muted">{x.fr}</div>
              </div>
            ))}
          </div>
        ),
        resume: { node: <span>{g.regle}</span>, fr: '' },
      };
    }
    const v = items.get(id);
    if (!v) return null;
    const cible = <Mot m={v} grand />;
    return {
      recto: sens === 'cible-fr' ? cible : v.fr,
      verso: sens === 'cible-fr' ? v.fr : cible,
      audio: { texte: v.ecriture ?? v.cible, fichier: v.audio },
      details: (
        <>
          {v.translit && <div className="muted">{v.translit}</div>}
          {v.note && <div className="muted">{v.note}</div>}
          {v.exemple && (
            <div className="muted">
              <Mot m={v.exemple} />
              <br />
              {v.exemple.fr}
            </div>
          )}
        </>
      ),
      resume: { node: <Mot m={v} />, fr: v.fr },
    };
  };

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
  const f = carte.itemId ? faces(carte.itemId, carte.sens) : null;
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
      {f.etiquette && <div className="etiquette">{f.etiquette}</div>}
      <div className={`recto ${f.long ? 'long' : ''}`}>{f.recto}</div>
      {retourne ? (
        <>
          <div className={`verso ${f.long ? 'long' : ''}`}>{f.verso}</div>
          {f.audio && <BoutonAudio texte={f.audio.texte} langue={langue} fichier={f.audio.fichier} />}
          {f.details}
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
