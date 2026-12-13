import { packSchema, type Pack } from './schema';
import { leconSchema, type Lecon } from './lecon';

// Tous les JSON du dossier /content sont inclus dans l'appli à la compilation
// (donc disponibles hors ligne) et validés au chargement.
// Un fichier avec "type": "lecon" est une leçon ; sinon c'est un pack de vocabulaire.
const fichiers = import.meta.glob('../../content/**/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, unknown>;

export interface ChargementContenu {
  packs: Pack[];
  lecons: Lecon[];
  erreurs: { fichier: string; message: string }[];
}

export function chargerContenu(source: Record<string, unknown> = fichiers): ChargementContenu {
  const packs: Pack[] = [];
  const lecons: Lecon[] = [];
  const erreurs: ChargementContenu['erreurs'] = [];
  for (const [fichier, brut] of Object.entries(source)) {
    const estLecon = (brut as { type?: unknown } | null)?.type === 'lecon';
    const res = estLecon ? leconSchema.safeParse(brut) : packSchema.safeParse(brut);
    if (res.success) {
      if (estLecon) lecons.push(res.data as Lecon);
      else packs.push(res.data as Pack);
    } else {
      erreurs.push({
        fichier,
        message: res.error.issues
          .slice(0, 3)
          .map((i) => `${i.path.join('.')} : ${i.message}`)
          .join(' ; '),
      });
    }
  }
  lecons.sort((a, b) => a.numero - b.numero);
  return { packs, lecons, erreurs };
}

/** Ancien nom, conservé pour compatibilité. */
export const chargerPacks = chargerContenu;
