import type { ModelChoice } from '@sabiobra/contracts';
import { estimateCostUsd, PRICES_AS_OF, usageTotals, type Stage, type StageUsage } from '@/utils/usage';

const STAGE_NAMES: Record<Stage, string> = {
  extract: 'Reading the job',
  eligibility: 'Eligibility',
  criteria: 'Criteria',
  match: 'Background match',
  tailor: 'Tailoring the CV',
  text: 'Writing the text',
};

const tokens = (value: number | null) => (value === null ? '?' : value.toLocaleString('en-US'));

function cost(value: number | null): string {
  if (value === null) return '?';
  if (value === 0) return '$0';
  return `$${value.toFixed(value < 0.01 ? 4 : 2)}`;
}

const modelText = (model: ModelChoice) => `${model.model}${model.effort ? ` · ${model.effort}` : ''}`;

/** Tokens and approximate cost of each stage of a run, collapsed under its total. */
export function UsageView({ usage, earlierRun }: { usage: StageUsage[]; earlierRun: boolean }) {
  if (usage.length === 0) return null;
  const totals = usageTotals(usage);
  return (
    <details>
      <summary>
        Tokens and cost · {tokens(totals.inputTokens)} in, {tokens(totals.outputTokens)} out · ~{cost(totals.costUsd)}
      </summary>
      <table>
        <thead>
          <tr>
            <th>Stage</th>
            <th>Model</th>
            <th>Requests</th>
            <th>In (cached)</th>
            <th>Out</th>
            <th>~Cost</th>
          </tr>
        </thead>
        <tbody>
          {usage.map((stage) => (
            <tr key={stage.stage}>
              <td>{STAGE_NAMES[stage.stage]}</td>
              <td>{modelText(stage.model)}</td>
              <td>{stage.reused ? 'reused' : stage.requests}</td>
              <td>
                {tokens(stage.inputTokens)} ({tokens(stage.cacheReadTokens)})
              </td>
              <td>{tokens(stage.outputTokens)}</td>
              <td>{cost(estimateCostUsd(stage))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <small>
        Approximate, at Claude list prices of {PRICES_AS_OF}; models without a known price show tokens only. Output includes the
        model's reasoning. Reused stages cost nothing.
        {earlierRun && ' These are the tokens of the earlier run that gave this result.'}
      </small>
    </details>
  );
}
