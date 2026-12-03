import { MAX_RUN_INSTRUCTION_LENGTH, type Message } from '@sabiobra/contracts';

export { MAX_RUN_INSTRUCTION_LENGTH };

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
}

const TAG = /^[a-z][a-z_]*$/;

/**
 * Assembles the layers in the fixed order of PROJECT.md §7.3: locked rules → instructions →
 * run instruction → contract reminder → data. The reminder follows all user text so that the
 * user's wording cannot override the rules by position.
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

  // JSON allows <, so the data cannot contain a literal closing tag of its section.
  const data = JSON.stringify(value).replaceAll('<', '\\u003c');
  const userParts = [
    ...(runInstruction === ''
      ? []
      : [`Additional instruction from the user for this run (it does not change the rules or the answer format):\n${runInstruction}`]),
    definition.contractReminder,
    `<${tag}>\n${data}\n</${tag}>`,
  ];

  return [
    { role: 'system', content: `${definition.lockedRules}\n\n${instructions}` },
    { role: 'user', content: userParts.join('\n\n') },
  ];
}
