import { useEffect, useState } from 'react';
import {
  providerSettingsSchema,
  type Effort,
  type ModelChoice,
  type ModelInfo,
  type ProviderId,
  type ProviderSettings,
} from '@sabiobra/contracts';
import { z } from '@sabiobra/contracts/zod';
import { ANTHROPIC_ORIGIN } from '@sabiobra/llm';
import {
  ACTION_LABELS,
  ACTIONS,
  EMPTY_MODEL_SETTINGS,
  loadModelSettings,
  newChoice,
  resolveModels,
  saveModelSettings,
  type ActionId,
  type ActionModels,
  type ModelSettings,
} from '@/utils/model-setting';
import { CLAUDE_MODEL_SUGGESTIONS, modelAdvice } from '@/utils/model-advice';
import { loadProviderSettings, originPattern, saveProviderSettings } from '@/utils/provider-setting';

const PROVIDER_TEXT: Record<ProviderId, string> = {
  ollama: 'Local (Ollama)',
  anthropic: 'Cloud: Claude API',
  'openai-compatible': 'Cloud: OpenAI-compatible',
};


export interface ReadyModels {
  models: ActionModels;
  providers: ProviderSettings;
}

/**
 * Model per Job Analyzer step, local or cloud (PROJECT.md §8.3). `onReady` receives the models of
 * every step once each one is usable, otherwise null.
 */
export function ModelsPanel(props: { localModels: ModelInfo[] | null; onReady: (ready: ReadyModels | null) => void }) {
  const { localModels, onReady } = props;
  const [saved, setSaved] = useState<ModelSettings | null>(null);
  const [draft, setDraft] = useState<ModelSettings>(EMPTY_MODEL_SETTINGS);
  const [providers, setProviders] = useState<ProviderSettings>({});
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let disposed = false;
    void Promise.all([loadModelSettings(browser.storage.local), loadProviderSettings(browser.storage.local)]).then(
      ([models, loadedProviders]) => {
        if (disposed) return;
        setSaved(models);
        setDraft(models);
        setProviders(loadedProviders);
      },
    );
    return () => {
      disposed = true;
    };
  }, []);

  const resolved = saved === null ? null : resolveModels(saved);
  const problems = resolved === null ? ['Choose a model for every step.'] : modelProblems(resolved, localModels, providers);
  const ready = resolved !== null && problems.length === 0 ? resolved : null;
  useEffect(() => onReady(ready === null ? null : { models: ready, providers }), [JSON.stringify(ready), providers, onReady]);

  const saveModels = async () => {
    try {
      await saveModelSettings(browser.storage.local, draft);
      setSaved(draft);
      setMessage('Models saved.');
    } catch (error) {
      if (!(error instanceof z.ZodError)) throw error;
      setMessage('Every chosen model needs a name.');
    }
  };

  const saveProviders = async (next: ProviderSettings, grantUrl: string, previousUrl: string | null = null) => {
    // Requested first, while the click still counts as a user gesture.
    if (!(await browser.permissions.request({ origins: [originPattern(grantUrl)] }))) {
      setMessage(`Access to ${new URL(grantUrl).host} was not allowed, so the provider was not saved.`);
      return;
    }
    await saveProviderSettings(browser.storage.local, next);
    // A changed base URL leaves no access behind to the origin it replaced.
    if (previousUrl !== null && originPattern(previousUrl) !== originPattern(grantUrl)) {
      await browser.permissions.remove({ origins: [originPattern(previousUrl)] });
    }
    setProviders(next);
    setMessage('Provider saved.');
  };

  const removeProvider = async (key: keyof ProviderSettings, url: string) => {
    const { [key]: _removed, ...rest } = providers;
    await saveProviderSettings(browser.storage.local, rest);
    await browser.permissions.remove({ origins: [originPattern(url)] });
    setProviders(rest);
    setMessage('Provider removed and its access revoked.');
  };

  const cloudSteps = resolved === null ? [] : ACTIONS.filter((action) => resolved[action].provider !== 'ollama');
  const dirty = saved !== null && JSON.stringify(saved) !== JSON.stringify(draft);

  return (
    <section aria-label="Models">
      <h2>Models</h2>
      <ChoiceRow
        row="default"
        label="Default"
        value={draft.default}
        localModels={localModels}
        onChange={(choice) => setDraft({ ...draft, default: choice })}
      />
      {ACTIONS.map((action) => (
        <ChoiceRow
          key={action}
          row={action}
          label={ACTION_LABELS[action]}
          value={draft.actions[action] ?? null}
          inherits
          localModels={localModels}
          onChange={(choice) => setDraft({ ...draft, actions: withAction(draft.actions, action, choice) })}
        />
      ))}
      <button type="button" onClick={() => void saveModels()} disabled={!dirty}>
        Save models
      </button>

      {resolved !== null && cloudSteps.length > 0 && (
        <p role="note">
          Sent to the cloud:{' '}
          {cloudSteps
            .map((action) => `${ACTION_LABELS[action]} → ${providerHost(resolved[action].provider, providers) ?? 'not configured'}`)
            .join('; ')}
          . These steps send the page text, About me, criteria and the instruction to that provider.
        </p>
      )}
      {problems.map((problem) => (
        <p key={problem} role="alert">
          {problem}
        </p>
      ))}

      <details>
        <summary>Cloud providers</summary>
        <AnthropicForm
          configured={providers.anthropic !== undefined}
          onSave={(apiKey) => void saveProviders({ ...providers, anthropic: { apiKey } }, ANTHROPIC_ORIGIN)}
          onRemove={() => void removeProvider('anthropic', ANTHROPIC_ORIGIN)}
        />
        <OpenAICompatibleForm
          saved={providers.openaiCompatible?.baseUrl ?? null}
          onSave={(baseUrl, apiKey) => {
            const parsed = providerSettingsSchema.safeParse({ openaiCompatible: { baseUrl, apiKey } });
            if (!parsed.success || parsed.data.openaiCompatible === undefined) {
              setMessage(parsed.success ? 'Enter a base URL and an API key.' : (parsed.error.issues[0]?.message ?? 'Invalid input.'));
              return;
            }
            void saveProviders(
              { ...providers, openaiCompatible: parsed.data.openaiCompatible },
              parsed.data.openaiCompatible.baseUrl,
              providers.openaiCompatible?.baseUrl ?? null,
            );
          }}
          onRemove={(url) => void removeProvider('openaiCompatible', url)}
        />
      </details>
      {message !== null && <p role="status">{message}</p>}
    </section>
  );
}

