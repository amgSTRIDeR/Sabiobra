# Implementation Plan

Build order for the product described in `PROJECT.md`. Each stage is a working vertical slice built test-first (a failing test through the public interface, then the minimal implementation). Invariants get property-based tests with fast-check; every counterexample is pinned as a regression test. A stage starts only when the previous stage's exit criteria are met.

Estimates assume one full-time developer experienced in TypeScript.

| Stage | Estimate | Delivers |
| --- | --- | --- |
| S0 — Walking skeleton | 3–5 days | Dev container, extension shell, page capture, Ollama with JSON Schema |
| S1 — Foundation + job extraction | 1–2 weeks | Contracts, Core, provider, storage, policy boundary, job extraction |
| S2 — Profile + matching | 1–2 weeks | Profile editor, import/export, matching, scoring — **job analysis done** |
| C — Cloud inference | 1–2 weeks | Opt-in Anthropic and OpenAI-compatible providers, a model per action, cost work (ADR 0002) |
| S3 — Autofill | 2–3 weeks | Generic form engine with frames and grants — **autofill done** |
| S4 — CV Builder | 1–2 weeks | Document library, tailored CV in the user's design (ADR 0003) — **CV done** |
| S5 — Cover Letter | 1 week | Letter and free-text answers — **cover letter done** |
| S6 — Hardening | 1–2 weeks | E2E, evals, security tests, docs, pilot |

Total: 9–15 weeks. The most uncertain stage is S3.

## S0 — Walking skeleton

- [x] Build the dev container and confirm `node`, `pnpm` and `claude` work inside it.
- [x] Initialise the pnpm workspace and the WXT/React extension (MV3) with a development manifest `key` (`apps/extension/manifest-key.ts`; added before any user data is stored).
- [x] Configure the WXT dev server for the container (listen on all interfaces, no browser launch); load the unpacked build in host Chrome.
- [x] Action click → Side Panel; verify `activeTab` on a test page.
- [x] On-demand content script returns URL, title and visible text blocks.
- [x] Ollama status and installed model list; choose a model.
- [x] Send a bounded job posting context to `/api/chat` with a JSON Schema; validate with Zod; show title and requirements with sources.
- [x] Handle unavailable runtime, panel close, cancellation, page change and invalid JSON.
- [ ] Network check: no external AI requests with a pre-pulled model.
- [x] Record browser, OS, model, parameters and latency in `docs/adr/` (ADR 0001; the Ollama version is still to be added).

Exit: the chain `Browser DOM → Local LLM → Validated JSON → Side Panel` works on 3 fixture postings.

## S1 — Foundation + job extraction

- [ ] `contracts`: `PageContext`, RPC envelope, `JobPosting`, `Requirement`, error codes — Zod schemas with rejection tests.
- [ ] `llm`: `OllamaProvider` (health, listModels, schema generation, cancellation, timeouts) — integration tests on mocked HTTP/NDJSON.
- [ ] `core`: task state machine, one schema-repair attempt, cancellation, `interrupted` on restart.
- [ ] `skill-sdk`: prompt registry and assembly in fixed layer order (locked rules → instructions → run instruction → contract reminder → delimited data), length limits; `PromptOverride` repository.
- [ ] Side Panel run instruction field for Job Analyzer.
- [ ] `security`: RPC validation (sender, tab, frame, document, type allowlist, size limit).
- [ ] `job-analyzer` part 1: JSON-LD → Readability → visible blocks; language detection; normalisation with `null` for missing data; required/preferred/unclear with source block IDs.
- [ ] `storage`: Dexie, `JobRepository`, `schemaVersion`; save, list, delete jobs.

Exit: on 10 fixture postings requirements are shown with sources and responses are schema-valid; cancellation and unavailable runtime are handled.

## S2 — Profile + matching (job analysis complete)

