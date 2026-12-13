import { useEffect, useMemo, useState } from 'react';
import { chargerContenu } from './content/loader';
import type { Lecon as LeconT } from './content/lecon';
import type { Pack } from './content/schema';
import type { Langue, Progress } from './db/schema';
import { db } from './db/db';
import { etatLecon, lireProgressions } from './progression';
import { useTracker } from './tracking/useTracker';
import { Reglages } from './features/Reglages';
import { RevisionHub } from './features/RevisionHub';
import { Lecon } from './features/lecons/Lecon';
import { LANGUES, infoLangue } from './langues';

function formatDuree(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${p(m)}:${p(sec)}` : `${p(m)}:${p(sec)}`;
}

type Onglet = 'cours' | 'revision';

const Fleche = ({ sens = 'droite' }: { sens?: 'droite' | 'gauche' }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={sens === 'droite' ? 'M9 6l6 6-6 6' : 'M15 6l-6 6 6 6'} />
  </svg>
);
const IconeLivre = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" /><path d="M4 21V5" />
  </svg>
);
const IconeCartes = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3l9 5-9 5-9-5z" /><path d="M3 13l9 5 9-5" />
  </svg>
);
const IconeReglages = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1" />
  </svg>
);

export function App() {
  const tracker = useTracker();
  const { packs, lecons, erreurs } = useMemo(() => chargerContenu(), []);
  // Les expressions des leçons deviennent des "packs" pour que les flashcards les retrouvent.
  const packsRevision = useMemo<Pack[]>(
    () => [
      ...packs,
      ...lecons.map((l) => ({
        packId: l.leconId,
        langue: l.langue,
        titre: l.titre,
        theme: 'lecon',
        niveau: l.niveau,
        version: l.version,
        vocabulaire: l.expressions,
      })),
    ],
    [packs, lecons],
  );

  const [onglet, setOnglet] = useState<Onglet>('cours');
  const [langue, setLangue] = useState<Langue | null>(null);
  const [lecon, setLecon] = useState<LeconT | null>(null);
  const [progs, setProgs] = useState<Map<string, Progress>>(new Map());
  const [reglages, setReglages] = useState(false);

  useEffect(() => {
    if (langue) void lireProgressions(db, langue).then(setProgs);
  }, [langue, lecon]);

  const session = tracker.sessionCourante;
  const actif = tracker.statut === 'actif';
  const nbMots = (l: Langue) =>
    packsRevision.filter((p) => p.langue === l).reduce((n, p) => n + p.vocabulaire.length, 0);

  const demarrer = async () => {
    await tracker.demarrer();
    await tracker.commencerSegment(langue ?? 'es', 'vocabulaire');
  };

  const retour = reglages || (onglet === 'cours' && (langue || lecon));

  const contenuCours = () => {
    if (!langue) {
      return (
        <>
          <div className="accroche">
            <h2>Salut&nbsp;!</h2>
            <p>Apprends à parler à travers des situations réelles.</p>
          </div>
          <h3>Mes langues</h3>
          <div className="cartes-langues">
            {LANGUES.map((l) => (
              <button
                key={l.code}
                className="carte-langue"
                style={{ ['--fond' as string]: l.fond, ['--couleur' as string]: l.couleur }}
                onClick={() => setLangue(l.code)}
              >
                <span className="badge" aria-hidden="true">{l.titre.slice(0, 3)}</span>
                <span>
                  <span className="nom">{l.nom}</span>
                  <span className="detail">{nbMots(l.code)} mots</span>
                </span>
                <span className="fleche"><Fleche /></span>
              </button>
            ))}
          </div>
          <div className="carte-ui session">
            <strong>{session ? 'Session en cours' : 'Prêt à pratiquer ?'}</strong>
            {session ? (
              <div className="rangee">
                <button onClick={() => (actif ? tracker.pause() : tracker.reprendre())}>
                  {actif ? 'Pause' : 'Reprendre'}
                </button>
                <button onClick={() => void tracker.terminer()}>Terminer</button>
              </div>
            ) : (
              <button className="primaire large" onClick={demarrer}>Démarrer une session</button>
            )}
          </div>
        </>
      );
    }

    if (lecon) {
      return (
        <Lecon
          lecon={lecon}
          onSegment={(c) => tracker.commencerSegment(lecon.langue, c)}
          segmentId={() => tracker.segmentCourant?.id ?? null}
        />
      );
    }

    const info = infoLangue(langue);
    const liste = packs.filter((p) => p.langue === langue);
    const lesLecons = lecons.filter((l) => l.langue === langue);
    return (
      <>
        <div className="banniere" style={{ ['--couleur' as string]: info.couleur }}>
          <h2>{info.nom}</h2>
          <p>{nbMots(langue)} mots · {lesLecons.length} leçon(s)</p>
          <div className="barre"><span style={{ width: '0%' }} /></div>
        </div>
        <h3>Les leçons</h3>
        {lesLecons.length === 0 && <p className="muted">Pas encore de leçon pour cette langue.</p>}
        {lesLecons.map((l) => {
          const etat = etatLecon(progs.get(l.leconId), l);
          return (
            <button key={l.leconId} type="button" className="carte-ui lecon" onClick={() => setLecon(l)}>
              <span className="pastille">{l.emoji}</span>
              <span className="corps">
                <span className="titre">{l.numero}. {l.titre}</span>
                <span className="puces">
                  <span className="puce">{l.niveau}</span>
                  <span className={`puce ${etat === 'terminee' ? 'vert' : 'orange'}`}>
                    {etat === 'terminee' ? 'Terminée' : etat === 'en-cours' ? 'En cours' : 'À faire'}
                  </span>
                </span>
              </span>
              <Fleche />
            </button>
          );
        })}
        {liste.length > 0 && <h3>Vocabulaire par thème</h3>}
        {liste.map((p) => (
          <div key={p.packId} className="carte-ui lecon">
            <span className="corps">
              <span className="titre">{p.titre}</span>
              <span className="puces">
                <span className="puce">{p.niveau}</span>
                <span className="puce vert">{p.vocabulaire.length} mots</span>
              </span>
            </span>
            <button className="primaire" onClick={() => setOnglet('revision')}>Réviser</button>
          </div>
        ))}
      </>
    );
  };

  return (
    <div className="app">
      <header>
        {retour ? (
          <button
            className="retour"
            aria-label="Retour"
            onClick={() => (reglages ? setReglages(false) : lecon ? setLecon(null) : setLangue(null))}
          >
            <Fleche sens="gauche" />
          </button>
        ) : (
          <h1>Appli langues</h1>
        )}
        <span className="espace" />
        {session && (
          <span className={`chrono ${actif ? '' : 'pause'}`}>
            {formatDuree(session.dureeActiveMs)}{actif ? '' : ' · pause'}
          </span>
        )}
        <button className="icone-btn" aria-label="Réglages" onClick={() => setReglages(true)}>
          <IconeReglages />
        </button>
      </header>

      <main>
        {erreurs.length > 0 && (
          <div className="alerte">
            Contenu invalide : {erreurs.map((e) => `${e.fichier} (${e.message})`).join(' | ')}
          </div>
        )}
        {reglages ? (
          <Reglages />
        ) : onglet === 'cours' ? (
          contenuCours()
        ) : (
          <RevisionHub
            packs={packsRevision}
            initiale={langue}
            onSegment={(l, c) => tracker.commencerSegment(l, c)}
          />
        )}
      </main>

      <nav>
        <button className={onglet === 'cours' ? 'actif' : ''} onClick={() => { setReglages(false); setOnglet('cours'); }}>
          <IconeLivre /> Cours
        </button>
        <button className={onglet === 'revision' ? 'actif' : ''} onClick={() => { setReglages(false); setOnglet('revision'); }}>
          <IconeCartes /> Révision
        </button>
      </nav>
    </div>
  );
}
