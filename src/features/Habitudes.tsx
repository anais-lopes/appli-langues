import { useEffect, useMemo, useState } from 'react';
import { db } from '../db/db';
import type { Langue, ReviewLog, Segment } from '../db/schema';
import { activitesFaites, cleJour, grille, parJour, serie } from '../habitudes';

const SEMAINES = 12;
const s = (n: number): string => (n > 1 ? 's' : '');

/** Suivi d'habitude : une case par jour, coloriée dès qu'il y a une leçon ou une révision. */
export function Habitudes({ langue }: { langue: Langue }) {
  const [donnees, setDonnees] = useState<{ segments: Segment[]; logs: ReviewLog[] } | null>(null);
  const [toutes, setToutes] = useState(false);
  const [choisi, setChoisi] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    void Promise.all([db.segments.toArray(), db.reviewLogs.toArray()]).then(
      ([segments, logs]) => actif && setDonnees({ segments, logs }),
    );
    return () => {
      actif = false;
    };
  }, []);

  const activites = useMemo(
    () => (donnees ? activitesFaites(donnees.segments, donnees.logs) : []),
    [donnees],
  );
  const filtrees = toutes ? activites : activites.filter((a) => a.langue === langue);
  const jours = parJour(filtrees);
  const maintenant = Date.now();
  const aujourdhui = cleJour(maintenant);
  const revisions = filtrees.filter((a) => a.type === 'revision').length;
  const jourChoisi = choisi ?? aujourdhui;
  const detail = jours.get(jourChoisi) ?? { revisions: 0, lecons: 0 };
  const nomJour = (cle: string) =>
    new Date(`${cle}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <>
      <h3>Mon suivi</h3>
      <div className="segments">
        <button type="button" aria-pressed={!toutes} className={toutes ? '' : 'actif'} onClick={() => setToutes(false)}>Cette langue</button>
        <button type="button" aria-pressed={toutes} className={toutes ? 'actif' : ''} onClick={() => setToutes(true)}>Toutes les langues</button>
      </div>
      <div className="tuiles">
        <div className="carte-ui tuile"><strong>{revisions}</strong><span>révision{s(revisions)}</span></div>
        <div className="carte-ui tuile"><strong>{filtrees.length - revisions}</strong><span>activité{s(filtrees.length - revisions)} de leçon</span></div>
        <div className="carte-ui tuile"><strong>{serie(jours, maintenant)}</strong><span>jour{s(serie(jours, maintenant))} d'affilée</span></div>
      </div>
      <div className="carte-ui habitudes">
        <div className="habitudes-grille">
          <div className="habitudes-semaine noms" aria-hidden="true">
            {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((n, i) => <span key={i}>{n}</span>)}
          </div>
          {grille(SEMAINES, maintenant).map((semaine) => (
            <div key={cleJour(semaine[0])} className="habitudes-semaine">
              {semaine.map((d) => {
                const cle = cleJour(d);
                if (cle > aujourdhui) return <span key={cle} />;
                const j = jours.get(cle);
                const n = j ? j.revisions + j.lecons : 0;
                return (
                  <button
                    key={cle}
                    type="button"
                    className={`case niveau-${Math.min(3, n)} ${cle === jourChoisi ? 'choisie' : ''}`}
                    aria-label={`${nomJour(cle)} : ${n} activité${s(n)}`}
                    onClick={() => setChoisi(cle)}
                  >
                    {n || ''}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <p className="muted" role="status">
          {nomJour(jourChoisi)} : {detail.revisions} révision{s(detail.revisions)}, {detail.lecons} activité{s(detail.lecons)} de leçon
        </p>
      </div>
    </>
  );
}
