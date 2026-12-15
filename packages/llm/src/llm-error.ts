import type { ErrorCode, ProviderId } from '@sabiobra/contracts';

export class LlmError extends Error {
  override readonly name = 'LlmError';
  /** Set when the provider answered with an error status. */
  readonly httpStatus: number | null;
  /** The provider that failed, so the UI names the right service. */
  readonly provider: ProviderId;

  constructor(
    readonly code: ErrorCode,
    message: string,
    options: ErrorOptions & { httpStatus?: number; provider: ProviderId },
  ) {
    super(message, options);
    this.httpStatus = options.httpStatus ?? null;
    this.provider = options.provider;
  }
}
