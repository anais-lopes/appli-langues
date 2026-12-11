import { useEffect, useMemo, useState } from 'react';
import { chargerPacks } from './content/loader';
import type { Langue } from './db/schema';
import { useTracker } from './tracking/useTracker';
import { Revision } from './features/Revision';
import { Reglages } from './features/Reglages';

const LANGUES: { code: Langue; nom: string }[] = [
  { code: 'es', nom: 'Espagnol' },
  { code: 'kab', nom: 'Kabyle' },
  { code: 'ar', nom: 'Arabe du Golfe' },
];

function formatDuree(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${p(m)}:${p(sec)}` : `${p(m)}:${p(sec)}`;
}

type Vue = 'accueil' | 'revision' | 'reglages';

export function App() {
  const tracker = useTracker();
  const { packs, erreurs } = useMemo(() => chargerPacks(), []);
  const [vue, setVue] = useState<Vue>('accueil');
  const [langue, setLangue] = useState<Langue>('es');
  const [, force] = useState(0);

  useEffect(() => {
    // rien à faire au démarrage : la session démarre quand tu l'appuies
  }, []);

  const session = tracker.sessionCourante;
  const actif = tracker.statut === 'actif';
  const packsLangue = packs.filter((p) => p.langue === langue);

  const demarrer = async () => {
    await tracker.demarrer();
    await tracker.commencerSegment(langue, 'vocabulaire');
    force((n) => n + 1);
  };
  const terminer = async () => {
    await tracker.terminer();
    setVue('accueil');
    force((n) => n + 1);
  };

  return (
    <div className="app">
      <header>
        <h1>Appli langues</h1>
        {session && (
          <div className={`chrono ${actif ? '' : 'pause'}`}>
            {formatDuree(session.dureeActiveMs)} {actif ? '' : '· en pause'}
          </div>
        )}
      </header>

      <main>
        {erreurs.length > 0 && (
          <div className="alerte">
            Contenu invalide : {erreurs.map((e) => `${e.fichier} (${e.message})`).join(' | ')}
          </div>
        )}

        {vue === 'accueil' && (
          <>
            <div className="onglets">
              {LANGUES.map((l) => (
                <button
                  key={l.code}
                  className={l.code === langue ? 'actif' : ''}
                  onClick={() => setLangue(l.code)}
                >
                  {l.nom}
                </button>
              ))}
            </div>

            <section className="carte-ui">
              <h2>{LANGUES.find((l) => l.code === langue)!.nom}</h2>
              {packsLangue.length === 0 ? (
                <p className="muted">Pas encore de contenu pour cette langue.</p>
              ) : (
                <ul>
                  {packsLangue.map((p) => (
                    <li key={p.packId}>
                      {p.titre} <span className="muted">· {p.niveau} · {p.vocabulaire.length} mots</span>
                    </li>
                  ))}
                </ul>
              )}

              {!session ? (
                <button className="primaire" onClick={demarrer}>Démarrer une session</button>
              ) : (
                <div className="rangee">
                  <button className="primaire" onClick={() => setVue('revision')}>Réviser</button>
                  <button onClick={() => (actif ? tracker.pause() : tracker.reprendre())}>
                    {actif ? 'Pause' : 'Reprendre'}
                  </button>
                  <button onClick={terminer}>Terminer la session</button>
                </div>
              )}
            </section>
          </>
        )}

        {vue === 'revision' && (
          <Revision
            langue={langue}
            packs={packsLangue}
            onFini={() => setVue('accueil')}
            onSegment={(c) => tracker.commencerSegment(langue, c)}
          />
        )}

        {vue === 'reglages' && <Reglages />}
      </main>

      <nav>
        <button className={vue !== 'reglages' ? 'actif' : ''} onClick={() => setVue(session && vue === 'revision' ? 'revision' : 'accueil')}>
          Apprendre
        </button>
        <button className={vue === 'reglages' ? 'actif' : ''} onClick={() => setVue('reglages')}>
          Réglages
        </button>
      </nav>
    </div>
  );
}
