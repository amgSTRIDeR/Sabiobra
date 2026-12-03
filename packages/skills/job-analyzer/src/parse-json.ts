import { SchemaInvalidError, type GenerateResult } from '@sabiobra/contracts';
import type { z } from '@sabiobra/contracts/zod';

/** Parses a structured model answer; a cut-off answer is not repairable, as the limit would cut it again. */
export function parseJson<T>(result: GenerateResult, schema: z.ZodType<T>): T {
  if (result.finishReason === 'length') {
    throw new SchemaInvalidError('The model answer was cut off by the output limit', { repairable: false });
  }
  let json: unknown;
  try {
    json = JSON.parse(result.content);
  } catch (cause) {
    throw new SchemaInvalidError('The model answer is not JSON', { cause });
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new SchemaInvalidError('The model answer does not match the schema', { cause: parsed.error });
  }
  return parsed.data;
}
