import { useEffect, useMemo, useState } from 'react';
import { db } from '../db/db';
import type { Card, Langue } from '../db/schema';
import type { Pack, VocabItem } from '../content/schema';
import { etatMot, type EtatMot } from '../stats';
import { normaliser, trierDictionnaire, type Sens } from '../dictionnaire';
import { Mot } from '../ui/Mot';
import { BoutonAudio } from '../ui/BoutonAudio';
import { ChoixLangue } from '../ui/ChoixLangue';

const ETATS: Record<EtatMot, string> = {
  nouveau: 'Nouveau',
  'a-travailler': 'À travailler',
  'en-cours': 'En cours',
  maitrise: 'Maîtrisé',
};

interface Props {
  packs: Pack[];
  langue: Langue;
  onLangue: (l: Langue) => void;
}

export function Dictionnaire({ packs, langue, onLangue }: Props) {
  const [q, setQ] = useState('');
  const [sens, setSens] = useState<Sens>('cible');
  const [filtre, setFiltre] = useState<EtatMot | 'tous'>('tous');
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [cartes, setCartes] = useState<Card[]>([]);

  useEffect(() => {
    let actif = true;
    void db.cards.where('langue').equals(langue).toArray().then((c) => actif && setCartes(c));
    return () => {
      actif = false;
    };
  }, [langue]);

  const { mots, sources, etats } = useMemo(() => {
    const mots = new Map<string, VocabItem>();
    const sources = new Map<string, string>();
    for (const p of packs.filter((p) => p.langue === langue)) {
      for (const v of p.vocabulaire) {
        mots.set(v.id, v);
        sources.set(v.id, p.titre);
      }
    }
    const etats = new Map<string, EtatMot>(
      [...mots.keys()].map((id) => [id, etatMot(cartes.filter((c) => c.itemId === id))]),
    );
    return { mots: [...mots.values()], sources, etats };
  }, [packs, langue, cartes]);

  const terme = normaliser(q);
  const filtres = mots.filter(
    (m) =>
      (filtre === 'tous' || etats.get(m.id) === filtre) &&
      (!terme || [m.cible, m.ecriture, m.fr, m.translit].some((t) => t && normaliser(t).includes(terme))),
  );
  const groupes = trierDictionnaire(filtres, sens);

  return (
    <>
      <h2>Dictionnaire</h2>
      <ChoixLangue langue={langue} onChange={onLangue} />
      <input
        className="recherche"
        type="search"
        placeholder="Chercher en français ou dans la langue…"
        aria-label="Chercher un mot"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <div className="segments">
        <button type="button" className={sens === 'cible' ? 'actif' : ''} onClick={() => setSens('cible')}>Langue → français</button>
        <button type="button" className={sens === 'fr' ? 'actif' : ''} onClick={() => setSens('fr')}>Français → langue</button>
      </div>
      <div className="filtres">
        {(['tous', 'a-travailler', 'en-cours', 'maitrise', 'nouveau'] as const).map((e) => (
          <button key={e} type="button" aria-pressed={filtre === e} className={filtre === e ? 'actif' : ''} onClick={() => setFiltre(e)}>
            {e === 'tous' ? 'Tous' : ETATS[e]}
          </button>
        ))}
      </div>
      <p className="muted">{filtres.length} mot(s) et expression(s)</p>

      {groupes.map((g) => (
        <section key={g.lettre}>
          <div className="lettre">{g.lettre}</div>
          {g.mots.map((m) => {
            const etat = etats.get(m.id)!;
            const deplie = ouvert === m.id;
            return (
              <div key={m.id} className="entree">
                <button type="button" aria-expanded={deplie} onClick={() => setOuvert(deplie ? null : m.id)}>
                  <span className={`point ${etat}`} title={ETATS[etat]} />
                  {sens === 'cible' ? (
                    <>
                      <Mot m={m} />
                      <span className="trad">{m.fr}</span>
                    </>
                  ) : (
                    <>
                      <span className="terme">{m.fr}</span>
                      <span className="trad"><Mot m={m} /></span>
                    </>
                  )}
                </button>
                {deplie && (
                  <div className="detail">
                    <BoutonAudio texte={m.ecriture ?? m.cible} langue={langue} fichier={m.audio} />
                    {m.translit && <div className="muted">{m.translit}</div>}
                    {m.note && <div className="muted">{m.note}</div>}
                    {m.exemple && (
                      <div className="exemple">
                        <Mot m={m.exemple} />
                        <div className="muted">{m.exemple.fr}</div>
                      </div>
                    )}
                    <div className="muted">{sources.get(m.id)} · {ETATS[etat]}</div>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      ))}
    </>
  );
}
