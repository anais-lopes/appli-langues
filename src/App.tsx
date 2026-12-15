import { useEffect, useMemo, useState } from 'react';
import { chargerContenu } from './content/loader';
import type { Lecon as LeconT } from './content/lecon';
import type { Pack } from './content/schema';
import type { Langue, Progress } from './db/schema';
import { db } from './db/db';
import { etatLecon, lireProgressions } from './progression';
import { useTracker } from './tracking/useTracker';
import { Reglages } from './features/Reglages';
import { RevisionHub, type DemandeRevision } from './features/RevisionHub';
import { Dictionnaire } from './features/Dictionnaire';
import { Progres } from './features/Progres';
import type { Action } from './stats';
import { useTheme } from './theme';
import { Lecon } from './features/lecons/Lecon';
import { LANGUES, infoLangue } from './langues';

type Onglet = 'cours' | 'revision' | 'dictionnaire' | 'progres';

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
const IconeDictionnaire = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 5c4-2 7-1 10 1 3-2 6-3 10-1v14c-4-2-7-1-10 1-3-2-6-3-10-1z" /><path d="M12 6v14" />
  </svg>
);
const IconeProgres = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
    <path d="M5 20v-7M12 20V4M19 20v-11" />
  </svg>
);
const IconeLune = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
  </svg>
);
const IconeSoleil = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" />
  </svg>
);
const IconeReglages = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.5" /><circle cx="8" cy="17" r="2.5" />
  </svg>
);

export function App() {
  const tracker = useTracker();
  const { sombre, definir } = useTheme();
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
  // langue affichée dans Révision, Dictionnaire et Progrès (suit la dernière langue ouverte)
  const [langueOutils, setLangueOutils] = useState<Langue>('ar');
  const [demande, setDemande] = useState<DemandeRevision | null>(null);

  const ouvrirLangue = (l: Langue) => {
    setLangue(l);
    setLangueOutils(l);
  };

  const aller = (o: Onglet) => {
    setReglages(false);
    setDemande(null);
    setOnglet(o);
  };

  const suivre = (a: Action) => {
    if (a.type === 'reviser') {
      setDemande({ mode: a.mode, ids: a.ids, famille: a.famille });
      setOnglet('revision');
      return;
    }
    const cible = lecons.find((l) => l.leconId === a.leconId);
    if (!cible) return;
    ouvrirLangue(cible.langue);
    setLecon(cible);
    setOnglet('cours');
  };

  useEffect(() => {
    if (langue) void lireProgressions(db, langue).then(setProgs);
  }, [langue, lecon]);

  const nbMots = (l: Langue) =>
    packsRevision.filter((p) => p.langue === l).reduce((n, p) => n + p.vocabulaire.length, 0);

  const retour = reglages || (onglet === 'cours' && (langue || lecon));

  const contenuCours = () => {
    if (!langue) {
      return (
        <>
          <h3>Mes langues</h3>
          <div className="cartes-langues">
            {LANGUES.map((l) => (
              <button
                key={l.code}
                className="carte-langue"
                style={{ ['--fond' as string]: l.fond, ['--couleur' as string]: l.couleur }}
                onClick={() => ouvrirLangue(l.code)}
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
            <button className="primaire" onClick={() => aller('revision')}>Réviser</button>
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
        <button
          className="icone-btn"
          aria-label={sombre ? 'Passer en mode clair' : 'Passer en mode sombre'}
          onClick={() => definir(sombre ? 'clair' : 'sombre')}
        >
          {sombre ? <IconeSoleil /> : <IconeLune />}
        </button>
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
        ) : onglet === 'revision' ? (
          <RevisionHub
            key={langueOutils}
            packs={packsRevision}
            lecons={lecons}
            langue={langueOutils}
            onLangue={(l) => { setDemande(null); setLangueOutils(l); }}
            demande={demande}
            onSegment={(l, c) => tracker.commencerSegment(l, c)}
          />
        ) : onglet === 'dictionnaire' ? (
          <Dictionnaire packs={packsRevision} langue={langueOutils} onLangue={setLangueOutils} />
        ) : (
          <Progres packs={packsRevision} lecons={lecons} langue={langueOutils} onLangue={setLangueOutils} onAction={suivre} />
        )}
      </main>

      <nav>
        {([
          ['cours', 'Cours', <IconeLivre />],
          ['revision', 'Révision', <IconeCartes />],
          ['dictionnaire', 'Dictionnaire', <IconeDictionnaire />],
          ['progres', 'Progrès', <IconeProgres />],
        ] as const).map(([code, nom, icone]) => (
          <button key={code} className={onglet === code ? 'actif' : ''} onClick={() => aller(code)}>
            {icone} {nom}
          </button>
        ))}
      </nav>
    </div>
  );
}
