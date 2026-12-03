import { OllamaProvider } from '@sabiobra/llm';

/** One provider for the extension pages; it only ever calls the fixed loopback endpoint. */
export const ollama = new OllamaProvider((url, init) => fetch(url, init));
