import { useState } from 'react';
import type { Langue } from '../db/schema';
import { audioDisponible, parler } from '../audio';

interface Props {
  texte: string;
  langue: Langue;
  fichier?: string;
  vitesse?: number;
  grand?: boolean;
  etiquette?: string;
}

export function BoutonAudio({ texte, langue, fichier, vitesse = 1, grand = false, etiquette = 'Écouter' }: Props) {
  const [lecture, setLecture] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  if (!audioDisponible(langue, fichier)) return null;

  const lire = async () => {
    setErreur(null);
    setLecture(true);
    try {
      await parler({ texte, langue, fichier, vitesse });
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Audio indisponible.');
    } finally {
      setLecture(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className={`audio-btn ${grand ? 'grand' : ''} ${lecture ? 'lecture' : ''}`}
        aria-label={`${etiquette} : ${texte}`}
        onClick={() => void lire()}
      >
        <svg width={grand ? 28 : 18} height={grand ? 28 : 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" />
          <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
        </svg>
      </button>
      {erreur && <span className="muted" role="alert">{erreur}</span>}
    </>
  );
}
