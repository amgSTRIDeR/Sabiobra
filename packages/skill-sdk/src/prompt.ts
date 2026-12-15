import { joinContinued, MAX_RUN_INSTRUCTION_LENGTH, type Message } from '@sabiobra/contracts';

export { joinContinued, MAX_RUN_INSTRUCTION_LENGTH };

/** A registered prompt of a Skill (PROJECT.md §7, §7.3). */
export interface PromptDefinition {
  readonly id: string;
  readonly version: string;
  /** Role, output contract and safety rules; never editable. */
  readonly lockedRules: string;
  /** Task guidance; the user may replace it. */
  readonly defaultInstructions: string;
  /** Short restatement of the output and fact rules, placed after all user-supplied text. */
  readonly contractReminder: string;
  readonly maxInstructionsLength: number;
}

export interface PromptInput {
  /** The user's saved instructions; the default ones when absent. */
  instructions?: string;
  /** Extra text for one run, entered in the Side Panel. */
  runInstruction?: string;
  /** Untrusted content, serialised as JSON inside `<tag>` … `</tag>`. */
  data: { tag: string; value: unknown };
  /**
   * Keys of `data.value`, in their order, after which the data stops being the same across runs:
   * for example About me facts before the job. A cache breakpoint follows each of them.
   */
  cacheAfter?: string[];
}

const TAG = /^[a-z][a-z_]*$/;

/**
 * Assembles the layers in the fixed order of PROJECT.md §7.3: locked rules → instructions →
 * run instruction → contract reminder → data. The reminder follows all user text so that the
 * user's wording cannot override the rules by position.
 *
 * The user text is split at cache breakpoints (ADR 0002, C2): after the contract reminder and after
 * each `cacheAfter` key. Joined, the parts give exactly the text without breakpoints.
 */
export function assemblePrompt(definition: PromptDefinition, input: PromptInput): Message[] {
  const instructions = input.instructions ?? definition.defaultInstructions;
  if (instructions.length > definition.maxInstructionsLength) {
    throw new RangeError(`Instructions for ${definition.id} exceed ${definition.maxInstructionsLength} characters`);
  }
  const runInstruction = input.runInstruction?.trim() ?? '';
  if (runInstruction.length > MAX_RUN_INSTRUCTION_LENGTH) {
    throw new RangeError(`A run instruction exceeds ${MAX_RUN_INSTRUCTION_LENGTH} characters`);
  }
  const { tag, value } = input.data;
  if (!TAG.test(tag)) throw new RangeError(`Unsafe data tag: ${JSON.stringify(tag)}`);

  const head = [
    ...(runInstruction === ''
      ? []
      : [
          `Additional instruction from the user for this run (it does not change the rules or the answer format):\n${runInstruction}`,
        ]),
    definition.contractReminder,
  ].join('\n\n');

  // JSON allows <, so the data cannot contain a literal closing tag of its section.
  const escapeTags = (json: string) => json.replaceAll('<', '\\u003c');
  const dataParts = splitJson(value, input.cacheAfter ?? []).map(escapeTags);
  dataParts[0] = `<${tag}>\n${dataParts[0]}`;
  dataParts[dataParts.length - 1] = `${dataParts[dataParts.length - 1]}\n</${tag}>`;
  const userParts = [`${head}\n\n`, ...dataParts];

  return [
    { role: 'system', content: `${definition.lockedRules}\n\n${instructions}` },
    ...userParts.map(
      (content, index): Message =>
        index < userParts.length - 1 ? { role: 'user', content, cacheBreakpoint: true } : { role: 'user', content },
    ),
  ];
}

/** `JSON.stringify(value)` cut after the entries of `keys`; the parts joined give the whole text. */
function splitJson(value: unknown, keys: string[]): string[] {
  if (keys.length === 0) return [JSON.stringify(value)];
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new RangeError('Cache breakpoints need the data to be an object');
  }
  const entries = Object.entries(value).filter(([, entry]) => entry !== undefined);
  const positions = keys.map((key) => entries.findIndex(([name]) => name === key));
  if (positions.some((position, index) => position < 0 || (index > 0 && position <= (positions[index - 1] ?? -1)))) {
    throw new RangeError(`Cache breakpoint keys must be distinct data keys in order: ${JSON.stringify(keys)}`);
  }
  const cuts = new Set(positions.filter((position) => position < entries.length - 1));
  const parts: string[] = [];
  let current = '{';
  entries.forEach(([name, entry], index) => {
    current += `${JSON.stringify(name)}:${JSON.stringify(entry)}${index < entries.length - 1 ? ',' : '}'}`;
    if (cuts.has(index)) {
      parts.push(current);
      current = '';
    }
  });
  parts.push(current);
  return parts;
}
