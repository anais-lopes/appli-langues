import type { Langue } from './db/schema';

export interface InfoLangue {
  code: Langue;
  nom: string;
  /** Nom écrit dans l'écriture de la langue, affiché en grand sur la carte. */
  titre: string;
  /** Nom court, sous la petite icône de l'accueil. */
  court: string;
  /** Un seul signe, pour la petite icône. */
  symbole: string;
  sousTitre: string;
  couleur: string;
  fond: string;
}

export const LANGUES: InfoLangue[] = [
  { code: 'ar', nom: 'Arabe du Golfe', titre: 'عربي', court: 'Arabe', symbole: 'ع', sousTitre: '(الخليج)', couleur: '#18C98B', fond: '#E3F8F0' },
  { code: 'kab', nom: 'Kabyle d\'Algérie', titre: 'ⵣ', court: 'Kabyle', symbole: 'ⵣ', sousTitre: 'Taqbaylit', couleur: '#FFAC40', fond: '#FFF1DC' },
  { code: 'es', nom: 'Espagnol', titre: 'Español', court: 'Espagnol', symbole: 'Ñ', sousTitre: 'conversations du quotidien', couleur: '#FF5E9B', fond: '#FFE6EF' },
];

export const infoLangue = (code: Langue): InfoLangue => LANGUES.find((l) => l.code === code)!;
