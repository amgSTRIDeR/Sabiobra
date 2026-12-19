import { useMemo } from 'react';
import { generateFor } from '@sabiobra/llm';
import { useSetupStatus } from '@/hooks/use-ready-models';
import { analysisFailure } from '@/utils/analysis-failure';
import { buildProviders, checkProviderAccess } from '@/utils/providers';

const hasPermission = (originPattern: string) => browser.permissions.contains({ origins: [originPattern] });

export interface BackgroundModel {
  /** The model's name, for the request. */
  model: string;
  generate: ReturnType<typeof generateFor>;
  /** Throws when the extension may not reach the model's provider. */
  checkAccess: () => Promise<void>;
}

/**
 * The model that tidies Background and reads facts from a document (`text-writer.background`), or
 * what is missing to run it; undefined while the settings are read.
 */
export function useBackgroundModel(): BackgroundModel | { missing: string } | undefined {
  const setup = useSetupStatus();
  return useMemo(() => {
    if (setup === undefined) return undefined;
    if (!setup.ready) return { missing: setup.message };
    const choice = setup.models['text-writer.background'];
    return {
      model: choice.model,
      generate: generateFor(choice, buildProviders(setup.providers)),
      checkAccess: () => checkProviderAccess([choice], setup.providers, hasPermission),
    };
  }, [setup]);
}

/** What went wrong in words for the user; null when the user cancelled. */
export function failureText(error: unknown): string | null {
  try {
    const failure = analysisFailure(error);
    return failure.kind === 'cancelled' ? null : failure.message;
  } catch {
    // An error the app does not know: said plainly, so the panel never waits forever.
    return `Something went wrong: ${error instanceof Error ? error.message : String(error)}`;
  }
}
