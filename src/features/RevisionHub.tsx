import { useEffect, useMemo, useState } from 'react';
import { db } from '../db/db';
import type { Card, Competence, Langue } from '../db/schema';
import type { Lecon } from '../content/lecon';
import type { Pack } from '../content/schema';
import { elementsDeLecon, elementsGrammaire, type Famille } from '../grammaire';
import { assurerCartes } from '../revision/cartes';
import { resumerRevision, TAILLE_SESSION, type ModeRevision } from '../srs/session';
import { ChoixLangue } from '../ui/ChoixLangue';
import { Revision } from './Revision';
import { Rappel } from './Rappel';

export interface DemandeRevision {
  mode: ModeRevision;
  ids?: string[];
  famille: Famille | 'tout';
}

interface Props {
  packs: Pack[];
  lecons: Lecon[];
  langue: Langue;
  onLangue: (l: Langue) => void;
  onSegment: (l: Langue, c: Competence) => Promise<void>;
}

function quand(ts: number, now: number): string {
  const h = (ts - now) / 3_600_000;
  if (h < 1) return 'dans moins d\'une heure';
  if (h < 24) return `dans ${Math.round(h)} h`;
  const j = Math.round(h / 24);
  return j <= 1 ? 'demain' : `dans ${j} jours`;
}

/**
 * Onglet Révisions : trois choix, dans la langue sélectionnée.
 *  1. les cartes de vocabulaire à revoir ; 2. la grammaire à revoir ; 3. revoir une leçon au choix.
 * (Les sessions chronométrées se lancent depuis le bouton « Réviser » de l'accueil.)
 */
export function RevisionHub({ packs, lecons, langue, onLangue, onSegment }: Props) {
  const [session, setSession] = useState<DemandeRevision | null>(null);
  const [run, setRun] = useState(0);
  const [choixLecon, setChoixLecon] = useState(false);
  const [donnees, setDonnees] = useState<{ langue: Langue; cartes: Card[] } | null>(null);

  const packsLangue = useMemo(() => packs.filter((p) => p.langue === langue), [packs, langue]);
  const leconsLangue = useMemo(() => lecons.filter((l) => l.langue === langue), [lecons, langue]);

  // (re)charge les cartes au retour sur l'écran de choix
  useEffect(() => {
    if (session) return;
    let actif = true;
    void (async () => {
      await assurerCartes(langue, packsLangue, leconsLangue);
      const cartes = await db.cards.where('langue').equals(langue).toArray();
      if (actif) setDonnees({ langue, cartes });
    })();
    return () => {
      actif = false;
    };
  }, [langue, session, packsLangue, leconsLangue]);

  const lancer = (d: DemandeRevision) => {
    setRun((r) => r + 1);
    setSession(d);
  };

  if (session) {
    return (
      <>
        <h2>Révisions</h2>
        <Revision
          key={`${langue}-${run}`}
          langue={langue}
          packs={packsLangue}
          lecons={leconsLangue}
          famille={session.famille}
          mode={session.mode}
          itemIds={session.ids ?? []}
          onFini={() => setSession(null)}
          onSegment={(c) => onSegment(langue, c)}
        />
      </>
    );
  }

  const contenu = () => {
    if (!donnees || donnees.langue !== langue) return <p className="muted">Chargement…</p>;
    const now = Date.now();
    const idsVocab = new Set(packsLangue.flatMap((p) => p.vocabulaire.map((v) => v.id)));
    const idsGram = new Set(elementsGrammaire(leconsLangue).keys());
    const vivantes = donnees.cartes.filter((c) => !c.suspendue && !c.deletedAt && c.itemId);
    const vocab = resumerRevision(vivantes.filter((c) => idsVocab.has(c.itemId!)), now);
    const gram = resumerRevision(vivantes.filter((c) => idsGram.has(c.itemId!)), now);

    const lecons = leconsLangue
      .map((l) => {
        const ids = [...l.expressions.map((e) => e.id), ...elementsDeLecon(l).map((e) => e.id)];
        const set = new Set(ids);
        return { lecon: l, ids, cartes: vivantes.filter((c) => set.has(c.itemId!)).length };
      })
      .filter((l) => l.cartes > 0);

    if (choixLecon) {
      return (
        <>
          <button type="button" className="lien" onClick={() => setChoixLecon(false)}>← Retour</button>
          <h3>Quelle leçon veux-tu revoir ?</h3>
          {lecons.length === 0 && (
            <p className="muted">Aucune leçon à réviser pour l'instant : termine l'activité « Vocabulaire » d'une leçon.</p>
          )}
          {lecons.map(({ lecon: l, ids, cartes }) => (
            <button key={l.leconId} type="button" className="carte-ui activite" onClick={() => lancer({ mode: 'lecon', ids, famille: 'tout' })}>
              <span className="ic ic-violet" aria-hidden="true">{l.emoji}</span>
              <span className="corps">
                <span className="titre">{l.numero}. {l.titre}</span>
                <span className="muted">{cartes} carte(s)</span>
              </span>
            </button>
          ))}
        </>
      );
    }

    const detail = (r: { suivies: number; dues: number; prochaine: number | null }, vide: string) =>
      r.suivies === 0
        ? vide
        : r.dues > 0
          ? `${r.dues} à revoir${r.dues > TAILLE_SESSION ? ` (${TAILLE_SESSION} par session)` : ''}`
          : r.prochaine
            ? `Tu es à jour · prochaine révision ${quand(r.prochaine, now)}`
            : 'Tu es à jour';

    return (
      <>
        <button
          type="button"
          className="carte-ui activite"
          disabled={vocab.dues === 0}
          style={vocab.dues === 0 ? { opacity: 0.55 } : undefined}
          onClick={() => lancer({ mode: 'tout', famille: 'vocab' })}
        >
          <span className="ic ic-violet" aria-hidden="true">🃏</span>
          <span className="corps">
            <span className="titre">Cartes de vocabulaire à revoir</span>
            <span className="muted">{detail(vocab, 'Termine l\'activité « Vocabulaire » d\'une leçon pour commencer.')}</span>
          </span>
          {vocab.dues > 0 && <span className="score-pastille">{vocab.dues}</span>}
        </button>

        <button
          type="button"
          className="carte-ui activite"
          disabled={gram.dues === 0}
          style={gram.dues === 0 ? { opacity: 0.55 } : undefined}
          onClick={() => lancer({ mode: 'tout', famille: 'grammaire' })}
        >
          <span className="ic ic-rose" aria-hidden="true">📐</span>
          <span className="corps">
            <span className="titre">Grammaire à revoir</span>
            <span className="muted">{detail(gram, 'Termine l\'activité « Grammaire » d\'une leçon pour commencer.')}</span>
          </span>
          {gram.dues > 0 && <span className="score-pastille">{gram.dues}</span>}
        </button>

        <button type="button" className="carte-ui activite" onClick={() => setChoixLecon(true)}>
          <span className="ic ic-violet" aria-hidden="true">📖</span>
          <span className="corps">
            <span className="titre">Revoir une leçon</span>
            <span className="muted">Choisis la leçon que tu veux travailler</span>
          </span>
        </button>
      </>
    );
  };

  return (
    <>
      <h2>Révisions</h2>
      <ChoixLangue langue={langue} onChange={onLangue} />
      {contenu()}
      <Rappel />
    </>
  );
}
