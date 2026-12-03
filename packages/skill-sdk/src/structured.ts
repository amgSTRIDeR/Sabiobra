import { SchemaInvalidError, type GenerateRequest, type GenerateResult } from '@sabiobra/contracts';

export type Generate = (request: GenerateRequest, signal: AbortSignal) => Promise<GenerateResult>;

export interface StructuredCall<T> {
  request: GenerateRequest;
  /** Validates the answer; throws SchemaInvalidError when it fails a schema or evidence check. */
  parse(result: GenerateResult): T;
}

/**
 * Runs a structured request with at most one repair attempt (PROJECT.md §7.1). The repair repeats
 * the request with the rejection reason but without the invalid answer: adding the answer could
 * overflow the context, and Ollama would then silently drop the start of the prompt, rules included.
 */
export async function generateStructured<T>(
  generate: Generate,
  call: StructuredCall<T>,
  signal: AbortSignal,
): Promise<T> {
  try {
    return call.parse(await generate(call.request, signal));
  } catch (error) {
    if (!(error instanceof SchemaInvalidError) || !error.repairable || signal.aborted) throw error;
    const repair: GenerateRequest = {
      ...call.request,
      messages: [
        ...call.request.messages,
        {
          role: 'user',
          content: `A previous answer to this request was rejected: ${error.message}. Answer again with JSON only that matches the schema and cites only IDs that exist in the data.`,
        },
      ],
    };
    return call.parse(await generate(repair, signal));
  }
}
