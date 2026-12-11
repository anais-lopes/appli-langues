import { packSchema, type Pack } from './schema';

// Tous les JSON du dossier /content sont inclus dans l'appli à la compilation
// (donc disponibles hors ligne) et validés au chargement.
const fichiers = import.meta.glob('../../content/**/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, unknown>;

export interface ChargementPacks {
  packs: Pack[];
  erreurs: { fichier: string; message: string }[];
}

export function chargerPacks(source: Record<string, unknown> = fichiers): ChargementPacks {
  const packs: Pack[] = [];
  const erreurs: ChargementPacks['erreurs'] = [];
  for (const [fichier, brut] of Object.entries(source)) {
    const res = packSchema.safeParse(brut);
    if (res.success) {
      packs.push(res.data);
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
  return { packs, erreurs };
}