- [ ] `profile`: Zod schema (JSON Resume–compatible + IDs + `notes` + `applicationAnswers` + `preferences`), validation rules, revisioning.
- [ ] Options profile editor: sections, add/edit/reorder/delete, inline validation, unsaved-changes guard.
- [ ] JSON import (schema + size checks, diff, confirmation) and export. Property test: export → import is lossless.
- [ ] `profile.read` returning only requested sections; compact serialisation with item IDs and relevance pre-filtering.
- [ ] `job-analyzer` part 2: matching with evidence IDs; deterministic scoring. Property tests: score ∈ [0, 100]; `unknown` never changes the score; score is monotonic when a match improves.
- [ ] `job-analyzer` criteria check (`job-analyzer.criteria`): `met` / `not_met` / `unclear` per preference with job block citations; deterministic verdict (dealbreaker rules in `PROJECT.md` §10.1). Tests: an uncited or wrongly cited result becomes `unclear`; any `not_met` dealbreaker gives "not a fit"; `important` and `nice_to_have` never change the verdict. Fixtures with location, remote and work-authorisation clauses.
- [ ] Options editor for preferences: add/edit/reorder/delete with importance; Side Panel shows the verdict above the score.
- [ ] Side Panel quick add from a `not_evidenced` requirement, then re-run matching.
- [ ] Options → Prompts: instructions editor, read-only locked rules, assembled preview, diff against default, reset, default-update notice; "edit prompt" from the Side Panel; save a run instruction as permanent.
- [ ] Prompt override import/export with diff and confirmation.

Exit: score, coverage and gaps are explained with profile references; "not enough data" below 60% coverage; matching precision measured on fixtures; the criteria verdict is explained with job citations and its accuracy measured on fixtures.

## C — Cloud inference (ADR 0002)

Runs alongside S1–S2: Job Analyzer is the first Skill to use it. Later Skills get a model choice per prompt when they are built.

### C1 — Providers and a model per action

- [x] `contracts`: `ModelChoice` (`provider: 'ollama' | 'anthropic' | 'openai-compatible'`, `model`, optional `effort`), provider settings, the new error codes `PROVIDER_AUTH_FAILED`, `PROVIDER_RATE_LIMITED`, `PROVIDER_PERMISSION_REQUIRED`, `PROVIDER_REFUSED` — Zod schemas with rejection tests (non-`https` base URL, empty model, unknown provider).
- [x] Settings: a model choice per prompt ID plus a default; migration from the single `settings.model` to a default `ollama` choice. Test: an old value loads as the default; a corrupted value is dropped, not guessed.
- [x] `llm`: a router `Generate` that sends each request to the provider of its `ModelChoice`. Tests: no fallback on any error; the request reaches exactly one provider.
- [x] `llm`: `AnthropicProvider` on `@anthropic-ai/sdk` (after approval and an audit; check that it runs under the MV3 CSP): `output_config.format` with the schema, `output_config.effort`, no sampling parameters, `max_tokens` → `finishReason: 'length'`, `refusal` → a clear error, SDK error classes → `PROVIDER_AUTH_FAILED` / `PROVIDER_RATE_LIMITED` / `RUNTIME_UNAVAILABLE`, cancellation. Tests on a mocked `fetch`.
- [x] `llm`: `OpenAICompatibleProvider` on `fetch`: `/v1/chat/completions`, `response_format` `json_schema`, optional `reasoning_effort`, `finish_reason: 'length'`, the same error mapping. Tests on mocked HTTP.
- [x] Result cache keys include the provider (`extractionKey`, `matchKey`, `criteriaKey`, `fitKey`).
- [x] Models: providers with key, base URL and runtime origin grant (`chrome.permissions.request` for the exact origin), revoke; a model picker per action with local and cloud models. In the Side Panel until the Options page exists.
- [x] Side Panel: each step shows its model; cloud steps are marked with the provider host (Models section and the progress line).
- [x] Network test: local scenarios contact no external host; cloud scenarios contact only the chosen origin (`apps/extension/utils/network.test.ts`, real providers over a recording fetch; the browser-level test stays in S6).
- [x] Evals record provider, model and effort; the extraction eval runs against a chosen cloud model as well. The eval takes `SABIOBRA_EVAL_PROVIDER`, `SABIOBRA_EVAL_EFFORT` and the provider key and reports tokens; first cloud run recorded in ADR 0002.

Exit: on the fixtures, each Job Analyzer action runs on its own chosen model, local or cloud, with schema-valid answers; no request goes to a provider the user did not choose.

### C2 — Cost and latency

Each item is measured on the fixtures before and after (tokens in and out, cached tokens, latency, eval scores); an item that lowers eval scores is not kept.

