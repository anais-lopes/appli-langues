import { useEffect } from 'react';
import { DUREES_MINUTES } from '../revision/plan';

interface Props {
  /** Nom de la langue, affiché dans le titre. */
  langue: string;
  onChoix: (minutes: number) => void;
  onAnnuler: () => void;
}

/** Fenêtre qui s'ouvre sur la page : « Combien de temps ? » avec une rangée de boutons (pas de menu déroulant). */
export function ChoixDuree({ langue, onChoix, onAnnuler }: Props) {
  useEffect(() => {
    const touche = (e: KeyboardEvent) => e.key === 'Escape' && onAnnuler();
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [onAnnuler]);

  return (
    <div className="fenetre-fond" onClick={onAnnuler}>
      <div className="fenetre" role="dialog" aria-modal="true" aria-label="Durée de la session" onClick={(e) => e.stopPropagation()}>
        <h3>Combien de temps ?</h3>
        <p className="muted">Révision · {langue}</p>
        <div className="durees">
          {DUREES_MINUTES.map((m) => (
            <button key={m} type="button" className="primaire duree" onClick={() => onChoix(m)}>
              {m} min
            </button>
          ))}
        </div>
        <button type="button" className="lien" onClick={onAnnuler}>Annuler</button>
      </div>
    </div>
  );
}
