# ADR 0002: Opt-in cloud providers with a model per action

- Status: Accepted; decisions 1–3 (local runtime, a model per action) superseded by ADR 0004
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

## Update: first cloud eval (C1)

`pnpm eval` in the `eval` container, prompt `job-analyzer.extract` 0.5.0, `anthropic` · `claude-haiku-5-5` · effort `low`, five fixtures. The Claude API accepted the extraction JSON Schema as structured output; every answer was valid on the first attempt.

| Fixture | Title | Requirements | Importance | Not requirements | Unexpected | Eligibility | Tokens in / out | Time |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| backend-engineer | correct | 6 / 6 | 6 / 6 | 0 | 0 | — | 5,101 / 572 | 5.6 s |
| data-analyst | correct | 6 / 6 | 6 / 6 | 0 | 0 | — | 4,977 / 453 | 2.5 s |
| full-stack-engineer | correct | 9 / 9 | 9 / 9 | 0 | 0 | 3 / 3 | 5,749 / 904 | 3.4 s |
| linkedin-style | correct | 10 / 10 | 10 / 10 | 2 | 0 | 1 / 1 | 5,515 / 853 | 3.2 s |
| product-designer | correct | 5 / 5 | 5 / 5 | 0 | 0 | — | 4,810 / 358 | 2.0 s |

Total: 26,152 input and 3,140 output tokens, about 5.2k input tokens per posting. At the list price of $0.10 / $0.50 per million tokens (as of November 2026) this is about $0.004 for the five postings.

- All requirements and their importance are correct, including the stack items without a stated importance that `qwen3:8b` got wrong in ADR 0001. The two runs used different prompt versions (0.3.0 and 0.5.0), so this is not yet a like-for-like comparison: `qwen3:8b` is to be measured again with 0.5.0.
- On `linkedin-style` two labelled non-requirements (duties, practices or traits) were extracted as requirements. The eval now prints their labelled texts, so the next run shows which ones.
- Five fixtures and one run per page give a smoke result, not an evaluation against `PROJECT.md` §15.2.
- Input dominates the cost, about 8 : 1 against output, so the C2 work on input (page cleanup, prompt caching) matters more than lower effort.

## Update: eval after page cleanup and prompt caching (C2)

Same setup (`job-analyzer.extract` 0.5.0, `claude-haiku-5-5`, effort `low`), now six fixtures including `job-board-noise`, run one after another within a few seconds.

| Fixture | Title | Requirements | Importance | Not requirements | Eligibility | Tokens in / cached / out | Time |
| --- | --- | --- | --- | --- | --- | --- | --- |
| backend-engineer | correct | 6 / 6 | 6 / 6 | 0 | — | 5,039 / 0 / 498 | 3.4 s |
| data-analyst | correct | 6 / 6 | 6 / 6 | 0 | — | 4,938 / 4,407 / 453 | 2.1 s |
| full-stack-engineer | correct | 9 / 9 | 9 / 9 | 0 | 3 / 3 | 5,663 / 4,407 / 914 | 3.4 s |
| job-board-noise | correct | 5 / 5 | 5 / 5 | 0 | 2 / 2 | 5,119 / 4,407 / 600 | 2.5 s |
| linkedin-style | correct | 10 / 10 | 10 / 10 | 2 | 1 / 1 | 5,439 / 4,407 / 1,722 | 6.2 s |
| product-designer | correct | 5 / 5 | 5 / 5 | 0 | — | 4,810 / 4,407 / 362 | 1.9 s |

Total: 31,008 input tokens, 22,035 of them read from the cache (71%), and 4,549 output tokens.

- **Caching works as designed.** The first extraction writes the 4,407-token stable prefix (rules, instructions, schema, contract reminder); every later one reads it. At list prices (input $0.10, cache write $0.125, cache read $0.01, output $0.50 per million tokens; November 2026), input for the six postings costs about $0.0012 instead of $0.0031 (−60%), and the whole run about $0.0035 instead of $0.0054 (−35%). The prefix expires 5 minutes after the last use, so the saving holds while jobs are checked one after another.
- **Output now costs more than input**: about $0.0023 of the $0.0035. Output length is set by the answer schema and the posting, not by effort. `linkedin-style` gave 1,722 output tokens against 853 in the previous run with almost the same input (5,439 against 5,515 tokens), so output length varies between runs.
- **Page cleanup lost nothing**: `job-board-noise` gave all requirements and both eligibility conditions, with nothing from the "people also viewed" sidebar.
- **The two non-requirements on `linkedin-style` are traits**: "Outcome-focused: you own results, not just tasks." and "Curious: you question assumptions and look for better ways to work." The prompt excludes duties and team practices but does not name personal traits.

Follow-up: `job-analyzer.extract` 0.5.1 names personality traits and attitudes among what requirements leave out. On `claude-haiku-5-5` (effort `low`) it scores every fixture in full with 0 non-requirements, against 2 on `linkedin-style` with 0.5.0; "Clear written communication" stays a requirement. Input 31,194 tokens (22,190 cached), output 4,250. Still to confirm on `qwen3:8b`.

## Update: first fit eval (C2)

The fit eval (`pnpm eval fit`, PROJECT.md §14.1) runs `job-analyzer.match` 0.1.1 and `job-analyzer.criteria` 0.3.1 on three hand-written scenarios: a correct extraction of a fixture posting, an About me and criteria, with labelled statuses (25 requirements, 15 criteria). Before these runs the citation check was made to read the same job item written as a path or in another case, to leave out cited About me facts, and to accept a quote from a job item the model did not cite, adding that item to the sources.

| Model | Matches | Criteria | Verdicts | Rejected citations | Tokens in / cached / out | Time per scenario |
| --- | --- | --- | --- | --- | --- | --- |
| `claude-haiku-5-5`, effort `low` | 22 / 25 | 12 / 15 | 3 / 3 | 3 | 33,328 / 26,854 / 1,762 | 7.5 s |
| `qwen3:8b` | 21 / 25 | 9 / 15 | 1 / 3 | 3 | 17,965 / — / 1,292 | 11.7 s |

- **Claude matches conservatively.** Listed skills ("TypeScript and Node.js", "React") and stated SaaS experience got `partial` instead of `matched`; between two runs with the same prompt the canada scenario gave 6 and 7 of 10. The fit score was below the expected one in every scenario (64, 85, 63 against 75, 95, 77).
- **Claude's rejected citations are all about remote work.** For "Remote work" it twice gave a quote with words that are in no job item, and for "On-site jobs must be in Toronto" (the job is remote) it answered met with no quote. The check turned each into unclear, which costs a correct answer but not a verdict here.
- **qwen3:8b misreads criteria**: "Visa sponsorship available" met against "We do not sponsor visas", "No on-call duty" met though the posting does not mention on-call, "I can work from Uruguay" met for a job in EU time zones. Two answers in the canada scenario cite IDs that name no job item, which turned its "fits" verdict into "check first".
- **Cost**: about $0.002 for the three scenarios on Claude at the list prices above, 81% of the input read from the cache.

Next: `job-analyzer.criteria` 0.3.2, to quote the job's words rather than describe them, to answer a criterion whose case does not arise from the item that shows it, and to keep the no-condition rule to conditions on who can be hired; then the matching prompt, for listed skills and stated experience.