- [x] **Prompt caching.** The layer order of `PROJECT.md` §7.3 is kept: everything before the data (locked rules, instructions, run instruction, contract reminder) is already the same across jobs. The data puts About me before the job, and the criteria check also puts the job before the criterion. `assemblePrompt` splits the user text at cache breakpoints (after the reminder, after About me, after the job); Anthropic marks each with `cache_control`, Ollama and OpenAI-compatible APIs get the joined text, which is byte-identical to before (extraction snapshot unchanged). Prompt versions: `job-analyzer.match` 0.1.1, `job-analyzer.criteria` 0.3.1 (data order only). `promptTokens` now includes cached tokens; the eval reports cache reads. Still to do: an eval run to measure cache reads, and a fit eval for matching and criteria, which do not have one yet.
- [x] **Page text cleanup.** `capturePage` skips page chrome while walking the DOM, before block IDs are assigned, so the noise also stops using the capture budget: navigation and search landmarks; the page footer and, on pages with `main` or `article`, sidebars outside them ("people also viewed"); cookie banners and ads by whole class or id tokens and by accessible name; links to social networks other than the one the page is on. `header` and `button` are kept, since they can hold the title or section labels. Fixture `job-board-noise`: 1,356 → 718 characters, every labelled item kept; the other fixtures lose 0–110 characters. Still to do: an extraction eval run after the change.
  - Finding: on the fixtures the page text is only 150–450 tokens of the ~5.2k input tokens per extraction (ADR 0002); the rest is the prompt and schema. Prompt caching therefore saves the most; cleanup matters on real pages, whose noise reaches the 12,000-character capture limit.
- [x] **Low effort.** An `effort` per action in `ModelChoice` (C1). A new cloud choice for extraction or the criteria check starts at `low`; matching and the default row keep the provider's default until matching has an eval. Anthropic: `output_config.effort`; OpenAI-compatible: `reasoning_effort`; Ollama keeps `think: false`. Evidence so far: extraction on `claude-haiku-5-5` at `low` (ADR 0002). Input is ~8× output, so effort is the smallest of the cost levers.
- **Local pre-filtering** — dropped (decided 2026-12-04). Rules or a local model that reject jobs before the cloud call would either reject suitable jobs or slow every run down. Every job runs the full check; the cost work relies on caching and cleanup instead. The language check of `PROJECT.md` §10.1 is separate and stays in S1.
- [ ] **Fit eval follow-ups** (ADR 0002, "first fit eval"):
  - `job-analyzer.criteria` 0.3.2: quote the job's own words, not a field name or a paraphrase; answer a criterion whose case does not arise ("On-site jobs must be in Toronto" for a remote job) from the item that shows it, with a quote; keep the "no such condition, so met" rule to conditions on who can be hired, so "No on-call duty" stays unclear when the posting is silent; read a stated refusal ("We do not sponsor visas") as not met.
  - `job-analyzer.match`: a listed skill or stated experience is `matched`, not `partial` (Claude); "equivalent experience" counts for a degree requirement, and a list of skills does not show shipped production work (qwen3:8b).
  - Find which unknown IDs qwen3:8b cites in the canada scenario; the eval now reports their kind.
  - Label review: "I can work from Uruguay" against "Remote (EU time zones)" accepts `unclear` or `not_met`; the eligibility label for the same location accepts `unknown` only.
  - Accept a quote found in the job even when the model also cites an unknown source (the "I can work from Uruguay" answer was right but rejected for an `other` source); this changes `PROJECT.md` §10.1.
  - Matching on `claude-haiku-5-5` at `low` varies between runs: the canada scenario fell from most to 5 of 10 with the same prompt ("2–3 years" against 2 years given as `partial`). Run it again before changing the prompt.
  - Extraction on qwen3:8b misses preferred items on `backend-engineer` (4 of 6).
  - Ollama's prompt token count looks like the uncached part only (about 1.8k against 5k for the same prompt); check before comparing costs.
  - A clear error when the eval runs a cloud provider without its key, instead of a ZodError.
- [ ] **Output limit on long postings.** A LinkedIn posting ("Forward Deployed Engineer (TypeScript + AI)") failed on `claude-haiku-5-5` with "The model returned an invalid result": the API answered `stop_reason: max_tokens` (2026-12-04). It was extraction: 3,072 output tokens, 1,621 of them thinking at effort `low`, with 13,737 input tokens (4,438 read from the cache). Limits: extract 3,072, match 2,048, criteria 512 output tokens; on Claude, thinking counts against `max_tokens`.
  - [x] Cloud providers add 8,192 tokens for reasoning on top of each limit (`REASONING_ALLOWANCE_TOKENS`); the fit and extraction evals on Haiku showed no cut-off answers since.
  - [x] A cut-off answer is `OUTPUT_TRUNCATED` with its own message.
  - [ ] Add a long-posting fixture that reproduces it; check Ollama's context limit for a posting this long.
  - [ ] Log the step and the fixed reason of a `SchemaInvalidError` to the console, not only `SCHEMA_INVALID`.
