import { useEffect, useMemo, useState } from 'react';
import { db } from '../db/db';
import type { Attempt, Card, Langue, Progress } from '../db/schema';
import type { Lecon } from '../content/lecon';
import type { Pack, VocabItem } from '../content/schema';
import { lireProgressions } from '../progression';
import { calculerStats, type Action, type NiveauCompetence, type StatutLecon } from '../stats';
import { Mot } from '../ui/Mot';
import { ChoixLangue } from '../ui/ChoixLangue';

const NIVEAUX: Record<NiveauCompetence, { nom: string; classe: string }> = {
  maitrisee: { nom: 'Maîtrisée', classe: 'vert' },
  'en-progres': { nom: 'En progrès', classe: 'orange' },
  'a-travailler': { nom: 'À travailler', classe: 'rouge' },
  'non-evaluee': { nom: 'Pas encore évaluée', classe: 'gris' },
};

const STATUTS: Record<StatutLecon, { nom: string; classe: string }> = {
  'a-revoir': { nom: 'À revoir', classe: 'rouge' },
  'a-consolider': { nom: 'À consolider', classe: 'orange' },
  'en-cours': { nom: 'En cours', classe: '' },
  maitrisee: { nom: 'Maîtrisée', classe: 'vert' },
  'pas-commencee': { nom: 'Pas commencée', classe: 'gris' },
};

interface Props {
  packs: Pack[];
  lecons: Lecon[];
  langue: Langue;
  onLangue: (l: Langue) => void;
  onAction: (a: Action) => void;
}

export function Progres({ packs, lecons, langue, onLangue, onAction }: Props) {
  const [donnees, setDonnees] = useState<{ langue: Langue; progs: Map<string, Progress>; attempts: Attempt[]; cards: Card[] } | null>(null);
  const [filtre, setFiltre] = useState<StatutLecon | 'toutes'>('toutes');

  useEffect(() => {
    let actif = true;
    void Promise.all([
      lireProgressions(db, langue),
      db.attempts.where('langue').equals(langue).toArray(),
      db.cards.where('langue').equals(langue).toArray(),
    ]).then(([progs, attempts, cards]) => actif && setDonnees({ langue, progs, attempts, cards }));
    return () => {
      actif = false;
    };
  }, [langue]);

  const stats = useMemo(() => {
    if (!donnees || donnees.langue !== langue) return null;
    const items = new Map<string, VocabItem>();
    packs.filter((p) => p.langue === langue).forEach((p) => p.vocabulaire.forEach((v) => items.set(v.id, v)));
    return calculerStats({ ...donnees, lecons: lecons.filter((l) => l.langue === langue), items });
  }, [donnees, packs, lecons, langue]);

  const entete = (
    <>
      <h2>Mes progrès</h2>
      <ChoixLangue langue={langue} onChange={(l) => { setFiltre('toutes'); onLangue(l); }} />
    </>
  );
  if (!stats) return <>{entete}<p className="muted">Chargement…</p></>;

  const { resume, suggestions, competences, motsDifficiles } = stats;
  const visibles = stats.lecons.filter((l) => filtre === 'toutes' || l.statut === filtre);

  return (
    <>
      {entete}
      <div className="tuiles">
        <div className="carte-ui tuile"><strong>{resume.maitrisees}/{resume.lecons}</strong><span>leçons maîtrisées</span></div>
        <div className="carte-ui tuile"><strong>{resume.motsMaitrises}</strong><span>mots maîtrisés sur {resume.motsSuivis} suivis</span></div>
        <div className="carte-ui tuile"><strong>{resume.cartesDues}</strong><span>cartes à revoir</span></div>
      </div>

      <h3>Mon plan d'apprentissage</h3>
      {suggestions.length === 0 && <p className="muted">Rien à suggérer pour l'instant.</p>}
      {suggestions.map((sug, i) => (
        <div key={sug.id} className="carte-ui suggestion">
          <span className="ic ic-violet" aria-hidden="true">{sug.icone}</span>
          <div className="corps">
            <strong>{i + 1}. {sug.titre}</strong>
            <div className="muted">{sug.detail}</div>
            <button type="button" className={i === 0 ? 'primaire' : ''} onClick={() => onAction(sug.action)}>{sug.bouton}</button>
          </div>
        </div>
      ))}

      <h3>Mes compétences</h3>
      {competences.map((c) => (
        <div key={c.competence} className="ligne-stat">
          <div className="tete">
            <strong>{c.libelle}</strong>
            <span className={`puce ${NIVEAUX[c.niveau].classe}`}>{NIVEAUX[c.niveau].nom}</span>
          </div>
          {c.competence !== 'grammaire' && c.niveau !== 'non-evaluee' && (
            <>
              <div className="jauge"><span style={{ width: `${c.score}%` }} /></div>
              <div className="muted">{c.score} % · {c.base}</div>
            </>
          )}
          {(c.competence === 'grammaire' || c.niveau === 'non-evaluee') && <div className="muted">{c.base}</div>}
        </div>
      ))}

      <h3>Mes leçons</h3>
      {stats.lecons.length === 0 ? (
        <p className="muted">Pas encore de leçon pour cette langue.</p>
      ) : (
        <div className="filtres">
          {(['toutes', ...Object.keys(STATUTS)] as (StatutLecon | 'toutes')[]).map((f) => (
            <button key={f} type="button" aria-pressed={filtre === f} className={filtre === f ? 'actif' : ''} onClick={() => setFiltre(f)}>
              {f === 'toutes' ? 'Toutes' : STATUTS[f].nom} ({f === 'toutes' ? stats.lecons.length : stats.lecons.filter((l) => l.statut === f).length})
            </button>
          ))}
        </div>
      )}
      {visibles.map((l) => (
        <button key={l.lecon.leconId} type="button" className="ligne-stat ligne-lecon" onClick={() => onAction({ type: 'lecon', leconId: l.lecon.leconId })}>
          <span className="tete">
            <strong>{l.lecon.numero}. {l.lecon.titre}</strong>
            <span className={`puce ${STATUTS[l.statut].classe}`}>{STATUTS[l.statut].nom}</span>
          </span>
          {l.statut !== 'pas-commencee' && (
            <span className="muted">
              {l.activitesFaites}/{l.activitesTotal} activités
              {l.reussite !== null && ` · exercices ${l.reussite} %`}
              {l.cartes !== null && ` · mots ${l.cartes} %`}
            </span>
          )}
        </button>
      ))}

      {motsDifficiles.length > 0 && (
        <>
          <h3>Mes mots difficiles</h3>
          {motsDifficiles.map((m) => (
            <div key={m.item.id} className="ratee">
              <Mot m={m.item} />
              <span className="fr-ligne">{m.item.fr}</span>
            </div>
          ))}
          <button type="button" className="large" style={{ marginTop: 12 }} onClick={() => onAction({ type: 'reviser', mode: 'faibles' })}>
            Les réviser
          </button>
        </>
      )}

      <p className="muted" style={{ marginTop: 20 }}>
        Un mot ou une leçon est « maîtrisé » après plusieurs révisions réussies et espacées : cela prend quelques semaines.
      </p>
    </>
  );
}
