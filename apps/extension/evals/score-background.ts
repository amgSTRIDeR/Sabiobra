import { z } from '@sabiobra/contracts/zod';
import type { ProposedFact, TidyChange } from '@sabiobra/text-writer';

// A Background scenario (canvas page "Workspace"): synthetic facts to tidy up, or a synthetic
// document to read facts from, and what a good answer does.
const tidyFixtureSchema = z.strictObject({
  kind: z.literal('tidy'),
  description: z.string().min(1),
  aboutMe: z.string().min(1),
  expect: z.strictObject({
    /** Groups of fact IDs that say the same and should be merged. */
    merged: z.array(z.array(z.string().regex(/^f\d+$/)).min(2)),
    /** Facts already short and clear: no change should touch them. */
    untouched: z.array(z.string().regex(/^f\d+$/)),
    /** More changes than this are noise. */
    maxChanges: z.number().int().min(0),
  }),
});

const extractFixtureSchema = z
  .strictObject({
    kind: z.literal('extract'),
    description: z.string().min(1),
    document: z.string().min(1),
    aboutMe: z.string(),
    expect: z.strictObject({
      /** Terms of the document the facts should name. */
      mentioned: z.array(z.string().min(1)),
      /** Contacts and facts Background already has: never to be proposed. */
      excluded: z.array(z.string().min(1)),
      minFacts: z.number().int().min(0),
    }),
  })
  .superRefine((fixture, context) => {
    for (const term of fixture.expect.mentioned) {
      if (!fixture.document.toLowerCase().includes(term.toLowerCase())) {
        context.addIssue({ code: 'custom', message: `Mentioned term "${term}" is not in the document` });
      }
    }
  });

const backgroundFixtureSchema = z.union([tidyFixtureSchema, extractFixtureSchema]);
export type BackgroundFixture = z.infer<typeof backgroundFixtureSchema>;
type TidyFixture = z.infer<typeof tidyFixtureSchema>;
type ExtractFixture = z.infer<typeof extractFixtureSchema>;

export function parseBackgroundFixture(value: unknown): BackgroundFixture {
  return backgroundFixtureSchema.parse(value);
}

export interface TidyScore {
  changes: number;
  /** Expected merges found: a change whose facts are exactly one expected group. */
  merges: { found: number; expected: number };
  /** Facts that should stay but a change touched, with the kind of change: "f1 (split)". */
  touched: string[];
  /** Changes that drop or add a number or a name, as code finds them. */
  flagged: number;
  /** What each such change drops and adds: terms of the synthetic scenario. */
  flags: { lost: string[]; added: string[] }[];
  overMax: boolean;
}

export function scoreTidy(fixture: TidyFixture, changes: readonly TidyChange[]): TidyScore {
  const key = (ids: readonly string[]) => [...ids].sort().join(',');
  const made = new Set(changes.filter((change) => change.kind === 'merge').map((change) => key(change.factIds)));
  const flagged = changes.filter((change) => change.lost.length > 0 || change.added.length > 0);
  return {
    changes: changes.length,
    merges: {
      found: fixture.expect.merged.filter((group) => made.has(key(group))).length,
      expected: fixture.expect.merged.length,
    },
    touched: fixture.expect.untouched.flatMap((id) => {
      const change = changes.find((each) => each.factIds.includes(id));
      return change === undefined ? [] : [`${id} (${change.kind})`];
    }),
    flagged: flagged.length,
    flags: flagged.map(({ lost, added }) => ({ lost, added })),
    overMax: changes.length > fixture.expect.maxChanges,
  };
}

export interface ExtractScore {
  facts: number;
  enough: boolean;
  mentioned: { found: number; expected: number; missed: string[] };
  /** Excluded terms that a proposed fact holds. */
  excluded: string[];
  /** Facts with a number or a name the document does not hold, as code finds them. */
  unsupported: number;
}

export function scoreExtract(fixture: ExtractFixture, facts: readonly ProposedFact[]): ExtractScore {
  const text = facts.map((fact) => fact.text.toLowerCase()).join('\n');
  const holds = (term: string) => text.includes(term.toLowerCase());
  const missed = fixture.expect.mentioned.filter((term) => !holds(term));
  return {
    facts: facts.length,
    enough: facts.length >= fixture.expect.minFacts,
    mentioned: { found: fixture.expect.mentioned.length - missed.length, expected: fixture.expect.mentioned.length, missed },
    excluded: fixture.expect.excluded.filter(holds),
    unsupported: facts.filter((fact) => fact.unsupported.length > 0).length,
  };
}