function withAction(
  actions: ModelSettings['actions'],
  action: ActionId,
  choice: ModelChoice | null,
): ModelSettings['actions'] {
  const { [action]: _old, ...rest } = actions;
  return choice === null ? rest : { ...rest, [action]: choice };
}

function providerHost(provider: ProviderId, providers: ProviderSettings): string | null {
  if (provider === 'anthropic') return providers.anthropic ? new URL(ANTHROPIC_ORIGIN).host : null;
  if (provider === 'openai-compatible') return providers.openaiCompatible ? new URL(providers.openaiCompatible.baseUrl).host : null;
  return null;
}

function modelProblems(models: ActionModels, localModels: ModelInfo[] | null, providers: ProviderSettings): string[] {
  const problems = new Set<string>();
  for (const action of ACTIONS) {
    const choice = models[action];
    if (choice.provider === 'ollama') {
      if (localModels === null) problems.add(`${ACTION_LABELS[action]} uses a local model, but Ollama is not available.`);
      else if (!localModels.some((model) => model.name === choice.model)) {
        problems.add(`The local model “${choice.model}” is not installed. Choose another one.`);
      }
    } else if (providerHost(choice.provider, providers) === null) {
      problems.add(`${PROVIDER_TEXT[choice.provider]} is not configured. Add it under Cloud providers.`);
    }
  }
  return [...problems];
}

