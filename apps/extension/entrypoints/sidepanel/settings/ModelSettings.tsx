import { useEffect, useState } from 'react';
import type { ModelChoice, ProviderSettings } from '@sabiobra/contracts';
import { z } from '@sabiobra/contracts/zod';
import { ANTHROPIC_ORIGIN } from '@sabiobra/llm';
import { CLAUDE_MODEL_SUGGESTIONS, modelAdvice } from '@/utils/model-advice';
import { loadModel, saveModel } from '@/utils/model-setting';
import { loadProviderSettings, originPattern, saveProviderSettings } from '@/utils/provider-setting';

const ANTHROPIC_HOST = new URL(ANTHROPIC_ORIGIN).host;
const RECOMMENDED = CLAUDE_MODEL_SUGGESTIONS[0].model;
/** The select value that shows a field for any other model name. */
const OTHER = '';

/** Settings → Model: the Claude API key and the one model every step runs on (ADR 0004). */
export function ModelSettings() {
  const [saved, setSaved] = useState<ModelChoice | null>(null);
  const [draft, setDraft] = useState('');
  const [providers, setProviders] = useState<ProviderSettings>({});
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let disposed = false;
    void Promise.all([loadModel(browser.storage.local), loadProviderSettings(browser.storage.local)]).then(
      ([model, loadedProviders]) => {
        if (disposed) return;
        setSaved(model);
        // Until a model is saved, the recommended one is preselected.
        setDraft(model?.model ?? RECOMMENDED);
        setProviders(loadedProviders);
      },
    );
    return () => {
      disposed = true;
    };
  }, []);

  const configured = providers.anthropic !== undefined;

  const saveChosenModel = async () => {
    const choice: ModelChoice = { provider: 'anthropic', model: draft.trim() };
    try {
      await saveModel(browser.storage.local, choice);
      setSaved(choice);
      setMessage('Model saved.');
    } catch (error) {
      if (!(error instanceof z.ZodError)) throw error;
      setMessage('Enter a model name.');
    }
  };

  const saveKey = async (apiKey: string) => {
    // Requested first, while the click still counts as a user gesture.
    if (!(await browser.permissions.request({ origins: [originPattern(ANTHROPIC_ORIGIN)] }))) {
      setMessage(`Access to ${ANTHROPIC_HOST} was not allowed, so the key was not saved.`);
      return;
    }
    const next = { ...providers, anthropic: { apiKey } };
    await saveProviderSettings(browser.storage.local, next);
    setProviders(next);
    if (saved === null) {
      // Skills need a model too: start with the recommended one, shown selected below.
      const choice: ModelChoice = { provider: 'anthropic', model: RECOMMENDED };
      await saveModel(browser.storage.local, choice);
      setSaved(choice);
      setDraft(RECOMMENDED);
      setMessage(`Key saved. Model: ${RECOMMENDED}, the recommended one; you can choose another below.`);
      return;
    }
    setMessage('Key saved.');
  };

  const removeKey = async () => {
    const { anthropic: _removed, ...rest } = providers;
    await saveProviderSettings(browser.storage.local, rest);
    await browser.permissions.remove({ origins: [originPattern(ANTHROPIC_ORIGIN)] });
    setProviders(rest);
    setMessage('Key removed and access revoked.');
  };

  const draftChoice: ModelChoice | null = draft.trim() === '' ? null : { provider: 'anthropic', model: draft.trim() };
  const suggested = CLAUDE_MODEL_SUGGESTIONS.some(({ model }) => model === draft);

  return (
    <section aria-labelledby="model-heading">
      <h2 id="model-heading">Model</h2>
      <KeyForm configured={configured} onSave={(apiKey) => void saveKey(apiKey)} onRemove={() => void removeKey()} />
      <fieldset>
        <legend>Claude model</legend>
        <select
          className="wide-input"
          value={suggested ? draft : OTHER}
          onChange={(event) => setDraft(event.target.value === OTHER ? '' : event.target.value)}
          aria-label="Claude model"
        >
          {CLAUDE_MODEL_SUGGESTIONS.map(({ model, label }) => (
            <option key={model} value={model}>
              {model} — {label}
            </option>
          ))}
          <option value={OTHER}>Other model…</option>
        </select>{' '}
        {/* Any model name the API accepts can be typed, for example a newer one. */}
        {!suggested && (
          <input
            className="wide-input"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Model name, for example claude-sonnet-5-5"
            aria-label="Claude model name"
          />
        )}{' '}
        <button
          type="button"
          className="primary"
          onClick={() => void saveChosenModel()}
          disabled={draft.trim() === (saved?.model ?? '')}
        >
          Save model
        </button>
        {draftChoice !== null &&
          modelAdvice(draftChoice).map((advice) => (
            <p key={advice.text}>
              <small>
                {advice.tone === 'costly' ? '⚠ ' : '✓ '}
                {advice.text}
              </small>
            </p>
          ))}
      </fieldset>
      <p role="note">
        Every step sends the page text, your background, criteria and the instruction to {ANTHROPIC_HOST}, billed to your key.
      </p>
      {!configured && <p role="alert">Add your Claude API key to run skills.</p>}
      {configured && saved === null && <p role="alert">Choose a model to run skills.</p>}
      {message !== null && <p role="status">{message}</p>}
    </section>
  );
}

function KeyForm(props: { configured: boolean; onSave: (apiKey: string) => void; onRemove: () => void }) {
  const [apiKey, setApiKey] = useState('');
  return (
    <fieldset>
      <legend>Claude API key ({ANTHROPIC_HOST})</legend>
      <input
        className="wide-input"
        type="password"
        value={apiKey}
        onChange={(event) => setApiKey(event.target.value)}
        placeholder={props.configured ? 'Key saved; enter a new one to replace it' : 'API key'}
        aria-label="Claude API key"
        autoComplete="off"
      />{' '}
      <button type="button" className="primary" onClick={() => props.onSave(apiKey.trim())} disabled={apiKey.trim() === ''}>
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
