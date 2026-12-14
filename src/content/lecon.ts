import { z } from 'zod';
import { langueSchema, vocabItemSchema } from './schema';

// Format d'une LEÇON (un JSON par leçon, ex. content/ar/lecon-01-se-presenter.json).
// Une leçon = une situation réelle : dialogue, expressions clés, exercices, lecture,
// grammaire, mise en situation. Les expressions deviennent automatiquement des flashcards.

/** Un choix ou un côté d'association : texte simple, ou mot avec écriture arabe. */
const optionSchema = z.union([
  z.string().min(1),
  z.object({ cible: z.string().min(1), ecriture: z.string().optional() }),
]);

/** Phrase à écouter (synthèse vocale, ou fichier audio si `audio` est renseigné). */
const ecouteSchema = z.object({
  cible: z.string().min(1),
  ecriture: z.string().optional(),
  audio: z.string().optional(),
});

const qcmSchema = z.object({
  id: z.string().min(1),
  type: z.literal('qcm'),
  question: z.string().min(1),
  ecoute: ecouteSchema.optional(),
  options: z.array(optionSchema).min(2),
  /** Index (à partir de 0) de la bonne option. L'ordre est mélangé à l'affichage. */
  reponse: z.number().int().min(0),
  explication: z.string().optional(),
});

const ordreSchema = z.object({
  id: z.string().min(1),
  type: z.literal('ordre'),
  consigne: z.string().default('Remets les mots dans l\'ordre.'),
  fr: z.string().min(1),
  /** Les mots (séparés par des espaces dans `cible`) sont mélangés à l'affichage. */
  phrase: z.object({ cible: z.string().min(1), ecriture: z.string().optional() }),
  explication: z.string().optional(),
});

const associationSchema = z.object({
  id: z.string().min(1),
  type: z.literal('association'),
  consigne: z.string().default('Associe chaque expression à sa traduction.'),
  paires: z.array(z.object({ gauche: optionSchema, droite: optionSchema })).min(2).max(6),
});

export const exerciceSchema = z.discriminatedUnion('type', [qcmSchema, ordreSchema, associationSchema]);

/**
 * Compréhension écrite : un court texte (une ligne = une phrase, écriture arabe + translittération
 * + traduction) puis des questions. La traduction n'est montrée qu'après les réponses.
 */
const lectureSchema = z.object({
  titre: z.string().min(1),
  consigne: z.string().default('Lis le texte, puis réponds aux questions.'),
  texte: z
    .array(z.object({ cible: z.string().min(1), ecriture: z.string().optional(), fr: z.string().min(1) }))
    .min(1),
  questions: z.array(exerciceSchema).min(1),
});

export const leconSchema = z
  .object({
    type: z.literal('lecon'),
    leconId: z.string().regex(/^(es|kab|ar)\.lecon\.\d{2}$/, 'leconId invalide (ex. ar.lecon.01)'),
    langue: langueSchema,
    numero: z.number().int().positive(),
    titre: z.string().min(1),
    resume: z.string().min(1),
    niveau: z.enum(['A0', 'A1', 'A2', 'B1', 'B2', 'C1']),
    version: z.number().int().positive(),
    emoji: z.string().default('💬'),
    situation: z.object({ contexte: z.string().min(1), objectif: z.string().min(1) }),
    personnages: z.array(z.object({ id: z.string().min(1), nom: z.string().min(1), emoji: z.string() })).min(1),
    dialogue: z
      .array(
        z.object({
          id: z.string().min(1),
          personnage: z.string().min(1),
          cible: z.string().min(1),
          ecriture: z.string().optional(),
          fr: z.string().min(1),
          audio: z.string().optional(),
        }),
      )
      .min(2),
    expressions: z.array(vocabItemSchema).min(1),
    comprehension: z.array(exerciceSchema).default([]),
    lecture: lectureSchema.optional(),
    /** ids d'expressions à répéter à voix haute. */
    repetition: z.array(z.string()).default([]),
    grammaire: z
      .array(
        z.object({
          titre: z.string().min(1),
          explication: z.string().min(1),
          exemples: z
            .array(z.object({ cible: z.string(), ecriture: z.string().optional(), fr: z.string() }))
            .default([]),
        }),
      )
      .default([]),
    miseEnSituation: z.object({ contexte: z.string().min(1), etapes: z.array(exerciceSchema).min(1) }).optional(),
  })
  .superRefine((l, ctx) => {
    const erreur = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });

    if (!l.leconId.startsWith(`${l.langue}.`)) erreur(['leconId'], `doit commencer par "${l.langue}."`);

    const persos = new Set(l.personnages.map((p) => p.id));
    const dialogueIds = new Set<string>();
    l.dialogue.forEach((r, i) => {
      if (!persos.has(r.personnage)) erreur(['dialogue', i, 'personnage'], `personnage inconnu : ${r.personnage}`);
      if (dialogueIds.has(r.id)) erreur(['dialogue', i, 'id'], `id en double : ${r.id}`);
      dialogueIds.add(r.id);
    });

    const exprIds = new Set<string>();
    l.expressions.forEach((e, i) => {
      if (!e.id.startsWith(`${l.langue}.`)) erreur(['expressions', i, 'id'], `l'id doit commencer par "${l.langue}."`);
      if (exprIds.has(e.id)) erreur(['expressions', i, 'id'], `id en double : ${e.id}`);
      exprIds.add(e.id);
    });
    l.repetition.forEach((id, i) => {
      if (!exprIds.has(id)) erreur(['repetition', i], `expression inconnue : ${id}`);
    });

    const vus = new Set<string>();
    const verifier = (ex: z.infer<typeof exerciceSchema>, chemin: (string | number)[]) => {
      if (vus.has(ex.id)) erreur([...chemin, 'id'], `id d'exercice en double : ${ex.id}`);
      vus.add(ex.id);
      if (ex.type === 'qcm' && ex.reponse >= ex.options.length) {
        erreur([...chemin, 'reponse'], 'la réponse dépasse le nombre d\'options');
      }
      if (ex.type === 'ordre' && ex.phrase.cible.trim().split(/\s+/).length < 2) {
        erreur([...chemin, 'phrase'], 'il faut au moins 2 mots');
      }
    };
    l.comprehension.forEach((ex, i) => verifier(ex, ['comprehension', i]));
    l.lecture?.questions.forEach((ex, i) => verifier(ex, ['lecture', 'questions', i]));
    l.miseEnSituation?.etapes.forEach((ex, i) => verifier(ex, ['miseEnSituation', 'etapes', i]));
  });

export type Lecon = z.infer<typeof leconSchema>;
export type Exercice = z.infer<typeof exerciceSchema>;
export type Option = z.infer<typeof optionSchema>;
