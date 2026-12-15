/**
 * Room for reasoning that providers add to a request's answer limit. Claude's thinking and OpenAI
 * reasoning count against the output limit, while `maxOutputTokens` is sized for the answer alone;
 * a long thought would otherwise cut the answer off.
 * Only generated tokens are billed, so the room costs nothing unless it is used.
 */
export const REASONING_ALLOWANCE_TOKENS = 8192;
