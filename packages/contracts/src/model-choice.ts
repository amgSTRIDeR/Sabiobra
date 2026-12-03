import { z } from './zod';

/** Where an action's model runs (ADR 0002). Only `ollama` is local. */
export const providerIdSchema = z.enum(['ollama', 'anthropic', 'openai-compatible']);

/** Reasoning depth for providers that support it; Ollama ignores it and runs without thinking. */
export const effortSchema = z.enum(['low', 'medium', 'high']);

/** The model one action runs on (PROJECT.md §8.3). */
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

// Loopback runtimes need their own decision (docs/implementation-plan.md, "Other local runtimes").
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
