import { z } from './zod';

/** `off` keeps a criterion in the profile without checking it. */
export const criterionImportanceSchema = z.enum(['dealbreaker', 'important', 'nice_to_have', 'off']);

/**
 * Eligibility conditions a rule can rule out without asking a model (PROJECT.md §10.1). Conditions
 * that need judgement, such as where the job hires or whose work authorization counts, have none.
 */
export const ruleConditionSchema = z.enum(['citizenship', 'residency', 'security_clearance', 'export_control', 'relocation']);

/** The job must state none of these conditions. */
export const criterionRuleSchema = z.strictObject({ noConditions: z.array(ruleConditionSchema).min(1) });

/** What a criterion is about, to group it in the panel; code picks it from the words unless the user chose one. */
export const criterionTopicSchema = z.enum(['format', 'contract', 'money', 'schedule', 'role', 'other']);

export const criterionSchema = z.strictObject({
  /** A short name for the user, shown in results; the model never sees it. */
  title: z.string().trim().min(1).max(60).optional(),
  text: z.string().trim().min(1).max(300),
  importance: criterionImportanceSchema,
  rule: criterionRuleSchema.optional(),
  /** Set only when the user chose it, or a ready criterion has it. */
  topic: criterionTopicSchema.optional(),
});

/**
 * About me and criteria (PROJECT.md §9.1): what analysis sends to the model. Version 1 also held a
 * default run instruction, which skill instructions replace (ADR 0004).
 */
export const userContextSchema = z.strictObject({
  version: z.literal(2),
  /** One fact per line. */
  aboutMe: z.string().max(4_000),
  criteria: z.array(criterionSchema).max(20),
});

export type CriterionImportance = z.infer<typeof criterionImportanceSchema>;
export type RuleCondition = z.infer<typeof ruleConditionSchema>;
export type CriterionRule = z.infer<typeof criterionRuleSchema>;
export type CriterionTopic = z.infer<typeof criterionTopicSchema>;
export type UserContext = z.infer<typeof userContextSchema>;

export const EMPTY_USER_CONTEXT: UserContext = { version: 2, aboutMe: '', criteria: [] };
