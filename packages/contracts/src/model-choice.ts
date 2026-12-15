import { z } from './zod';

/** The model provider (ADR 0004): Anthropic in the extension; OpenAI-compatible APIs for evals only. */
export const providerIdSchema = z.enum(['anthropic', 'openai-compatible']);

/** Reasoning depth for providers that support it. */
export const effortSchema = z.enum(['low', 'medium', 'high']);

/** The model a step runs on: the user's one model with the effort of that step (ADR 0004). */
export const modelChoiceSchema = z.strictObject({
  provider: providerIdSchema,
  model: z.string().trim().min(1).max(200),
  effort: effortSchema.optional(),
});

/** Identifies everything about the model that changes its answer; used in result cache keys. */
export function modelChoiceKey(choice: ModelChoice): string {
  return JSON.stringify([choice.provider, choice.model, choice.effort ?? null]);
}

const apiKeySchema = z.string().trim().min(1).max(500);

// Local runtimes are not supported (ADR 0004), so a base URL never points at this machine.
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

const baseUrlSchema = z
  .string()
  .trim()
  .refine((value) => URL.canParse(value), 'Enter a full URL, such as https://api.openai.com/v1')
  .transform((value) => new URL(value))
  .refine((url) => url.protocol === 'https:', 'The base URL must use https')
  .refine((url) => !LOOPBACK_HOSTS.has(url.hostname), 'Loopback addresses are not supported')
  .refine((url) => url.username === '' && url.password === '', 'The base URL must not contain credentials')
  .refine((url) => url.search === '' && url.hash === '', 'The base URL must not contain a query or fragment')
  .transform((url) => `${url.origin}${url.pathname.replace(/\/+$/, '')}`);

export const providerSettingsSchema = z.strictObject({
  anthropic: z.strictObject({ apiKey: apiKeySchema }).optional(),
  openaiCompatible: z.strictObject({ baseUrl: baseUrlSchema, apiKey: apiKeySchema }).optional(),
});

export type ProviderId = z.infer<typeof providerIdSchema>;
export type Effort = z.infer<typeof effortSchema>;
export type ModelChoice = z.infer<typeof modelChoiceSchema>;
export type ProviderSettings = z.output<typeof providerSettingsSchema>;
