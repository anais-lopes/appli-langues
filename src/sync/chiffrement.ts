/**
 * Chiffrement des données avant envoi sur Google Drive (Web Crypto, rien à installer).
 *  - Clé dérivée du mot de passe : PBKDF2-SHA256, 600 000 itérations, sel aléatoire.
 *  - Chiffrement : AES-256-GCM (confidentialité + détection de toute modification).
 *  - Le mot de passe n'est JAMAIS stocké ni envoyé : sans lui, le fichier est illisible
 *    (par Google comme par n'importe qui) et il n'existe aucun moyen de le récupérer.
 */

const ITERATIONS = 600_000;
const FORMAT = 'appli-langues-chiffre';

export interface Enveloppe {
  format: typeof FORMAT;
  version: 1;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  sel: string;
  iv: string;
  donnees: string;
}

export class ErreurMotDePasse extends Error {
  constructor() {
    super('Mot de passe incorrect (ou fichier du Drive modifié).');
    this.name = 'ErreurMotDePasse';
  }
}

const encodeur = new TextEncoder();
const decodeur = new TextDecoder();

function versB64(octets: Uint8Array): string {
  let s = '';
  const pas = 0x8000;
  for (let i = 0; i < octets.length; i += pas) s += String.fromCharCode(...octets.subarray(i, i + pas));
  return btoa(s);
}

function depuisB64(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

async function deriverCle(mdp: string, sel: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    'raw',
    encodeur.encode(mdp.normalize('NFKC')) as BufferSource,
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: sel as BufferSource, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export function estEnveloppe(x: unknown): x is Enveloppe {
  const o = x as Partial<Enveloppe> | null;
  return (
    typeof o === 'object' && o !== null && o.format === FORMAT && o.version === 1 &&
    typeof o.iterations === 'number' && typeof o.sel === 'string' &&
    typeof o.iv === 'string' && typeof o.donnees === 'string'
  );
}

/** Chiffre un texte : renvoie le JSON de l'enveloppe à envoyer sur le Drive. */
export async function chiffrer(texte: string, mdp: string): Promise<string> {
  const sel = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cle = await deriverCle(mdp, sel, ITERATIONS);
  const cypher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    cle,
    encodeur.encode(texte) as BufferSource,
  );
  const enveloppe: Enveloppe = {
    format: FORMAT,
    version: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: ITERATIONS,
    sel: versB64(sel),
    iv: versB64(iv),
    donnees: versB64(new Uint8Array(cypher)),
  };
  return JSON.stringify(enveloppe);
}

/** Déchiffre une enveloppe ; lève ErreurMotDePasse si le mot de passe est faux. */
export async function dechiffrer(enveloppe: Enveloppe, mdp: string): Promise<string> {
  if (enveloppe.iterations < 100_000 || enveloppe.iterations > 5_000_000) {
    throw new Error('Fichier chiffré invalide.');
  }
  let sel: Uint8Array, iv: Uint8Array, donnees: Uint8Array;
  try {
    sel = depuisB64(enveloppe.sel);
    iv = depuisB64(enveloppe.iv);
    donnees = depuisB64(enveloppe.donnees);
  } catch {
    throw new Error('Fichier chiffré corrompu.');
  }
  const cle = await deriverCle(mdp, sel, enveloppe.iterations);
  try {
    const clair = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      cle,
      donnees as BufferSource,
    );
    return decodeur.decode(clair);
  } catch {
    throw new ErreurMotDePasse();
  }
}
