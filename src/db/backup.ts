import { z } from 'zod';
import type { LanguesDB } from './db';
import { TOUTES_TABLES, type Backup, type Base, type NomTable } from './schema';

/**
 * Fusion de deux listes d'enregistrements.
 *  - union par id (les événements, qui ont des id distincts, sont donc simplement additionnés)
 *  - si un id existe des deux côtés, la version avec le updatedAt le plus récent gagne
 *    (égalité : on garde la version locale)
 * La suppression douce (deletedAt) se propage car elle met à jour updatedAt.
 */
export function mergeRecords<T extends Base>(local: T[], remote: T[]): T[] {
  const map = new Map<string, T>();
  for (const r of local) map.set(r.id, r);
  for (const r of remote) {
    const l = map.get(r.id);
    if (!l || r.updatedAt > l.updatedAt) map.set(r.id, r);
  }
  return [...map.values()];
}

const baseSchema = z
  .object({
    id: z.string().min(1),
    updatedAt: z.number(),
    deletedAt: z.number().nullable().optional(),
  })
  .passthrough();

const backupSchema = z.object({
  format: z.literal('appli-langues-backup'),
  version: z.literal(1),
  exportedAt: z.number(),
  tables: z.object(
    Object.fromEntries(TOUTES_TABLES.map((t) => [t, z.array(baseSchema)])) as Record<
      NomTable,
      z.ZodArray<typeof baseSchema>
    >,
  ),
});

/** Lit toute la base dans un objet sérialisable. */
export async function exportBackup(db: LanguesDB, now = Date.now()): Promise<Backup> {
  const tables = {} as Record<NomTable, Base[]>;
  for (const t of TOUTES_TABLES) {
    tables[t] = (await db.table(t).toArray()) as Base[];
  }
  return { format: 'appli-langues-backup', version: 1, exportedAt: now, tables };
}

/** Valide un fichier de sauvegarde (lève une erreur lisible s'il est invalide). */
export function parseBackup(json: unknown): Backup {
  const res = backupSchema.safeParse(json);
  if (!res.success) {
    throw new Error(
      'Fichier de sauvegarde invalide : ' +
        res.error.issues
          .slice(0, 3)
          .map((i) => `${i.path.join('.')} (${i.message})`)
          .join(', '),
    );
  }
  return res.data as unknown as Backup;
}

export interface MergeReport {
  ajoutes: number;
  misAJour: number;
}

/** Fusionne une sauvegarde dans la base locale (n'efface jamais rien). */
export async function importBackup(db: LanguesDB, backup: Backup): Promise<MergeReport> {
  const report: MergeReport = { ajoutes: 0, misAJour: 0 };
  await db.transaction('rw', TOUTES_TABLES.map((t) => db.table(t)), async () => {
    for (const t of TOUTES_TABLES) {
      const table = db.table(t);
      const local = (await table.toArray()) as Base[];
      const localMap = new Map(local.map((r) => [r.id, r]));
      const toWrite: Base[] = [];
      for (const r of backup.tables[t] ?? []) {
        const l = localMap.get(r.id);
        if (!l) {
          toWrite.push(r);
          report.ajoutes++;
        } else if (r.updatedAt > l.updatedAt) {
          toWrite.push(r);
          report.misAJour++;
        }
      }
      if (toWrite.length) await table.bulkPut(toWrite);
    }
  });
  return report;
}
