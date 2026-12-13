import type { Langue } from './db/schema';

/**
 * Lecture audio.
 *  1. Si un fichier audio (voix native enregistrée) est fourni : on le joue.
 *  2. Sinon : synthèse vocale de l'appareil (arabe : voix ar-AE si installée, sinon une voix arabe).
 *     ATTENTION : ces voix lisent de l'arabe standard, pas du dialecte du Golfe. Elles servent de
 *     secours ; les enregistrements natifs sont à ajouter dans /public/audio (champ `audio`).
 */

const VOIX_PAR_LANGUE: Record<Langue, string | null> = { es: 'es-ES', ar: 'ar-AE', kab: null };

let generation = 0;
let audioCourant: HTMLAudioElement | null = null;

export interface OptionsAudio {
  texte: string;
  langue: Langue;
  fichier?: string;
  vitesse?: number;
}

export function arreter(): void {
  generation++;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  if (audioCourant) {
    audioCourant.pause();
    audioCourant = null;
  }
}

export function audioDisponible(langue: Langue, fichier?: string): boolean {
  if (fichier) return true;
  return VOIX_PAR_LANGUE[langue] !== null && typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function choisirVoix(code: string): SpeechSynthesisVoice | undefined {
  const norm = (l: string) => l.replace('_', '-').toLowerCase();
  const voix = window.speechSynthesis.getVoices();
  return (
    voix.find((v) => norm(v.lang) === code.toLowerCase()) ??
    voix.find((v) => norm(v.lang).startsWith(code.slice(0, 2).toLowerCase()))
  );
}

function jouer({ texte, langue, fichier, vitesse = 1 }: OptionsAudio): Promise<void> {
  if (fichier) {
    return new Promise((resolve, reject) => {
      const a = new Audio(`${import.meta.env.BASE_URL}${fichier}`);
      a.playbackRate = vitesse;
      audioCourant = a;
      a.onended = () => resolve();
      a.onerror = () => reject(new Error('Fichier audio introuvable.'));
      a.play().catch(() => reject(new Error('Lecture audio bloquée par l\'appareil.')));
    });
  }
  const code = VOIX_PAR_LANGUE[langue];
  if (!code || !('speechSynthesis' in window)) {
    return Promise.reject(new Error('Pas de voix disponible pour cette langue sur cet appareil.'));
  }
  const voix = choisirVoix(code);
  if (!voix && window.speechSynthesis.getVoices().length > 0) {
    return Promise.reject(new Error('Aucune voix installée pour cette langue sur cet appareil.'));
  }
  return new Promise((resolve, reject) => {
    const u = new SpeechSynthesisUtterance(texte);
    u.lang = voix?.lang ?? code;
    if (voix) u.voice = voix;
    u.rate = vitesse;
    u.onend = () => resolve();
    u.onerror = (e) =>
      e.error === 'canceled' || e.error === 'interrupted'
        ? resolve()
        : reject(new Error('La synthèse vocale a échoué.'));
    window.speechSynthesis.speak(u);
  });
}

/** Joue un élément audio (interrompt le précédent). */
export function parler(options: OptionsAudio): Promise<void> {
  arreter();
  return jouer(options);
}

/** Joue plusieurs éléments à la suite ; `onIndex` indique celui qui est en cours (null à la fin). */
export async function lireSequence(
  items: OptionsAudio[],
  onIndex?: (i: number | null) => void,
): Promise<void> {
  arreter();
  const mien = generation;
  try {
    for (let i = 0; i < items.length; i++) {
      if (generation !== mien) return;
      onIndex?.(i);
      await jouer(items[i]);
    }
  } finally {
    if (generation === mien) onIndex?.(null);
  }
}
