# ADR 0002: Opt-in cloud providers with a model per action

- Status: Accepted
- Date: 2026-12-03

## Context

`PROJECT.md` specified local inference only (§1.1, §8.1). The implementation plan kept "Inference beyond local Ollama" as an open question. The user decided to allow cloud models, with the model chosen separately for each action: for example, extraction on a local model and matching on a cloud model.

Today one model is stored (`settings.model`) and used for every call of Job Analyzer. Skills already depend only on `Generate` (`packages/skill-sdk`) and `LLMProvider` (`packages/contracts`), so a provider can be added without touching them.

## Decision

1. **Provider types.**
   - `ollama`: local, unchanged. Loopback only, and Ollama's own cloud variants are still rejected (§8.1).
   - `anthropic`: the Claude API through the official `@anthropic-ai/sdk`.
   - `openai-compatible`: any `/v1/chat/completions` API with JSON Schema output (OpenAI, OpenRouter, Groq, Gemini's compatible endpoint). The user enters an `https` base URL.
2. **A model per action.** Every registered prompt ID (`job-analyzer.extract`, `job-analyzer.match`, `job-analyzer.criteria`; later the Autofill, CV and letter prompts) has its own `ModelChoice = { provider, model, effort? }`. A default choice covers actions without their own. Result cache keys include the provider, not only the model name.
3. **Explicit opt-in, no silent fallback.** Cloud is off by default. Choosing a cloud model for an action is the user's consent to send that action's data to that provider. The Side Panel marks every action that goes to the cloud and names the provider host. A failed call is never retried on another provider, local or cloud.
4. **What leaves the machine.** Only the data of the action itself: captured page blocks, About me facts, criteria and the run instruction, as assembled by the prompt. Never cookies, full HTML, browsing history or settings.
5. **Permissions.** The exact provider origin (for example `https://api.anthropic.com`) is requested at runtime through `optional_host_permissions` when the user configures the provider. Origins are listed in Options and can be revoked; code never requests a wildcard.
6. **API keys.** Stored per provider in `chrome.storage.local`, never logged, never included in exports, and removed by full data deletion. Like IndexedDB, they are protected by the browser profile boundary, not by encryption (§11).
7. **Request mapping.**
   - Anthropic: structured output through `output_config.format` with the JSON Schema. Depth is set through `output_config.effort`. No sampling parameters, because API version `2026-10-21` rejects `temperature`.
   - OpenAI-compatible: `response_format` with `json_schema`, `reasoning_effort` where the API supports it.
   - In all three providers, `finishReason: 'length'` and usage map onto the existing `GenerateResult`.
8. **Evals.** Reports record provider, model and effort. Acceptance criteria apply per configured model, not to "the product" in general.

## Consequences

- The principle "Local only" becomes "Local by default" (§1.1). The network test (§15.2) keeps its target of zero external AI requests in local scenarios, and adds a test that only the chosen provider origin is contacted in cloud scenarios.
- New threat model rows: data disclosure to a provider, key theft from local storage, a user-entered base URL pointing to an unexpected host.
- New error codes: `PROVIDER_AUTH_FAILED` (missing or rejected key), `PROVIDER_RATE_LIMITED`, `PROVIDER_PERMISSION_REQUIRED` (the origin is not granted), `PROVIDER_REFUSED` (the model declined the request; asking again cannot help, so it is not treated as an invalid answer).
- The Claude API's server-side `fallbacks` are not used: they would switch to another model without the user choosing it (decision 3).
- Adding `@anthropic-ai/sdk` is a dependency change. It requires approval, an audit and a check that the SDK runs in an MV3 extension page under its CSP (no `eval`).
- Cloud calls cost money, so the plan adds cost work: prompt caching, cleaner page text, low effort and local pre-filtering (`docs/implementation-plan.md`, "Cloud inference").
