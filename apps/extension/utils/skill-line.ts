import type { Capability } from '@sabiobra/contracts';

const WRITES: Record<Exclude<Capability, 'analyze'>, string> = {
  cv: 'a tailored CV',
  'cover-letter': 'a cover letter',
  text: 'a text',
};

const joinAnd = (parts: string[]) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`);

/** The line under a skill's button: what it does, in run order, written by code from its capabilities. */
export function skillLine(capabilities: readonly Capability[]): string {
  const writes = joinAnd(capabilities.flatMap((capability) => (capability === 'analyze' ? [] : [WRITES[capability]])));
  if (capabilities.includes('analyze')) return writes === '' ? 'Fit check' : `Fit check, then ${writes}`;
  return `${writes.charAt(0).toUpperCase()}${writes.slice(1)}, no fit check`;
}
