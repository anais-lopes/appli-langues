import type { Langue } from './db/schema';

export interface InfoLangue {
  code: Langue;
  nom: string;
  /** Nom écrit dans l'écriture de la langue, affiché en grand sur la carte. */
  titre: string;
  sousTitre: string;
  couleur: string;
  fond: string;
}

export const LANGUES: InfoLangue[] = [
  { code: 'ar', nom: 'Arabe du Golfe', titre: 'عربي', sousTitre: '(الخليج)', couleur: '#18C98B', fond: '#E3F8F0' },
  { code: 'kab', nom: 'Kabyle d\'Algérie', titre: 'ⵣ', sousTitre: 'Taqbaylit', couleur: '#FFAC40', fond: '#FFF1DC' },
  { code: 'es', nom: 'Espagnol', titre: 'Español', sousTitre: 'conversations du quotidien', couleur: '#FF5E9B', fond: '#FFE6EF' },
];

export const infoLangue = (code: Langue): InfoLangue => LANGUES.find((l) => l.code === code)!;
