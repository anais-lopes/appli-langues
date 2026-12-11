import { z } from 'zod';

// Format des fichiers de contenu pédagogique (dossier /content, un JSON par "pack").
// Les `id` sont STABLES : on peut corriger un texte sans perdre l'historique de révision,
// car les données personnelles pointent vers l'id et non vers le texte.
//
// Convention d'id : <langue>.<type>.<thème>.<numéro>   ex. es.vocab.cuisine.0012

export const langueSchema = z.enum(['es', 'kab', 'ar']);

export const vocabItemSchema = z.object({
  id: z.string().regex(/^(es|kab|ar)\.vocab\.[a-z0-9-]+\.\d{4}$/, 'id invalide'),
  /** Mot ou expression dans la langue apprise (espagnol / kabyle en latin / arabe en translittération). */
  cible: z.string().min(1),
  /** Arabe : écriture arabe indicative. Kabyle : écriture arabe indicative (facultatif). */
  ecriture: z.string().optional(),
  /** Arabe : translittération latine (affichage principal). */
  translit: z.string().optional(),
  fr: z.string().min(1),
  /** Exemple de phrase dans la langue apprise + sa traduction. */
  exemple: z.object({ cible: z.string(), fr: z.string() }).optional(),
  /** Chemin d'un enregistrement audio dans /public/audio (facultatif). */
  audio: z.string().optional(),
  note: z.string().optional(),
});

export const packSchema = z
  .object({
    packId: z.string().min(1),
    langue: langueSchema,
    titre: z.string().min(1),
    theme: z.string().min(1),
    niveau: z.enum(['A0', 'A1', 'A2', 'B1', 'B2', 'C1']),
    version: z.number().int().positive(),
    vocabulaire: z.array(vocabItemSchema).default([]),
  })
  .superRefine((pack, ctx) => {
    const vus = new Set<string>();
    pack.vocabulaire.forEach((v, i) => {
      if (!v.id.startsWith(`${pack.langue}.`)) {
        ctx.addIssue({
          code: 'custom',
          path: ['vocabulaire', i, 'id'],
          message: `l'id doit commencer par "${pack.langue}."`,
        });
      }
      if (vus.has(v.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['vocabulaire', i, 'id'],
          message: `id en double : ${v.id}`,
        });
      }
      vus.add(v.id);
    });
  });

export type VocabItem = z.infer<typeof vocabItemSchema>;
export type Pack = z.infer<typeof packSchema>;
