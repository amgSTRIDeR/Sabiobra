import { z } from './zod';

/** Extra text for one analysis run (PROJECT.md §7.3). */
export const MAX_RUN_INSTRUCTION_LENGTH = 2_000;

export const criterionImportanceSchema = z.enum(['dealbreaker', 'important', 'nice_to_have']);

/**
 * What the user tells the app about themselves before the full profile editor exists (S2):
 * free-form facts, criteria for a suitable job (§9.1 `preferences`) and a default run instruction.
 */
export const userContextSchema = z.strictObject({
  version: z.literal(1),
  /** One fact per line. */
  aboutMe: z.string().max(4_000),
  criteria: z
    .array(z.strictObject({ text: z.string().trim().min(1).max(300), importance: criterionImportanceSchema }))
    .max(20),
  defaultRunInstruction: z.string().max(MAX_RUN_INSTRUCTION_LENGTH),
});

export type CriterionImportance = z.infer<typeof criterionImportanceSchema>;
export type UserContext = z.infer<typeof userContextSchema>;

export const EMPTY_USER_CONTEXT: UserContext = { version: 1, aboutMe: '', criteria: [], defaultRunInstruction: '' };
