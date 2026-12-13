import { z } from "zod";

/** Contrat API partagé serveur/web. Toute modification doit être répercutée dans docs/ARCHITECTURE.md. */

export const QuestionType = z.enum(["single", "multi", "numeric"]);
export type QuestionType = z.infer<typeof QuestionType>;

export const QuestionLevel = z.enum(["essentiel", "approfondi"]);
export type QuestionLevel = z.infer<typeof QuestionLevel>;

/** Choix tel que vu par le joueur : JAMAIS d'indication de justesse. */
export const ChoiceDTO = z.object({ id: z.number().int(), label: z.string().min(1) });
export type ChoiceDTO = z.infer<typeof ChoiceDTO>;

export const QuestionDTO = z.object({
  id: z.number().int(),
  topic: z.string(),
  type: QuestionType,
  text: z.string(),
  instruction: z.string().nullable(),
  /** Tableau au format markdown (ex. matrice de gains), ou null. */
  tableMd: z.string().nullable(),
  choices: z.array(ChoiceDTO).min(2),
});
export type QuestionDTO = z.infer<typeof QuestionDTO>;

export const TopicCount = z.object({ name: z.string(), count: z.number().int(), essential: z.number().int() });
export const BankSummary = z.object({
  slug: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  questionCount: z.number().int(),
  topics: z.array(TopicCount),
});
export type BankSummary = z.infer<typeof BankSummary>;

export const QuestionsQuery = z.object({
  topic: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(20),
  level: QuestionLevel.optional(),
});
export type QuestionsQuery = z.infer<typeof QuestionsQuery>;

export const CheckRequest = z.object({ choiceIds: z.array(z.number().int()).min(1).max(12) });
export type CheckRequest = z.infer<typeof CheckRequest>;

export const CheckResult = z.object({
  correct: z.boolean(),
  correctChoiceIds: z.array(z.number().int()),
  explanation: z.string().nullable(),
});
export type CheckResult = z.infer<typeof CheckResult>;

export const ApiError = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
export type ApiError = z.infer<typeof ApiError>;

/** Format d'import / export d'une banque (CLI de seed + POST /api/admin/banks). */
export const ImportChoice = z.object({ label: z.string().min(1).max(600), correct: z.boolean() });
export const ImportQuestion = z
  .object({
    topic: z.string().min(1).max(80),
    type: QuestionType,
    level: QuestionLevel.optional(),
    text: z.string().min(1).max(2000),
    instruction: z.string().max(300).optional(),
    tableMd: z.string().max(2000).optional(),
    explanation: z.string().max(3000).optional(),
    choices: z.array(ImportChoice).min(2).max(8),
    /** Métadonnées d'origine des questions numériques (les leurres sont stockés comme choix). */
    numeric: z.object({ answer: z.number(), tolerance: z.number(), decimals: z.number().int().min(0).max(6) }).optional(),
  })
  .refine(q => q.choices.some(c => c.correct), { message: "au moins un choix correct" })
  .refine(q => q.type !== "single" && q.type !== "numeric" ? true : q.choices.filter(c => c.correct).length === 1, { message: "single/numeric : exactement un choix correct" });
export type ImportQuestion = z.infer<typeof ImportQuestion>;

export const ImportBank = z.object({
  slug: z.string().regex(/^[a-z0-9-]{2,60}$/),
  name: z.string().min(1).max(120),
  description: z.string().max(500).optional(),
  questions: z.array(ImportQuestion).min(1).max(2000),
});
export type ImportBank = z.infer<typeof ImportBank>;

export * from "./capChoices";
