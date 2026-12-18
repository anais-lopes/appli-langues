import { useEffect, useMemo, useRef, useState } from 'react';
import { db } from '../db/db';
import type { Card, Competence, Langue } from '../db/schema';
import type { Exercice, Lecon } from '../content/lecon';
import type { Pack, VocabItem } from '../content/schema';
import { contextesParItem, LANGUES_CONTEXTE } from '../contexte';
import { elementsGrammaire, estCarteGrammaire } from '../grammaire';
import { enregistrerTentative } from '../progression';
import { assurerCartes } from '../revision/cartes';
import { noterCarte, type Note } from '../srs/fsrs';
import { CarteFlash, construireFaces } from '../revision/faces';
import { construireSession, phrasesEtudiables, type Etape } from '../revision/plan';
import { Ordre, Qcm, type Repondre } from './lecons/Exercices';
import { Dictee, OrdreEcoute } from './EcouteExercices';

interface Props {
  langue: Langue;
  packs: Pack[];
  lecons: Lecon[];
  /** Durée visée de la session. */
  minutes: number;
  onFini: () => void;
  onSegment: (c: Competence) => Promise<void>;
}

/** Une pause (téléphone posé) ne compte pas : au-delà de 90 s sur une étape, on ne compte que 90 s. */
const PLAFOND_ETAPE_MS = 90_000;

interface Bilan {
  cartes: number;
  cartesSues: number;
  exercices: number;
  exercicesReussis: number;
}

