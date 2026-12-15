import { useState } from 'react';
import { db } from '../../db/db';
import type { Lecon } from '../../content/lecon';
import { creerCartesManquantes } from '../../srs/fsrs';
import { lireSequence } from '../../audio';
import { Mot } from '../../ui/Mot';
import { BoutonAudio } from '../../ui/BoutonAudio';

/* ---------- 1. Dialogue ---------- */
export function Dialogue({ lecon, onTermine }: { lecon: Lecon; onTermine: () => void }) {
  const [translit, setTranslit] = useState(true);
  const [trad, setTrad] = useState(false);
  const [lecture, setLecture] = useState<number | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const persos = new Map(lecon.personnages.map((p, i) => [p.id, { ...p, cote: i % 2 === 0 ? 'gauche' : 'droite' }]));

  const toutEcouter = async () => {
    setErreur(null);
    try {
      await lireSequence(
        lecon.dialogue.map((r) => ({ texte: r.ecriture ?? r.cible, langue: lecon.langue, fichier: r.audio })),
        setLecture,
      );
    } catch (e) {
      setLecture(null);
      setErreur(e instanceof Error ? e.message : 'Audio indisponible.');
    }
  };

  return (
    <section>
      <h2>Écoute le dialogue</h2>
      <p className="muted">Écoute la conversation, puis lis-la en t'aidant (ou non) de la translittération et de la traduction.</p>
      <div className="carte-ui lecteur">
        <button type="button" className="primaire" onClick={() => void toutEcouter()}>▶ Tout écouter</button>
        {erreur && <span className="muted" role="alert">{erreur}</span>}
      </div>
      <div className="filtres">
        {lecon.dialogue.some((r) => r.ecriture) && (
          <button type="button" aria-pressed={translit} className={translit ? 'actif' : ''} onClick={() => setTranslit(!translit)}>Translittération</button>
        )}
        <button type="button" aria-pressed={trad} className={trad ? 'actif' : ''} onClick={() => setTrad(!trad)}>Traduction</button>
      </div>
      <div className="dialogue">
        {lecon.dialogue.map((r, i) => {
          const p = persos.get(r.personnage)!;
          return (
            <div key={r.id} className={`ligne ${p.cote}`}>
              <span className="avatar" aria-hidden="true">{p.emoji}</span>
              <div className={`bulle ${lecture === i ? 'active' : ''}`}>
                <div style={{ flex: 1 }}>
                  <div className="nom-perso">{p.nom}</div>
                  {r.ecriture ? (
                    <>
                      <div className="ar" dir="rtl" lang="ar">{r.ecriture}</div>
                      {translit && <div className="translit-ligne">{r.cible}</div>}
                    </>
                  ) : (
                    <div className="latin">{r.cible}</div>
                  )}
                  {trad && <div className="fr">{r.fr}</div>}
                </div>
                <BoutonAudio texte={r.ecriture ?? r.cible} langue={lecon.langue} fichier={r.audio} />
              </div>
            </div>
          );
        })}
      </div>
      <button type="button" className="primaire large" onClick={onTermine}>Suivant</button>
    </section>
  );
}

/* ---------- 2. Vocabulaire en contexte ---------- */
export function Expressions({ lecon, onTermine }: { lecon: Lecon; onTermine: () => void }) {
  const [enCours, setEnCours] = useState(false);

  const terminer = async () => {
    setEnCours(true);
    // chaque expression devient automatiquement 2 flashcards (cible → fr, fr → cible)
    await creerCartesManquantes(db, lecon.langue, lecon.expressions.map((e) => e.id));
    onTermine();
  };

  return (
    <section>
      <h2>Vocabulaire en contexte</h2>
      <p className="muted">Les expressions utiles du dialogue. Elles seront ajoutées à tes flashcards.</p>
      {lecon.expressions.map((e) => (
        <div key={e.id} className="carte-ui expr">
          <div className="expr-tete">
            <Mot m={e} />
            <BoutonAudio texte={e.ecriture ?? e.cible} langue={lecon.langue} fichier={e.audio} />
          </div>
          <div className="fr-ligne">{e.fr}</div>
          {e.note && <div className="muted">{e.note}</div>}
          {e.exemple && (
            <div className="exemple">
              <Mot m={e.exemple} />
              <div className="muted">{e.exemple.fr}</div>
            </div>
          )}
        </div>
      ))}
      <button type="button" className="primaire large" disabled={enCours} onClick={() => void terminer()}>
        {enCours ? 'Ajout…' : 'Ajouter à mes flashcards et terminer'}
      </button>
    </section>
  );
}

/* ---------- 4. Expression orale (répétition guidée) ---------- */
export function Repetition({ lecon, onTermine }: { lecon: Lecon; onTermine: () => void }) {
  const liste = lecon.repetition
    .map((id) => lecon.expressions.find((e) => e.id === id))
    .filter((e): e is NonNullable<typeof e> => Boolean(e));
  const [i, setI] = useState(0);
  const [fait, setFait] = useState(false);
  const e = liste[i];
  const dernier = i === liste.length - 1;

  return (
    <section className="carte-ui flash">
      <div className="progression">
        <div className="muted">{i + 1} / {liste.length}</div>
        <div className="barre fine"><span style={{ width: `${((i + 1) / liste.length) * 100}%` }} /></div>
      </div>
      <p className="muted">Écoute, puis répète à voix haute.</p>
      <div className="recto"><Mot m={e} grand /></div>
      <div className="verso">{e.fr}</div>
      <div className="rangee" style={{ justifyContent: 'center' }}>
        <BoutonAudio texte={e.ecriture ?? e.cible} langue={lecon.langue} fichier={e.audio} grand />
        <BoutonAudio texte={e.ecriture ?? e.cible} langue={lecon.langue} fichier={e.audio} vitesse={0.6} etiquette="Écouter lentement" />
        <span className="muted" style={{ alignSelf: 'center' }}>normal · lent</span>
      </div>
      {!fait ? (
        <button type="button" className="primaire large" onClick={() => setFait(true)}>Je l'ai répété</button>
      ) : (
        <button
          type="button"
          className="primaire large"
          onClick={() => (dernier ? onTermine() : (setI(i + 1), setFait(false)))}
        >
          {dernier ? 'Terminer' : 'Suivant'}
        </button>
      )}
    </section>
  );
}

/* ---------- 5. Grammaire contextualisée ---------- */
export function Grammaire({ lecon, onTermine }: { lecon: Lecon; onTermine: () => void }) {
  return (
    <section>
      <h2>Grammaire en contexte</h2>
      <p className="muted">Les structures que tu viens de rencontrer dans la conversation.</p>
      {lecon.grammaire.map((g) => (
        <div key={g.titre} className="carte-ui expr">
          <strong>{g.titre}</strong>
          <p>{g.explication}</p>
          {g.exemples.map((x, k) => (
            <div key={k} className="exemple">
              <div className="expr-tete">
                <Mot m={x} />
                <BoutonAudio texte={x.ecriture ?? x.cible} langue={lecon.langue} />
              </div>
              <div className="muted">{x.fr}</div>
            </div>
          ))}
        </div>
      ))}
      <button type="button" className="primaire large" onClick={onTermine}>J'ai compris</button>
    </section>
  );
}
