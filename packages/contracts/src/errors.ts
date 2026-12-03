/** User-facing error codes (PROJECT.md §13). */
export const ERROR_CODES = [
  'RUNTIME_UNAVAILABLE',
  'MODEL_NOT_FOUND',
  'MODEL_TIMEOUT',
  'SCHEMA_INVALID',
  'CONTEXT_TOO_LARGE',
  'UNSUPPORTED_LANGUAGE',
  'PROFILE_REQUIRED',
  'PROFILE_INVALID',
  'PAGE_PERMISSION_REQUIRED',
  'FRAME_PERMISSION_REQUIRED',
  'PAGE_CHANGED',
  'UNSUPPORTED_FIELD',
  'APPROVAL_REQUIRED',
  'STORAGE_ERROR',
  'CANCELLED',
  'PROVIDER_AUTH_FAILED',
  'PROVIDER_RATE_LIMITED',
  'PROVIDER_PERMISSION_REQUIRED',
  'PROVIDER_REFUSED',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/**
 * Model output that failed schema or evidence checks. `repairable` is false when asking again
 * cannot help, for example when the output limit cut the answer off.
 */
export class SchemaInvalidError extends Error {
  override readonly name = 'SchemaInvalidError';
  readonly code = 'SCHEMA_INVALID' satisfies ErrorCode;
  readonly repairable: boolean;

  constructor(message: string, options?: ErrorOptions & { repairable?: boolean }) {
    super(message, options);
    this.repairable = options?.repairable ?? true;
  }
}