/** Session de révision de durée choisie : cartes + phrases à assembler + phrases à comprendre, mélangées. */
export function SessionRevision({ langue, packs, lecons, minutes, onFini, onSegment }: Props) {
  const [file, setFile] = useState<Etape[] | null>(null);
  const [vus, setVus] = useState(0);
  const [bilan, setBilan] = useState<Bilan>({ cartes: 0, cartesSues: 0, exercices: 0, exercicesReussis: 0 });
  const [ratees, setRatees] = useState<string[]>([]);
  const [repondu, setRepondu] = useState<boolean | null>(null);
  const [termine, setTermine] = useState(false);
  const [, setTic] = useState(0);
  const cumul = useRef(0);
  const debutEtape = useRef(Date.now());
  const enNotation = useRef(false);
  const dejaNotees = useRef(new Set<string>());

  const items = useMemo(() => {
    const m = new Map<string, VocabItem>();
    packs.forEach((p) => p.vocabulaire.forEach((v) => m.set(v.id, v)));
    return m;
  }, [packs]);
  const leconsLangue = useMemo(() => lecons.filter((l) => l.langue === langue), [lecons, langue]);
  const gram = useMemo(() => elementsGrammaire(leconsLangue), [leconsLangue]);
  const contextes = useMemo(
    () => (LANGUES_CONTEXTE.includes(langue) ? contextesParItem(lecons, langue) : new Map()),
    [lecons, langue],
  );
  const source = { items, gram, contextes };

  useEffect(() => {
    void (async () => {
      await onSegment('revision');
      await assurerCartes(langue, packs, lecons);
      const now = Date.now();
      const toutes = await db.cards.where('langue').equals(langue).toArray();
      const connues = toutes.filter((c) => c.itemId && (gram.has(c.itemId) || items.has(c.itemId)));
      const avecCarte = new Set(connues.filter((c) => !estCarteGrammaire(c)).map((c) => c.itemId!));
      const attempts = await db.attempts.where('langue').equals(langue).toArray();
      const phrases = phrasesEtudiables(leconsLangue, langue, avecCarte);
      setFile(construireSession({ minutes, now, cartes: connues, phrases, attempts }));
      debutEtape.current = Date.now();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [langue, minutes]);

  // rafraîchit le temps restant affiché
  useEffect(() => {
    const t = window.setInterval(() => setTic((n) => n + 1), 5000);
    return () => window.clearInterval(t);
  }, []);

  if (!file) return <p className="muted">Je prépare ta session…</p>;

  if (file.length === 0 && !termine && vus === 0) {
    return (
      <section className="carte-ui">
        <p>Rien à proposer pour l'instant : termine d'abord le vocabulaire d'une leçon.</p>
        <button className="primaire" onClick={onFini}>Retour</button>
      </section>
    );
  }

  const cibleMs = minutes * 60_000;
  const actifMs = () => cumul.current + Math.min(Date.now() - debutEtape.current, PLAFOND_ETAPE_MS);

  if (termine || file.length === 0) {
    const total = bilan.cartes + bilan.exercices;
    const sues = bilan.cartesSues + bilan.exercicesReussis;
    return (
      <section className="carte-ui resultat">
        <p className="muted">Session terminée · {Math.max(1, Math.round(cumul.current / 60_000))} min</p>
        <div className="score">{total > 0 ? Math.round((100 * sues) / total) : 0} %</div>
        <p>
          {sues} réussie(s) sur {total} : {bilan.cartes} carte(s), {bilan.exercices} exercice(s) de phrases.
        </p>
        {ratees.length > 0 && (
          <div className="liste-ratees">
            <strong>À retravailler</strong>
            {ratees.map((id) => {
              const r = construireFaces(source, id, 'cible-fr')?.resume;
              return (
                r && (
                  <div key={id} className="ratee">
                    {r.node}
                    <span className="fr-ligne">{r.fr}</span>
                  </div>
                )
              );
            })}
          </div>
        )}
        <div className="rangee" style={{ justifyContent: 'center' }}>
          <button className="primaire" onClick={onFini}>Terminer</button>
        </div>
      </section>
    );
  }

  const etape = file[0];
  const restantMin = Math.max(0, Math.ceil((cibleMs - actifMs()) / 60_000));

  /** Passe à l'étape suivante ; la session s'arrête quand la durée choisie est écoulée. */
  const avancer = (reste: Etape[]) => {
    cumul.current += Math.min(Date.now() - debutEtape.current, PLAFOND_ETAPE_MS);
    debutEtape.current = Date.now();
    setVus((v) => v + 1);
    setRepondu(null);
    setFile(reste);
    if (cumul.current >= cibleMs || reste.length === 0) setTermine(true);
  };

  const noter = async (note: Note) => {
    if (etape.genre !== 'carte' || enNotation.current) return;
    enNotation.current = true;
    const carte = etape.carte;
    if (note < 3 && carte.itemId) setRatees((r) => (r.includes(carte.itemId!) ? r : [...r, carte.itemId!]));
    const maj = await noterCarte(db, carte, note, Date.now() - debutEtape.current);
    const premiere = !dejaNotees.current.has(carte.id);
    dejaNotees.current.add(carte.id);
    const reste = file.slice(1);
    if (premiere) {
      setBilan((b) => ({ ...b, cartes: b.cartes + 1, cartesSues: b.cartesSues + (note >= 3 ? 1 : 0) }));
      if (note === 1) reste.splice(Math.min(4, reste.length), 0, { genre: 'carte', carte: maj });
    }
    avancer(reste);
    enNotation.current = false;
  };

  const repondre = (type: string, competence: Competence): Repondre => (correct, reponse) => {
    if (etape.genre === 'carte') return;
    setRepondu(correct);
    setBilan((b) => ({ ...b, exercices: b.exercices + 1, exercicesReussis: b.exercicesReussis + (correct ? 1 : 0) }));
    void enregistrerTentative(db, {
      segmentId: null,
      itemId: etape.phrase.id,
      langue,
      competence,
      type: `${type}-n${etape.genre === 'ecoute' ? etape.niveau : etape.phrase.niveau}`,
      correct,
      reponse,
      ms: Date.now() - debutEtape.current,
    });
  };

  const face = etape.genre === 'carte' && etape.carte.itemId ? construireFaces(source, etape.carte.itemId, etape.carte.sens, etape.carte.fsrs.reps) : null;
  if (etape.genre === 'carte' && !face) {
    // carte dont le contenu a disparu : on la saute
    window.setTimeout(() => avancer(file.slice(1)), 0);
    return null;
  }

  const exAssemblage: Exercice | null =
    etape.genre === 'assemblage'
      ? {
          id: etape.phrase.id,
          type: 'ordre',
          consigne: 'Assemble la phrase en kabyle.',
          fr: etape.phrase.fr,
          phrase: { cible: etape.phrase.cible },
        }
      : null;
  const exQcm: Exercice | null =
    etape.genre === 'qcm'
      ? {
          id: etape.phrase.id,
          type: 'qcm',
          question: `Que veut dire « ${etape.phrase.cible} » ?`,
          options: etape.options,
          reponse: 0,
        }
      : null;
  // écoute aux paliers 1 et 2 : on entend la phrase et on choisit sa traduction
  const exEcouteQcm: Exercice | null =
    etape.genre === 'ecoute' && etape.options
      ? {
          id: etape.phrase.id,
          type: 'qcm',
          question: 'Écoute, puis choisis la bonne traduction.',
          options: etape.options,
          reponse: 0,
          ecoute: { cible: etape.phrase.cible, audio: etape.phrase.audio },
        }
      : null;

  return (
    <section className="carte-ui flash">
      <button type="button" className="lien quitter" onClick={() => setTermine(true)}>← Arrêter</button>
      <div className="progression">
        <div className="muted">{restantMin > 0 ? `Encore environ ${restantMin} min` : 'Dernière question'}</div>
        <div className="barre"><span style={{ width: `${Math.min(100, (actifMs() / cibleMs) * 100)}%` }} /></div>
      </div>
      {face && etape.genre === 'carte' && (
        <CarteFlash key={`${etape.carte.id}-${vus}`} f={face} langue={langue} onNote={noter} />
      )}
      {exAssemblage && exAssemblage.type === 'ordre' && (
        <div key={`${exAssemblage.id}-${vus}`}>
          <Ordre ex={exAssemblage} langue={langue} onRepondre={repondre('assemblage', 'expression-ecrite')} />
        </div>
      )}
      {exQcm && exQcm.type === 'qcm' && (
        <div key={`${exQcm.id}-${vus}`}>
          <Qcm ex={exQcm} langue={langue} onRepondre={repondre('qcm', 'lecture')} />
        </div>
      )}
      {exEcouteQcm && exEcouteQcm.type === 'qcm' && (
        <div key={`${exEcouteQcm.id}-${vus}`}>
          <Qcm ex={exEcouteQcm} langue={langue} onRepondre={repondre('ecoute', 'ecoute')} />
        </div>
      )}
      {etape.genre === 'ecoute' && !etape.options && etape.niveau === 3 && (
        <div key={`${etape.phrase.id}-${vus}`}>
          <OrdreEcoute phrase={etape.phrase} langue={langue} onRepondre={repondre('ecoute', 'ecoute')} />
        </div>
      )}
      {etape.genre === 'ecoute' && !etape.options && etape.niveau === 4 && (
        <div key={`${etape.phrase.id}-${vus}`}>
          <Dictee phrase={etape.phrase} langue={langue} onRepondre={repondre('ecoute', 'ecoute')} />
        </div>
      )}
      {repondu !== null && (
        <button type="button" className="primaire large" style={{ marginTop: 14 }} onClick={() => avancer(file.slice(1))}>
          Suivant
        </button>
      )}
    </section>
  );
}

export type { Card };