- [x] **Order and early exit, rule criteria, usage report** (2026-12-04): criteria before matching, dealbreakers first with early exit; criteria with a rule decided by code; tokens and approximate cost per stage in the panel; model advice in Models (`PROJECT.md` §8.3, §10.1).
- [ ] **Eligibility check** (`PROJECT.md` §10.1, 2026-12-05): one request compares the job's conditions with About me; a failed condition skips the criteria check and matching. Done: prompt `job-analyzer.eligibility` 0.1.1, verdict, panel, fit eval labels. First run on `claude-haiku-5-5` at `low` (prompt 0.1.0): 5 of 5 conditions, 3 of 3 verdicts. To do:
  - Run the fit eval on 0.1.1: the new scenario `frontend-in-candidate-city` (a user report: "open to candidates currently living in Montevideo or Buenos Aires" failed for a Montevideo resident who will not relocate) and `unknown` for "Remote (EU time zones)". If Haiku at `low` still fails them, measure `medium` effort on the criteria row.
  - Run the extraction eval for the new posting `frontend-engineer-montevideo`.
  - Rule criteria: any `relocation` condition rules "No mandatory relocation" out, so a stated "relocation assistance available" or "relocation is not offered" may be filed as one and give a false `not_met`. Add a fixture and decide whether the rule needs the model there.
  - Add an eligibility-only eval set: more conditions per request is cheap, and the three fit scenarios cover few wordings (regions such as LATAM, "US persons", on-site offices, country-of-residence work authorization).
- [ ] **Later:** send the criteria requests of a cloud provider in parallel; report usage of a cancelled or failed run.

Exit: tokens and cost per job on the fixtures are measured and published next to the eval scores, before and after C2. Extraction: done (ADR 0002, −60% input cost, no loss on the eval). Matching and the criteria check: the fit eval exists (three scenarios, 25 requirements, 15 criteria) and is measured on `claude-haiku-5-5` and `qwen3:8b` (ADR 0002); prompt fixes follow.

## S3 — Autofill

- [ ] `form.inspect` across the top document, same-origin frames and open Shadow DOM; opaque IDs; sensitive values never read.
- [ ] Frame discovery and per-origin `chrome.permissions.request`; granted origins list with revoke in Options.
- [ ] Dictionary + HTML attribute mapping; LLM only for ambiguous fields; `FillProposal` with profile keys.
- [ ] `applicationAnswers` handling with mandatory explicit approval; denylisted field categories.
- [ ] Policy Engine: one-time approval ID bound to origin, frame, document and revision.
- [ ] `form.apply`: revalidate → native setter + events → verify; no overwrite of non-empty values; best-effort Undo.
- [ ] Form fixtures: plain HTML, React, Vue, Angular, open Shadow DOM, same-origin and cross-origin iframes.
- [ ] Reference site matrix of at least 5 ATS/site types after a terms-of-use check.

Exit: 0 writes without approval, 0 Submits, 0 fills in frames without a grant; mapping precision and coverage measured against `PROJECT.md` §15.2.

## S4 — CV Builder (ADR 0003)

Built on the user's own documents instead of the profile, so it does not wait for S2 and S3.

- [x] `contracts`: `CvDocument` (header, sections, entries with dates, bullets, paragraphs, runs with weight and link), `DocumentStyle` (page, margins, colours, sizes, baseline distances, heading rule, list marker, link underline), `DocumentLibrary` (tracks with base CV, letter and instructions; general instruction up to 20,000 characters) — Zod schemas with rejection tests.
- [x] `documents`: `renderDocument` on pdf-lib with bundled Liberation Sans: wrapping at spaces and in-word hyphens, link annotations, page breaks.
- [x] `documents`: `readDocument` on pdf.js: lines, bold, links cut out of joined text by glyph widths, right-aligned dates, vector list markers, heading rules, colours; style measured with mean distances. Rejects PDFs without text or with columns. Roundtrip tests (content equal, style within 0.6 pt) on synthetic CVs in two designs and over two pages.
- [x] Checked locally on the first user's five CVs (`private/`, not committed): all read, re-rendered on one page, baselines within ~1 pt of the original, content read back unchanged.
  - Known difference: the 4.5 pt indent of skill lines is not kept.
