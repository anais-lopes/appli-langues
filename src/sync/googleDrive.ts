import type { LanguesDB } from '../db/db';
import { exportBackup, importBackup, parseBackup, type MergeReport } from '../db/backup';

/**
 * Synchronisation manuelle avec Google Drive, sans serveur.
 *  - Connexion : Google Identity Services (jeton d'accès valable ~1 h, aucun secret dans l'appli).
 *  - Stockage : un seul fichier JSON dans le dossier caché « appDataFolder » de ton Drive
 *    (scope drive.appdata : l'appli ne voit rien d'autre dans ton Drive).
 *  - Fusion : on télécharge le fichier, on le FUSIONNE dans la base locale (le plus récent gagne,
 *    jamais de suppression), puis on renvoie la base fusionnée. Les deux appareils convergent.
 */

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const NOM_FICHIER = 'appli-langues-sync.json';
const CLE_SYNCHRO = 'appli-langues:derniereSynchro';

/* ---------- types minimaux de Google Identity Services ---------- */
interface ReponseJeton {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}
interface ClientJeton {
  requestAccessToken(options?: { prompt?: string }): void;
}
interface GoogleGis {
  accounts: {
    oauth2: {
      initTokenClient(config: {
        client_id: string;
        scope: string;
        callback: (r: ReponseJeton) => void;
        error_callback?: (e: { type: string }) => void;
      }): ClientJeton;
    };
  };
}
const gis = (): GoogleGis | undefined => (window as unknown as { google?: GoogleGis }).google;

export const driveConfigure = (): boolean => Boolean(CLIENT_ID);

export function derniereSynchro(): number | null {
  try {
    const v = localStorage.getItem(CLE_SYNCHRO);
    return v ? Number(v) : null;
  } catch {
    return null;
  }
}

/* ---------- connexion ---------- */
let scriptPromesse: Promise<void> | null = null;
function chargerGis(): Promise<void> {
  if (gis()) return Promise.resolve();
  scriptPromesse ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      scriptPromesse = null;
      reject(new Error('Impossible de joindre Google : vérifie ta connexion internet.'));
    };
    document.head.appendChild(s);
  });
  return scriptPromesse;
}

let jetonCache: { valeur: string; expire: number } | null = null;

async function obtenirJeton(): Promise<string> {
  if (!CLIENT_ID) throw new Error('Google Drive n\'est pas configuré (VITE_GOOGLE_CLIENT_ID manquant).');
  if (jetonCache && jetonCache.expire > Date.now() + 60_000) return jetonCache.valeur;
  await chargerGis();
  return new Promise<string>((resolve, reject) => {
    const client = gis()!.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      callback: (r) => {
        if (r.access_token) {
          jetonCache = { valeur: r.access_token, expire: Date.now() + (r.expires_in ?? 3600) * 1000 };
          resolve(r.access_token);
        } else {
          reject(new Error(`Connexion Google refusée${r.error ? ` (${r.error})` : ''}.`));
        }
      },
      error_callback: () =>
        reject(new Error('Connexion Google annulée ou fenêtre bloquée. Réessaie.')),
    });
    client.requestAccessToken({ prompt: '' });
  });
}

/* ---------- appels Drive ---------- */
async function appel(url: string, jeton: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${jeton}`, ...(init.headers ?? {}) },
  });
  if (!res.ok) {
    if (res.status === 401) jetonCache = null;
    throw new Error(`Erreur Google Drive (${res.status}). ${res.status === 401 || res.status === 403 ? 'Reconnecte-toi et réessaie.' : ''}`.trim());
  }
  return res;
}

async function trouverFichier(jeton: string): Promise<{ id: string } | null> {
  const q = encodeURIComponent(`name='${NOM_FICHIER}' and trashed=false`);
  const res = await appel(
    `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc`,
    jeton,
  );
  const data = (await res.json()) as { files?: { id: string }[] };
  return data.files?.[0] ?? null;
}

async function telecharger(jeton: string, id: string): Promise<string> {
  const res = await appel(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`, jeton);
  return res.text();
}

async function envoyer(jeton: string, id: string | null, contenu: string): Promise<void> {
  if (id) {
    await appel(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, jeton, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: contenu,
    });
    return;
  }
  const f = `applilangues${Date.now()}`;
  const meta = JSON.stringify({ name: NOM_FICHIER, parents: ['appDataFolder'] });
  const corps =
    `--${f}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
    `--${f}\r\nContent-Type: application/json\r\n\r\n${contenu}\r\n--${f}--`;
  await appel('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', jeton, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${f}` },
    body: corps,
  });
}

/* ---------- synchronisation ---------- */
/** Télécharge, fusionne dans la base locale, puis renvoie la base fusionnée sur le Drive. */
export async function synchroniser(db: LanguesDB): Promise<MergeReport> {
  const jeton = await obtenirJeton();
  const fichier = await trouverFichier(jeton);
  let rapport: MergeReport = { ajoutes: 0, misAJour: 0 };
  if (fichier) {
    const texte = await telecharger(jeton, fichier.id);
    // fichier distant illisible : on s'arrête AVANT de l'écraser
    if (texte.trim()) rapport = await importBackup(db, parseBackup(JSON.parse(texte)));
  }
  await envoyer(jeton, fichier?.id ?? null, JSON.stringify(await exportBackup(db)));
  try {
    localStorage.setItem(CLE_SYNCHRO, String(Date.now()));
  } catch {
    /* stockage indisponible : sans conséquence */
  }
  return rapport;
}
