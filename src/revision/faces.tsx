import { useState, type ReactNode } from 'react';
import type { Card, Langue } from '../db/schema';
import type { VocabItem } from '../content/schema';
import type { ElementGram } from '../grammaire';
import { choisirContexte, comparerSaisie, type Contexte } from '../contexte';
import type { Note } from '../srs/fsrs';
import { Mot } from '../ui/Mot';
import { BoutonAudio } from '../ui/BoutonAudio';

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

export interface Faces {
  etiquette?: string;
  recto: ReactNode;
  verso: ReactNode;
  long?: boolean;
  audio?: { texte: string; fichier?: string };
  details: ReactNode;
  resume: { node: ReactNode; fr: string };
  /** Mot à écrire (révision en contexte, sens fr → langue apprise) : affiche un champ de saisie. */
  saisie?: string;
}

/** Ce qu'il faut savoir pour afficher une carte. */
export interface SourceCartes {
  items: ReadonlyMap<string, VocabItem>;
  gram: ReadonlyMap<string, ElementGram>;
  contextes: ReadonlyMap<string, Contexte[]>;
}

/** La phrase d'un contexte, avec le mot surligné ou remplacé par un trou. */
function PhraseContexte({ c, trou = false }: { c: Contexte; trou?: boolean }) {
  return (
    <span className="latin">
      {c.cible.slice(0, c.debut)}
      {trou ? <span className="trou">{'_____'}</span> : <mark className="surbrillance">{c.cible.slice(c.debut, c.fin)}</mark>}
      {c.cible.slice(c.fin)}
    </span>
  );
}

/** Ce qu'on affiche pour une carte : recto, verso, audio éventuel, détails et résumé (liste des cartes ratées). */
export function construireFaces(src: SourceCartes, id: string, sens: Card['sens'], reps = 0): Faces | null {
  const g = src.gram.get(id);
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
  const v = src.items.get(id);
  if (!v) return null;
  const ctx = choisirContexte(src.contextes.get(id), reps);
  if (ctx) {
    const attendu = ctx.cible.slice(ctx.debut, ctx.fin);
    const phrase = (
      <div className="exemple">
        <PhraseContexte c={ctx} />
        <div className="muted">{ctx.fr}</div>
      </div>
    );
    const note = v.note && <div className="muted">{v.note}</div>;
    return sens === 'cible-fr'
      ? {
          etiquette: 'Que veut dire le mot en surbrillance ?',
          recto: <PhraseContexte c={ctx} />,
          verso: v.fr,
          long: true,
          audio: { texte: v.ecriture ?? v.cible, fichier: v.audio },
          details: (
            <>
              {phrase}
              {note}
            </>
          ),
          resume: { node: <Mot m={v} />, fr: v.fr },
        }
      : {
          etiquette: 'Écris le mot qui manque',
          recto: (
            <>
              <span className="fr-phrase">{ctx.fr}</span>
              <PhraseContexte c={ctx} trou />
            </>
          ),
          verso: <span className="latin">{attendu}</span>,
          long: true,
          audio: { texte: v.ecriture ?? v.cible, fichier: v.audio },
          saisie: attendu,
          details: (
            <>
              {phrase}
              <div className="muted">Le mot de la carte : {v.cible} — {v.fr}</div>
              {note}
            </>
          ),
          resume: { node: <Mot m={v} />, fr: v.fr },
        };
  }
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
}

function Verdict({ saisie, attendu }: { saisie: string; attendu: string }) {
  const v = comparerSaisie(saisie, attendu);
  if (v === 'vide') return null;
  if (v === 'faux') return <div style={{ color: '#e03131', fontWeight: 700 }}>✗ Tu as écrit : {saisie}</div>;
  return (
    <div style={{ color: '#2f9e44', fontWeight: 700 }}>
      {v === 'exact' ? '✓ Parfait' : '✓ Juste — vérifie les accents et les lettres spéciales'}
    </div>
  );
}

/** Une carte à retourner, puis à noter (croix / moitié / coche). À monter avec une `key` propre à chaque passage. */
export function CarteFlash({ f, langue, onNote }: { f: Faces; langue: Langue; onNote: (n: Note) => void }) {
  const [retourne, setRetourne] = useState(false);
  const [saisie, setSaisie] = useState('');
  return (
    <>
      {f.etiquette && <div className="etiquette">{f.etiquette}</div>}
      <div className={`recto ${f.long ? 'long' : ''}`}>{f.recto}</div>
      {f.saisie !== undefined && !retourne && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setRetourne(true);
          }}
        >
          <input
            className="recherche"
            type="text"
            placeholder="Écris le mot (facultatif)"
            value={saisie}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => setSaisie(e.target.value)}
          />
        </form>
      )}
      {retourne ? (
        <>
          {f.saisie !== undefined && <Verdict saisie={saisie} attendu={f.saisie} />}
          <div className={`verso ${f.long ? 'long' : ''}`}>{f.verso}</div>
          {f.audio && <BoutonAudio texte={f.audio.texte} langue={langue} fichier={f.audio.fichier} />}
          {f.details}
          <div className="notes" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            <button className="n1" aria-label="Non su" title="Non su" style={{ color: '#e03131', padding: '14px 4px' }} onClick={() => onNote(1)}>
              <IconeCroix />
            </button>
            <button className="n2" aria-label="Su à moitié, à retravailler" title="Su à moitié, à retravailler" style={{ padding: '14px 4px' }} onClick={() => onNote(2)}>
              <IconeMoitie />
            </button>
            <button className="n3" aria-label="Su" title="Su" style={{ padding: '14px 4px' }} onClick={() => onNote(3)}>
              <IconeCoche />
            </button>
          </div>
        </>
      ) : (
        <button className="primaire large" onClick={() => setRetourne(true)}>Voir la réponse</button>
      )}
    </>
  );
}