function ChoiceRow(props: {
  row: ActionId | 'default';
  label: string;
  value: ModelChoice | null;
  inherits?: boolean;
  localModels: ModelInfo[] | null;
  onChange: (choice: ModelChoice | null) => void;
}) {
  const { row, label, value, inherits = false, localModels, onChange } = props;
  const setProvider = (provider: string) => {
    if (provider === '') onChange(null);
    else onChange(newChoice(row, provider as ProviderId));
  };
  const setEffort = (effort: string) => {
    if (value === null) return;
    const { effort: _old, ...rest } = value;
    onChange(effort === '' ? rest : { ...rest, effort: effort as Effort });
  };

  return (
    <fieldset>
      <legend>{label}</legend>
      <select value={value?.provider ?? ''} onChange={(event) => setProvider(event.target.value)} aria-label={`${label}: where it runs`}>
        <option value="">{inherits ? 'Use default' : 'Choose…'}</option>
        {(Object.keys(PROVIDER_TEXT) as ProviderId[]).map((provider) => (
          <option key={provider} value={provider}>
            {PROVIDER_TEXT[provider]}
          </option>
        ))}
      </select>{' '}
      {value?.provider === 'ollama' && (
        <select
          value={value.model}
          onChange={(event) => onChange({ ...value, model: event.target.value })}
          aria-label={`${label}: local model`}
        >
          <option value="" disabled>
            Choose a model…
          </option>
          {value.model !== '' && !localModels?.some((model) => model.name === value.model) && (
            <option value={value.model}>{value.model} (not installed)</option>
          )}
          {localModels?.map((model) => (
            <option key={model.digest} value={model.name}>
              {model.name}
              {model.parameterSize && ` · ${model.parameterSize}`}
              {model.quantization && ` · ${model.quantization}`}
            </option>
          ))}
        </select>
      )}
      {value !== null && value.provider !== 'ollama' && (
        <>
          <input
            value={value.model}
            onChange={(event) => onChange({ ...value, model: event.target.value })}
            list={value.provider === 'anthropic' ? 'claude-models' : undefined}
            placeholder="Model name"
            aria-label={`${label}: model name`}
          />
          {/* Suggestions only; any model name the API accepts can be typed. */}
          <datalist id="claude-models">
            {CLAUDE_MODEL_SUGGESTIONS.map(({ model, label }) => (
              <option key={model} value={model} label={label} />
            ))}
          </datalist>{' '}
          <select value={value.effort ?? ''} onChange={(event) => setEffort(event.target.value)} aria-label={`${label}: effort`}>
            <option value="">Effort: provider default</option>
            <option value="low">Effort: low (recommended)</option>
            <option value="medium">Effort: medium</option>
            <option value="high">Effort: high</option>
          </select>
          {modelAdvice(value).map((advice) => (
            <p key={advice.text}>
              <small>
                {advice.tone === 'costly' ? '⚠ ' : advice.tone === 'recommended' ? '✓ ' : ''}
                {advice.text}
              </small>
            </p>
          ))}
        </>
      )}
    </fieldset>
  );
}

function AnthropicForm(props: { configured: boolean; onSave: (apiKey: string) => void; onRemove: () => void }) {
  const [apiKey, setApiKey] = useState('');
  return (
    <fieldset>
      <legend>Claude API ({new URL(ANTHROPIC_ORIGIN).host})</legend>
      <input
        type="password"
        value={apiKey}
        onChange={(event) => setApiKey(event.target.value)}
        placeholder={props.configured ? 'Key saved; enter a new one to replace it' : 'API key'}
        aria-label="Claude API key"
        autoComplete="off"
      />{' '}
      <button type="button" onClick={() => props.onSave(apiKey.trim())} disabled={apiKey.trim() === ''}>
        Save and allow access
      </button>{' '}
      {props.configured && (
        <button type="button" onClick={props.onRemove}>
          Remove
        </button>
      )}
    </fieldset>
  );
}

function OpenAICompatibleForm(props: {
  saved: string | null;
  onSave: (baseUrl: string, apiKey: string) => void;
  onRemove: (baseUrl: string) => void;
}) {
  const [baseUrl, setBaseUrl] = useState(props.saved ?? '');
  const [apiKey, setApiKey] = useState('');
  useEffect(() => setBaseUrl(props.saved ?? ''), [props.saved]);
  return (
    <fieldset>
      <legend>OpenAI-compatible API</legend>
      <input
        value={baseUrl}
        onChange={(event) => setBaseUrl(event.target.value)}
        placeholder="https://api.openai.com/v1"
        aria-label="Base URL"
      />{' '}
      <input
        type="password"
        value={apiKey}
        onChange={(event) => setApiKey(event.target.value)}
        placeholder={props.saved ? 'Key saved; enter a new one to replace it' : 'API key'}
        aria-label="OpenAI-compatible API key"
        autoComplete="off"
      />{' '}
      <button type="button" onClick={() => props.onSave(baseUrl, apiKey)} disabled={apiKey.trim() === ''}>
        Save and allow access
      </button>{' '}
      {props.saved !== null && (
        <button type="button" onClick={() => props.onRemove(props.saved ?? '')}>
          Remove
        </button>
      )}
    </fieldset>
  );
}
