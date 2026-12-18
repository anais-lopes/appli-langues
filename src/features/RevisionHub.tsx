import { useEffect, useMemo, useState } from 'react';
import { db } from '../db/db';
import type { Attempt, Card, Competence, Langue, Progress } from '../db/schema';
import type { Lecon } from '../content/lecon';
import type { Pack, VocabItem } from '../content/schema';
import { calculerStats } from '../stats';
import { elementsDeLecon, type Famille } from '../grammaire';
import { lireProgressions } from '../progression';
import { creerCartesGrammaire, creerCartesManquantes } from '../srs/fsrs';
import { choisirCartes, derniereLecon, resumerRevision, TAILLE_SESSION, type ModeRevision } from '../srs/session';
import { ChoixLangue } from '../ui/ChoixLangue';
import { Revision } from './Revision';
import { SessionRevision } from './SessionRevision';
import { DUREES_MINUTES } from '../revision/plan';
import { estCarteGrammaire } from '../grammaire';
import { Rappel } from './Rappel';

/** Langues qui ont le nouvel écran « Réviser » (sessions chronométrées). */
const LANGUES_SESSION: readonly Langue[] = ['kab'];

export interface DemandeRevision {
  mode: ModeRevision;
  ids?: string[];
  famille?: Famille;
}

interface Props {
  packs: Pack[];
  lecons: Lecon[];
  langue: Langue;
  onLangue: (l: Langue) => void;
  onLecon: (leconId: string) => void;
  onSegment: (l: Langue, c: Competence) => Promise<void>;
}

function quand(ts: number, now: number): string {
  const h = (ts - now) / 3_600_000;
  if (h < 1) return 'dans moins d\'une heure';
  if (h < 24) return `dans ${Math.round(h)} h`;
  const j = Math.round(h / 24);
  return j <= 1 ? 'demain' : `dans ${j} jours`;
}

