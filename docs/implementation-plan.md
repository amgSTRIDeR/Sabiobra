# Implementation Plan

Build order for the product described in `PROJECT.md`. Each stage is a working vertical slice built test-first (a failing test through the public interface, then the minimal implementation). Invariants get property-based tests with fast-check; every counterexample is pinned as a regression test. A stage starts only when the previous stage's exit criteria are met.

Estimates assume one full-time developer experienced in TypeScript.

| Stage | Estimate | Delivers |
| --- | --- | --- |
| S0 — Walking skeleton | 3–5 days | Dev container, extension shell, page capture, Ollama with JSON Schema |
| S1 — Foundation + job extraction | 1–2 weeks | Contracts, Core, provider, storage, policy boundary, job extraction |
| S2 — Profile + matching | 1–2 weeks | Profile editor, import/export, matching, scoring — **job analysis done** |
| S3 — Autofill | 2–3 weeks | Generic form engine with frames and grants — **autofill done** |
| S4 — CV Builder | 1–2 weeks | Tailored CV and PDF export — **CV done** |
| S5 — Cover Letter | 1 week | Letter and free-text answers — **cover letter done** |
| S6 — Hardening | 1–2 weeks | E2E, evals, security tests, docs, pilot |

Total: 8–13 weeks. The most uncertain stage is S3.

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

## S4 — CV Builder

- [ ] Decide whether "Save job" (`PROJECT.md` §10.1, §11) is needed: results are reused only in memory for the open tab, and the user does not reopen jobs. Keep it only if CV and letter drafts must outlive the Side Panel.
- [ ] Spike: pdfmake under the MV3 CSP with a bundled licensed font; text extraction from the output. Fall back to pdf-lib + fontkit if it fails.
- [ ] `CvDraft` schema and fact checks (existing IDs; numbers, dates, names, technologies present in cited items).
- [ ] Tailoring prompt; trusted rendering of contacts, employers, titles and dates from the profile.
- [ ] Editor: accept / edit / reject per item, quick add for flagged claims, draft history, outdated-draft detection.
- [ ] ATS template and PDF export. Property test: every draft item is present in the text extracted from the PDF.

Exit: 0 unsupported claims in reviewed final documents; PDFs open and extract correctly.

## S5 — Cover Letter

- [ ] `cover-letter` Skill: paragraphs with `factIds` and job block citations; placeholders instead of invented motivation; save answers to `notes`.
- [ ] Reuse the S4 checks and template; copy, `.txt`, PDF.
- [ ] Autofill hand-off: free-text question → proposed value → normal approval cycle.

Exit: 0 unsupported claims on the eval set; an answer reaches a field only after approval.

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

- **Inference beyond local Ollama.** Options: (1) keep local Ollama only, as specified; (2) also accept other local OpenAI-compatible runtimes on loopback (LM Studio, llama.cpp server); (3) an opt-in cloud provider (paid API): off by default, enabled per Skill, a preview of the data sent and its destination before each request, the API key stored locally, never a silent fallback. Option 3 changes the local-only principle (§1.1, §8.1, §12.2): profile data would leave the machine and the extension would need a host permission for the provider. Decide after S2, using the eval results to show where the local model falls short. Until then, keep Skills behind the `LLMProvider` interface (S1) so that a provider can be added without touching them.

## After the release

Candidates, each requiring its own decision before work starts: generic Q&A about the current page, page translation, DOCX CV export, site adapters for measured coverage gaps, custom combobox support, additional languages, a desktop companion for model management and background tasks.