- [x] pdf.js worker and pdf-lib in the extension: `@sabiobra/documents/browser` bundles the worker and fonts as extension files (`?url`); the build has no `eval` or `new Function`. Still to confirm in Chrome: reading and rendering on the Options page.
- [x] Storage for the library in `chrome.storage.local` (key `documents.library`, validated on load and save; an unreadable library is reported and left untouched).
- [ ] Include the library in full export and deletion when they are built (S1 storage, Dexie).
- [x] Options → Documents: tracks (add, rename, delete), CV upload with a preview of what was read and a re-rendered PDF before it is kept, track instructions, general instruction. Opened from the Side Panel.
- [x] Letter upload on the same page, with a preview and a re-rendered PDF.
- [x] Cover letters: `LetterDocument` and `LetterStyle` (header shared with the CV, rule under the header, paragraphs of hard lines, line and paragraph distances); `readLetter` and `renderLetter` on the same engine, roundtrip tests in two designs. Checked locally on the five letters of the first user: all read and re-rendered on one page, baselines within 0.5 pt, content read back unchanged.
- [x] Token budget (ADR 0003 §8): general instructions in three parts (shared, CV, letter; together at most 20,000 characters; version 1 libraries move their text into the shared part on load).
- [x] `cv-builder`: compact CV text with block IDs (no contact lines or name, links as IDs, fixed sections without IDs) and `applyCvPatch` for replace / insert / delete / move operations, rejecting edits of entries, headings and fixed sections, moves across entries and unknown links.
- [ ] `cv-builder.select`: propose a track for the analysed job without the general instructions; skip the model when skill overlap gives a clear winner; the user can change it.
- [ ] `cv-builder.tailor`: compact base CV + job + shared and CV instructions → operations applied with `applyCvPatch`; repeated parts first for the prompt cache; fixed-fact check against the base (sections, employers, titles, dates, education, certificates, languages) blocks export.
- [ ] Review: diff against the base CV, edit per block, export with the file name rule of the instructions.
- [ ] Evals on synthetic tracks and postings.
- [ ] Property tests for the roundtrip with fast-check (dependency to approve).

Exit: 0 changed fixed facts in exported documents; exported PDFs keep the base design, open and extract correctly.

## S5 — Cover Letter

- [ ] `cover-letter.letter` under the general and track instructions; text for copying and PDF in the base letter design.
- [ ] Autofill hand-off: free-text question → proposed value → normal approval cycle.

Exit: an answer reaches a field only after approval.

## S6 — Hardening

- [ ] Full E2E scenario: job → profile gap fix → form → CV → letter.
- [ ] Adversarial fixtures: prompt injection in postings, form labels, imported profiles and prompt overrides; verify that checks and approvals hold with hostile overrides.
- [ ] LLM evals on the full dataset with the reference model; publish results.
- [ ] Network locality test; threat model and testing docs.
- [ ] Installation guide (Ollama configuration, hardware), limitations, changelog.
- [ ] Internal pilot on the reference site matrix.

Exit: all acceptance criteria and the Definition of Done in `PROJECT.md` are met.

## Open questions

Each is decided in an ADR before any work on it starts; until then `PROJECT.md` applies unchanged.

- **Opportunities other than jobs.** Users may want to analyse other calls, for example open calls for artists (eligibility, fees, deadlines). Preferences and their criteria check are domain-neutral and partly cover this, but the profile, CV Builder and Autofill are designed for job applications (§1, §2). Options: keep the job-only scope; a separate Skill for open calls; or generalise the product to "opportunities". Decide after S2.

- **Other local runtimes.** Also accept local OpenAI-compatible runtimes on loopback (LM Studio, llama.cpp server). Opt-in cloud providers were decided in ADR 0002 (stage C); the `openai-compatible` adapter from C1 could serve loopback runtimes too, but that needs its own decision on the host permission and the "loopback only" rule.

## After the release

Candidates, each requiring its own decision before work starts: generic Q&A about the current page, page translation, DOCX CV export, site adapters for measured coverage gaps, custom combobox support, additional languages, a desktop companion for model management and background tasks.