export function RevisionHub({ packs, lecons, langue, onLangue, onLecon, onSegment }: Props) {
  const [famille, setFamille] = useState<Famille>('vocab');
  const [session, setSession] = useState<DemandeRevision | null>(null);
  const [run, setRun] = useState(0);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [avance, setAvance] = useState(false);
  const [donnees, setDonnees] = useState<{ langue: Langue; cartes: Card[]; progs: Map<string, Progress>; attempts: Attempt[] } | null>(null);

  const packsLangue = useMemo(() => packs.filter((p) => p.langue === langue), [packs, langue]);
  const leconsLangue = useMemo(() => lecons.filter((l) => l.langue === langue), [lecons, langue]);

  // (re)charge les cartes et la progression au retour sur l'écran de choix
  useEffect(() => {
    if (session || minutes !== null) return;
    let actif = true;
    void (async () => {
      const progs = await lireProgressions(db, langue);
      // les packs de vocabulaire « libres » (hors leçons) ont leurs cartes créées d'office ;
      // celles des leçons sont créées quand on termine l'activité « Vocabulaire ».
      const libres = packsLangue.filter((p) => p.theme !== 'lecon').flatMap((p) => p.vocabulaire.map((v) => v.id));
      if (libres.length) await creerCartesManquantes(db, langue, libres);
      // la grammaire d'une leçon entre dans les révisions quand on a terminé son activité « Grammaire »
      const faites = leconsLangue.filter((l) => progs.get(l.leconId)?.activites?.includes('grammaire'));
      if (faites.length) await creerCartesGrammaire(db, langue, faites);
      const cartes = await db.cards.where('langue').equals(langue).toArray();
      const attempts = await db.attempts.where('langue').equals(langue).toArray();
      if (actif) setDonnees({ langue, cartes, progs, attempts });
    })();
    return () => {
      actif = false;
    };
  }, [langue, session, minutes, packsLangue, leconsLangue]);

  const lancer = (d: DemandeRevision) => {
    setRun((r) => r + 1);
    setSession({ ...d, famille: d.famille ?? famille });
  };

  if (minutes !== null) {
    return (
      <>
        <h2>Révisions</h2>
        <SessionRevision
          key={`${langue}-s${run}`}
          langue={langue}
          packs={packsLangue}
          lecons={leconsLangue}
          minutes={minutes}
          onFini={() => setMinutes(null)}
          onSegment={(c) => onSegment(langue, c)}
        />
      </>
    );
  }

  if (session) {
    return (
      <>
        <h2>Révisions</h2>
        <Revision
          key={`${langue}-${run}`}
          langue={langue}
          packs={packsLangue}
          lecons={leconsLangue}
          famille={session.famille ?? 'vocab'}
          mode={session.mode}
          itemIds={session.ids ?? []}
          onFini={() => setSession(null)}
          onSegment={(c) => onSegment(langue, c)}
        />
      </>
    );
  }

  const plan = () => {
    if (!donnees || donnees.langue !== langue) return null;
    const items = new Map<string, VocabItem>();
    packsLangue.forEach((p) => p.vocabulaire.forEach((v) => items.set(v.id, v)));
    const { suggestions } = calculerStats({
      langue, lecons: leconsLangue, items, cards: donnees.cartes, progs: donnees.progs, attempts: donnees.attempts,
    });
    // les cartes dues de l'onglet affiché sont déjà dans l'encadré du jour
    const doublon = famille === 'grammaire' ? 'dues-grammaire' : 'dues';
    const etapes = suggestions.filter((sug) => sug.id !== doublon);
    return (
      <>
        <h3>Mon plan d'apprentissage</h3>
        {etapes.length === 0 && <p className="muted">Rien d'autre à suggérer pour l'instant.</p>}
        {etapes.map((sug, i) => {
          const a = sug.action;
          return (
            <div key={sug.id} className="carte-ui suggestion">
              <span className="ic ic-violet" aria-hidden="true">{sug.icone}</span>
              <div className="corps">
                <strong>{i + 1}. {sug.titre}</strong>
                <div className="muted">{sug.detail}</div>
                <button
                  type="button"
                  className={i === 0 ? 'primaire' : ''}
                  onClick={() => (a.type === 'lecon' ? onLecon(a.leconId) : lancer({ mode: a.mode, ids: a.ids, famille: a.famille ?? 'vocab' }))}
                >
                  {sug.bouton}
                </button>
              </div>
            </div>
          );
        })}
      </>
    );
  };

  const choix = () => {
    if (!donnees || donnees.langue !== langue) return <p className="muted">Chargement…</p>;
    const now = Date.now();
    const gram = famille === 'grammaire';

    // les « groupes » : thèmes de vocabulaire, ou leçons pour la grammaire
    const groupes = gram
      ? leconsLangue
          .map((l) => ({ id: l.leconId, titre: `${l.numero}. ${l.titre}`, ids: elementsDeLecon(l).map((e) => e.id) }))
          .filter((g) => g.ids.length > 0)
      : packsLangue.map((p) => ({ id: p.packId, titre: p.titre, ids: p.vocabulaire.map((v) => v.id) }));
    const connus = new Set(groupes.flatMap((g) => g.ids));
    const suivies = donnees.cartes.filter((c) => c.itemId && connus.has(c.itemId) && !c.suspendue && !c.deletedAt);
    const resume = resumerRevision(suivies, now);
    const nb = (mode: ModeRevision, ids: string[] = []) =>
      choisirCartes(suivies, mode, new Set(ids), now, Number.MAX_SAFE_INTEGER).length;

    if (resume.suivies === 0) {
      return (
        <>
        <section className="carte-ui du-jour">
          <p>Tu n'as pas encore de cartes {gram ? 'de grammaire' : 'de vocabulaire'} dans cette langue.</p>
          <p className="muted">
            {gram
              ? 'Termine l\'activité « Grammaire » d\'une leçon : ses règles et ses phrases types arriveront ici.'
              : 'Termine l\'activité « Vocabulaire » d\'une leçon pour commencer.'}
          </p>
        </section>
        {plan()}
        </>
      );
    }

    const derniere = gram ? null : derniereLecon(donnees.progs.values());
    const packDerniere = derniere ? packsLangue.find((p) => p.packId === derniere.uniteId) : undefined;
    const idsDerniere = packDerniere?.vocabulaire.map((v) => v.id) ?? [];
    const faibles = nb('faibles');
    const parGroupe = groupes
      .map((g) => ({
        ...g,
        cartes: nb('lecon', g.ids),
        dues: suivies.filter((c) => g.ids.includes(c.itemId!) && c.fsrs.due <= now).length,
      }))
      .filter((g) => g.cartes > 0);

    return (
      <>
        <section className="carte-ui du-jour">
          <div className="score">{resume.dues}</div>
          {resume.dues > 0 ? (
            <>
              <p>carte(s) à revoir aujourd'hui</p>
              <button type="button" className="primaire large" onClick={() => lancer({ mode: 'tout' })}>
                Commencer ({Math.min(resume.dues, TAILLE_SESSION)} cartes)
              </button>
            </>
          ) : (
            <p>
              Tu es à jour.
              {resume.prochaine && ` Prochaine révision ${quand(resume.prochaine, now)}.`}
            </p>
          )}
        </section>

        {plan()}

        <h3>Réviser autre chose</h3>
        <button type="button" className="carte-ui activite" disabled={faibles === 0} style={faibles === 0 ? { opacity: 0.55 } : undefined} onClick={() => lancer({ mode: 'faibles' })}>
          <span className="ic ic-rose">💪</span>
          <span className="corps">
            <span className="titre">{gram ? 'Mes points difficiles' : 'Mes mots difficiles'}</span>
            <span className="muted">{faibles > 0 ? `${faibles} carte(s) oubliée(s) ou difficile(s)` : 'Aucun pour l\'instant.'}</span>
          </span>
        </button>
        {packDerniere && nb('derniere', idsDerniere) > 0 && (
          <button type="button" className="carte-ui activite" onClick={() => lancer({ mode: 'derniere', ids: idsDerniere })}>
            <span className="ic ic-violet">🕐</span>
            <span className="corps">
              <span className="titre">Dernière leçon</span>
              <span className="muted">{packDerniere.titre}</span>
            </span>
          </button>
        )}

        {parGroupe.length > 0 && <h3>{gram ? 'Par leçon' : 'Par leçon ou thème'}</h3>}
        {parGroupe.map((g) => (
          <button key={g.id} type="button" className="carte-ui activite" onClick={() => lancer({ mode: 'lecon', ids: g.ids })}>
            <span className="corps">
              <span className="titre">{g.titre}</span>
              <span className="muted">{g.cartes} cartes{g.dues ? ` · ${g.dues} à revoir` : ''}</span>
            </span>
          </button>
        ))}
      </>
    );
  };

  /** Nouvel accueil : choisir une durée, la session se compose toute seule. */
  const accueil = () => {
    if (!donnees || donnees.langue !== langue) return <p className="muted">Chargement…</p>;
    const now = Date.now();
    const ids = new Set(packsLangue.flatMap((p) => p.vocabulaire.map((v) => v.id)));
    const suivies = donnees.cartes.filter((c) => !c.suspendue && !c.deletedAt && c.itemId && (ids.has(c.itemId) || estCarteGrammaire(c)));
    const dues = suivies.filter((c) => c.fsrs.due <= now).length;
    return (
      <>
        <section className="carte-ui du-jour">
          <h3>Réviser</h3>
          {suivies.length === 0 ? (
            <p className="muted">Termine l'activité « Vocabulaire » d'une leçon pour que la révision puisse commencer.</p>
          ) : (
            <>
              <p>Combien de temps as-tu ?</p>
              <div className="durees">
                {DUREES_MINUTES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className="primaire duree"
                    onClick={() => {
                      setRun((r) => r + 1);
                      setMinutes(m);
                    }}
                  >
                    {m} min
                  </button>
                ))}
              </div>
              <p className="muted">
                {dues > 0 ? `${dues} carte(s) à revoir aujourd'hui. ` : 'Tu es à jour. '}
                La session mélange cartes, écoute, phrases à assembler et phrases à comprendre.
              </p>
            </>
          )}
        </section>
        <button type="button" className="carte-ui activite" onClick={() => setAvance(true)}>
          <span className="ic ic-violet" aria-hidden="true">🗂️</span>
          <span className="corps">
            <span className="titre">Autres façons de réviser</span>
            <span className="muted">Mots difficiles, dernière leçon, par thème, grammaire, plan</span>
          </span>
        </button>
      </>
    );
  };

  if (LANGUES_SESSION.includes(langue) && !avance) {
    return (
      <>
        <h2>Révisions</h2>
        <ChoixLangue langue={langue} onChange={onLangue} />
        {accueil()}
        <Rappel />
      </>
    );
  }

  return (
    <>
      <h2>Révisions</h2>
      {LANGUES_SESSION.includes(langue) && (
        <button type="button" className="lien" onClick={() => setAvance(false)}>← Retour à « Réviser »</button>
      )}
      <div className="segments" role="tablist">
        <button type="button" role="tab" aria-selected={famille === 'vocab'} className={famille === 'vocab' ? 'actif' : ''} onClick={() => setFamille('vocab')}>Vocabulaire</button>
        <button type="button" role="tab" aria-selected={famille === 'grammaire'} className={famille === 'grammaire' ? 'actif' : ''} onClick={() => setFamille('grammaire')}>Grammaire</button>
      </div>
      <ChoixLangue langue={langue} onChange={onLangue} />
      {choix()}
      <Rappel />
    </>
  );
}

