# Implementation Plan

Build order for the product described in `PROJECT.md`. Each stage is a working vertical slice built test-first: a failing test through the public interface, then the minimal implementation. Invariants get property-based tests; every counterexample is pinned as a regression test. Estimates assume one full-time developer experienced in TypeScript.

| Stage | Estimate | Delivers | Status |
| --- | --- | --- | --- |
| S0 — Walking skeleton | 3–5 days | Extension shell, page capture, model with JSON Schema | done |
| A — Analyse | 2–3 weeks | Extraction, eligibility, criteria, matching, verdict, cost (§10.1) | mostly done |
| C — Cloud inference | 1–2 weeks | Claude provider, caching, cost work (ADR 0002, 0004) | done |
| D — Documents | 1–2 weeks | Reading and rendering the user's CV and letter PDFs (ADR 0003) | done |
| K — Profile, library, skills | 2 weeks | Form card, shared library, configurable skills, templates, suggestions (ADR 0004) | next |
| CV — Tailored CV | 1–2 weeks | `cv` capability with fixed-fact check, review and export | started |
| PR — Profiles | 2–3 weeks | Skills on Run, criteria in skills, independent profiles, copy, setup steps, Background from files and links, last context, own form fields (ADR 0011) | next |
| T — Letter and texts | 1 week | `cover-letter` and `text` capabilities | built, to check |
| F — Autofill | 2–3 weeks | Generic form engine with frames and grants | |
| G — General skills | 2–3 weeks | Modes Analysis, Match, Document and Free on general engines; presets beyond jobs with evals (ADR 0011) | |
| H — Hardening | 1–2 weeks | E2E, security tests, evals, docs, pilot | |

The most uncertain stage is F.

## Done

A short record of finished work; details are in the commits and ADRs.

- **S0.** Dev container, WXT/React MV3 extension with a stable development key, Side Panel on action click, on-demand content script, JSON Schema generation validated with Zod; browser, OS, model and latency recorded in ADR 0001.
- **A.** Page capture without page chrome and from a selection; extraction with source block IDs (prompt `job-analyzer.extract`); eligibility check, criteria check with dealbreakers first and early exit, rule criteria decided by code, matching, deterministic verdict and score; tokens and cost per stage; About me and criteria editor with templates; fit and extraction evals on synthetic fixtures.
- **C.** Claude provider with structured output, effort, cache breakpoints and error mapping; OpenAI-compatible adapter for evals; room for thinking on top of each output limit; `OUTPUT_TRUNCATED`; network isolation test. Prompt caching and page cleanup cut extraction input cost by 60% with no loss on the eval (ADR 0002).
- **ADR 0004.** Ollama, the loopback permission and the per-step model picker removed; one Claude model with effort per step set by code; per-step choices migrated; evals default to Claude.
- **D.** `CvDocument`, `LetterDocument` and their styles; `readDocument` / `readLetter` on pdf.js and `renderDocument` / `renderLetter` on pdf-lib with Liberation Sans; roundtrip tests in several designs; checked locally on the first user's five CVs and letters (`private/`, not committed). Options → Documents with upload, preview and re-rendered PDF.
- **CV groundwork.** Compact CV view with block IDs and `applyCvPatch` (replace, insert, delete, move), rejecting edits of entries, headings and fixed sections.
- **Repository.** FSL-1.1-MIT license, Biome lint and format, CI.

## A — Analyse: open items

- [ ] Language detection: non-English postings stop with `UNSUPPORTED_LANGUAGE`.
- [ ] `job-analyzer.criteria` 0.3.2 from the first fit eval (ADR 0002): quote the job's own words; answer a criterion whose case does not arise from the item that shows it; keep "no such condition, so met" to conditions on who can be hired; read a stated refusal ("We do not sponsor visas") as not met.
- [ ] `job-analyzer.match`: a listed skill or stated experience is `matched`, not `partial` (RxJS in `frontend-in-candidate-city` and "SaaS product experience" in `software-engineer-in-canada` were `partial` in most runs of 2026-12-16); "equivalent experience" counts for a degree requirement. Matching on `claude-haiku-5-5` varies between runs; run it again before changing the prompt.
- [ ] Accept a quote found in the job even when the model also cites an unknown source.
- [x] Location labels (2026-12-16, extract 0.6.0, eligibility 0.2.0, criteria 0.4.4, `claude-haiku-5-5`): a label such as "Brazil (Remote)" is not a hiring condition, and code never fails the stated location. Location eval 5/5, extraction 9/9 with no unexpected conditions, fit criteria 17/17 and every verdict right in the last run; the remaining misses are `partial` matches (see `job-analyzer.match`).
- [ ] Eligibility: extend the location set ("US persons", on-site offices, country-of-residence work authorization); decide whether a `relocation` rule needs the model for "relocation assistance available"; run each eval scenario three times and report the share of right answers instead of one run.
- [ ] Long postings: a fixture that reproduces the cut-off extraction of 2026-12-04; log the step and reason of a `SchemaInvalidError` to the console.
- [ ] Later: send the criteria requests in parallel; report usage of a cancelled or failed run.

## K — Profile, library, skills (ADR 0004)

- [x] `contracts`: form card schema; `Skill` (id, name, capabilities, file IDs, instruction, stop-when-not-a-fit, template ID); library file records. Rejection tests.
- [x] Library: one list of CV and letter files instead of tracks, Options → Library with upload, preview and delete. No migration (ADR 0004): a library of the old version starts empty with a notice, and the first save replaces it.
- [x] Form card: its own storage key, never part of a prompt; editor in Options → Profile with field checks.
- [x] Settings move to Options: the Claude API key and model, About me and criteria; the side panel keeps a setup status and follows changes in storage. The run instruction and the saved default instruction are removed: only skills carry instructions (`user.context` version 2, version 1 migrated).
- [x] Site access (ADR 0005): "Always allow on <host>" after the first click on the icon, the Alt+Shift+J shortcut, Options → Sites with Remove; clearer messages about what was read and how to use a selection.
- [x] Options → Skills with templates, instruction editor, length limit and the approximate prompt size and cost per run; checks before a run (missing CV, letter or deleted file).
- [x] Prompt assembly with the layers of `PROJECT.md` §7.3: locked rules and the capability instruction as app layers, the skill instruction (up to 8,000 characters) as a user layer; app layers can no longer be replaced. Tests: layer order, locked rules always present, user text never after the contract reminder. For `analyze` the general analysis instruction is the capability instruction of `job-analyzer`.
- [x] Side Panel: a button per skill; a skill with `analyze` checks fit under its instruction (or reads the requirements without About me and criteria) and says which of its parts come later. Default skills from the templates are saved on install.
- [ ] Side Panel: results per capability (`cv`, `cover-letter` and `text` run; done 2026-12-17) and "stop when not a fit" (done); to do: after an analysis, the skills that apply (code, no model call).
- [ ] Side Panel redesign (`docs/design/side-panel.md`): two steps (skills, then a result timeline), Graphite and Day themes switched in the header, the page read when a skill runs with the selection used automatically. First the result subject "what · who" (stage P), then the panel. Built on `feat/side-panel-redesign`; to do: the check by hand in Chrome in both themes.
- [x] Settings in the side panel (ADR 0008): the gear shows the tabs of variant B (canvas page "Settings") in the panel, Options is removed; deletion asks again in place. To do: the check by hand in Chrome, the shared save bar.
- [x] One document library (ADR 0009): one list of PDFs read as a document or a letter; a skill has a place per document it writes, with its files and an upload. To do: the check by hand in Chrome.
- [x] Library kinds found by the app and text material (ADR 0009): a PDF is read as a document or a letter by itself; text from paste, .txt, .md or any PDF is a skill's material, sent with About me. Later: DOCX.
- [ ] "Suggest a skill": one request, answer limited to the user's skill IDs; eval on synthetic profiles and postings.
- [ ] Full export and deletion of the profile, library, skills and settings (never the key). Export and import done (stage PR); to do: full deletion.

## CV — Tailored CV (ADR 0003)

- [ ] Pick the base CV among the skill's files by skill overlap; ask the model only without a clear winner; the user can change it. Done: `pickBaseCv` scores skill and experience requirements by the share of their terms each CV holds (required 2, preferred 1) and returns a clear winner or the close CVs; the Side Panel takes the first of the close CVs and lets the user tailor another; to do: `cv-builder.select` for a tie.
- [ ] `cv` tailoring: compact base CV + job extraction + skill instruction → operations applied with `applyCvPatch`; repeated parts first for the prompt cache. Done: `cv-builder.tailor` 0.2.0 (`tailorCv`) with About me as facts, one repair when the patch rejects an operation, a length rule per block and the length change reported, not rejected; runs from the Side Panel after the analysis (`writeCv`, default effort as in the eval), skipped when the job is not a fit and the skill stops then; the CV is shown read-only with its base file and length change. A failed tailoring fails the whole run; the analysis stages stay cached.
- [x] Fixed-fact check against the base (sections, employers, titles, dates, education, certificates, languages) blocks export: `fixedFactViolations` also checks the name and contact lines; the side panel turns off the download and lists what changed.
- [ ] Review: diff against the base CV, edit per block, export with the file name rule of the instruction. Done: `cvChanges` marks changed, added and moved blocks in the side panel preview (the base block on hover) and counts removed ones; "Download PDF" renders the CV in the base design as `<base file> - <company>.pdf`; the whole CV is shown without its own scroll, and the user edits any part of it in place before the download, the name, header lines and headings included (`CvDraft` in `cv-builder`: edit, use original, delete, add a line below; markup from `runsToMarkup` / `markupToRuns`), the edits are kept per tab while the panel is open, and only facts the tailoring changed block the download (2026-12-17). To do: the check by hand in Chrome; the file name rule of the instruction.
- [ ] Evals on synthetic CVs and postings. Done: `tailoring.eval.ts` on three scenarios (fixed facts, unsupported skills, skills in the headline and first section, first bullets, banned words, length). Results (2026-12-16, `claude-haiku-5-5`): tailor 0.1.0 kept every fixed fact and claimed nothing unsupported, but CVs grew by 9-28% and an older entry kept an unrelated first bullet; tailor 0.2.0 met every check in three runs out of three, length -2% to +3%, one request each. Output tokens grew with 0.2.0 (up to 3.2k for 5 operations, 14 s); watch them as CVs get longer.
- [ ] Recommended rules (ADR 0007): only security rules locked; "keep the facts", "only what my CV and About me support" and "keep the length" per skill, on by default; the instruction overrides the tailoring defaults (the headline names the job title when asked); with "keep the facts" off, entries and fixed sections can change and differences are marked instead of blocking export. Done: ADR 0007; `cv-builder.tailor` 0.3.0 builds its prompt from the skill's `rules`; the skill editor switches them; the panel marks changed facts when the facts are open; the eval scenario `backend-exact-headline`. To do: run the tailoring eval with 0.3.0 and record the result.
- [ ] Property tests for the PDF roundtrip with fast-check (dependency to approve).
- [ ] Known difference: the 4.5 pt indent of skill lines is not kept.

## PR — Profiles (ADR 0011)

Replaces stage P (ADR 0006). One short branch per step, each checked by hand in Chrome; the steps up to "New profile" change no prompt.

- [ ] Mockups on the canvas: Run with skill editing and delete, the skill's modes, the profile menu in the header, new profile (empty, preset, copy with ticks), setup steps, Background from links with section ticks.
- [ ] Skills on Run: create, edit and delete a skill from Run with the screen of the Skills tab; the Skills tab is removed (tabs Run, Profile, Library, Settings). Done (2026-12-20, branch `feat/skills-on-run`): "+ New skill" on Run, a bin by the pencil that asks in the row (`removeStoredSkill`), the skill screen as a view of Run ("‹ Run", `tabOf`). To do: the check by hand in Chrome.
- [ ] Full export and import of all data but the key, as a backup before the migrations (also closes the K item). Done (2026-12-20, branch `feat/data-backup`): Settings → Your data, Export to `sabiobra-backup-YYYY-MM-DD.json` with the stored records as they are, Import read by the app's own loaders and refused whole when any of the user's data in it cannot be read, a question in place with what it holds, keys it lacks removed, the key and the session kept (`utils/backup.ts`). To do: the check by hand in Chrome.
- [ ] Criteria in the skill: `Skill.criteria`; stored criteria copied into every skill with `analyze`; the criteria editor in the skill screen with "copy from a skill"; the criteria check cache keyed by the criteria. Fit evals keep their scores (the prompt does not change). Done (2026-12-20, branch `feat/skill-criteria`): `criteria` in `skillSchema` (default none), `moveStoredCriteria` on install or update and after an import, `CriteriaEditor` moved from Profile to the skill screen with "Copy from a skill…", the run checks the skill's criteria (`contextFor`), so the existing cache keys follow them. To do: the check by hand in Chrome.
- [ ] Profiles: an index (active ID, list) and data per profile; migration of everything into "Job search", tested on fixtures of every stored version; the profile menu in the header; a run and the caches belong to their profile; `unlimitedStorage`. Done (2026-12-20, branch `feat/profiles`): the active profile keeps the keys every screen reads and the others wait as snapshots `profile.<id>` swapped on a switch (decided 2026-12-20 over keys per profile: no change to the 33 readers); the index `profiles` made on install or first open with "Job search" in place; a switch cut short is finished by the next one; not while a skill runs; tab results and the current job forgotten, the screens start afresh; Profile → Profiles to add an empty one, rename, switch and delete; the backup holds the active profile only. To do: the check by hand in Chrome.
- [ ] New profile: empty or a copy of ticked parts (Background, links, skills, library files, form card and instruction); a warning when copied skills use files not copied; profile export and import as a file (never the key). Done (2026-12-20, branch `feat/profile-copy`): Profile → Profiles → New profile, "Empty" or "Copy of …" with Background, Skills with their criteria, Library files, Form details and instruction ticked; the skills that start from files named when the library is not ticked; Export per profile to `sabiobra-profile-<name>-YYYY-MM-DD.json` and "Import a profile" as a new profile under a free name, read by the backup's checks (`utils/profile-copy.ts`). Links wait for the links step. To do: the check by hand in Chrome.
- [ ] Background from text and PDF: one structured request proposes facts, form fields and links with sources; accept each; PDF text by pdf.js in any layout; eval on synthetic inputs with a planted instruction. Done in part (2026-12-20, branch `feat/background-from-files`): "Read with the model" for a pasted text and a PDF from "Add from file" (`readPdfText`, any layout, 5 MB) go to the existing fact extraction, each fact ticked by the user; the prompt is unchanged, so its eval stands. Form fields and links are proposed in their own steps, where they have a place to go. To do: the check by hand in Chrome.
- [ ] Links: the profile's link list; GitHub through `api.github.com` by code; a site on its exact origin with its own links listed, up to 10 sections ticked, text extracted by code, a page without text reported; "Add to Background from this page" on the open tab; fixtures of synthetic sites, no real site in tests. Done (2026-12-20, branch `feat/background-links`): Background → "From this page" (the open tab as a skill reads it) and "From a link": GitHub (`utils/github-profile.ts`, no site access needed: the API allows any origin) or an https site (`utils/site-pages.ts`: access to the origin with and without www asked in the click, the first page read without cookies, its same-site links offered, at most 10 pages, a model request per page with text, access not given before removed at any end). The page's address is offered for the form details' links (the profile's links, `utils/profile-links.ts`). Eval fixture `extract-site-page.json` with a planted instruction. To do: the check by hand in Chrome; the eval on the host.
- [ ] Setup steps and presets: start → Background → links → form fields → documents → skills; presets Job search (current skills and criteria templates) and General first. Done (2026-12-20, branch `feat/profile-setup`): New profile starts from a preset (Job search: the shipped skills; General: one free skill "Ask about this page" that reads the page), empty, or a copy, and the panel switches to it; Profile shows a setup wizard alone, one step at a time with what it fills in and why: Background, Links, Autofill data (optional), Documents (optional), Skills; Save and continue, Skip, Back; it opens at the step left, or the first not done. "Fill in later" leaves the usual Profile with a line "Setup paused: N steps left · Continue · ×"; × or Finish hide it for good (`profile.setupState` with `paused` and `step`, kept per profile; older profiles never show it). Skills are seeded on install only, so an update leaves an empty profile empty. Form fields proposed by the model wait for the own-fields step. To do: the check by hand in Chrome.
- [ ] Last context: subject line, extraction, URL and time per profile in `chrome.storage.local`, replacing the session-only current job; shown with its age, cleared by the user; used by Document, Free and Autofill. Done (2026-12-20, branch `feat/last-context`): the current job moved to `profile.lastContext` in local storage, a profile data key (each profile its own, swapped on switch, never copied or exported), with `savedAt` and the whole result and edits (the user chose it) but no page text; the job line shows its age; a saved context cannot pick another CV file without reading the page again. Document and Free use it when built (stage G). To do: the check by hand in Chrome.
- [ ] Own form fields per profile (label, value, sensitivity note), inserted by code; "Suggest fields from Background" by the model, accepted one by one.

## G — General skills (ADR 0011)

- [ ] `Skill.modes` instead of `capabilities` (Analysis, Match, Document, Free), a chain in a fixed order; stored skills migrated (`analyze` → Match, `cv` and `cover-letter` → Document, `text` → Document as text).
- [ ] General Analysis and Match prompts; the job specifics move into the Job search preset's skill instructions and criteria templates; the subject line "what · who" from the extraction (ADR 0006 decision 7). Gate: the extraction and fit evals of jobs keep their recorded scores; fixtures for two more presets.
- [ ] Document: format (PDF or text); tailor a library file (the `cv` and letter engines with fixed-fact checks) or write a new one from Background (a neutral CV style, as `NEUTRAL_LETTER_STYLE` for letters); kinds such as artist statement, bio, motivation letter.
- [ ] Free: the instruction on the page or last context, Background and materials; a text answer with cited facts checked by code; the preset "General" with "Ask about this page"; evals on synthetic pages of several kinds with a planted instruction.
- [ ] Presets: Artist open calls, Grants and fellowships, University and PhD admissions, Freelance proposals, Conference talks, Team finder; each with synthetic fixtures and evals before it ships.

## T — Letter and texts

- [ ] `cover-letter`: text for copying and a PDF in the base letter's design; the user edits the letter in place with the CV line editor before the download, placeholders for missing motivation included. Done (2026-12-17, branch `feat/cover-letter`): `writeLetter` in `text-writer` (prompt `text-writer.letter` 0.1.0, `{ paragraphs, factIds }`, the sample's header kept by code, its body sent as the voice to follow, today's date, the length of the sample under "keep the length", one repair) and `LetterDraft` (edit the name, a header line or a paragraph, use original, delete, add below); the side panel writes it after the CV from the skill's first sample letter with cache, usage and "stop when not a fit", shows it on the preview card with the shared line editor, "Download PDF" in the sample's design, "Copy the text", "Based on" facts and a note on placeholders, which never block (decided 2026-12-17); `letter.eval.ts` on three scenarios in `tests/fixtures/letters` (length against the sample, mentioned and unsupported terms, terms carried over from the sample, sign-off, banned words, placeholders, contacts). Then (2026-12-17): the motivation rule under "only what my CV and About me support" for the letter and `text` (`text-writer.write` 0.2.0); a sample letter that is a text (`letterTextId`) or none, with the header from the form card, the name signed by code and `NEUTRAL_LETTER_STYLE`; two more eval scenarios. "Read the page" (`readPage`, on by default for letter skills): page blocks for the letter and texts, `pageQuotes` checked by code, "From the page — check:" in the panel, an eval scenario with a planted instruction. To do: the check by hand in Chrome; the eval run on the host; another sample letter chosen in the result; the base CV as facts when the skill also writes a CV.
- [ ] `text`: email, recruiter message, answer to an application question; length limit; copy. Done (2026-12-17, branch `feat/recruiter-text`): package `text-writer` with `writeText` (prompt `text-writer.write` 0.1.0, `{ text, factIds }`, cited facts checked, a 2,000-character bound, `[[…]]` placeholders instead of invented data, one repair); the side panel runs it after the analysis with cache, usage and "stop when not a fit", and shows an editable field that grows with the text, the character count, a lime Copy, "Based on" facts and a non-blocking placeholder note. To do: the check by hand in Chrome; the eval run on the host; hand-off of an answer to Autofill (stage F).
- [ ] Later, with answers to application questions: the page in the text step for page details such as the contact person and the question itself, answered with `pageQuotes` (block ID and quote) that code checks against the capture, and a "From the page — check" line in the panel. Until then the text sees only the job extraction, and the user fills `[[recruiter's name]]` by hand (decided 2026-12-17).
- [ ] Evals on synthetic profiles and postings. Done: `text.eval.ts` on three scenarios in `tests/fixtures/texts` (recruiter message, an email with a missing name and link, a short application answer): length within the instruction, mentioned and unsupported terms, banned words, placeholders, contacts not in the facts, cited facts. To do: run it and record the result.

## F — Autofill

Branch `feat/autofill`; the review screen is variant A of the canvas page "Autofill" (ADR 0010).

- [x] `form.inspect` of the top document: visible, enabled fields, opaque IDs, no values read (only whether one is there); denylisted fields marked (`inspectForm`).
- [x] Dictionary + HTML attribute mapping to form card keys, without the model (`planFill`).
- [x] Policy Engine: one-time approval bound to tab, frame, document, origin and revision (`FillApprovals`).
- [x] `form.apply`: revalidate every field first, then native setter + events, then verify; no overwrite of a value without the user's choice (`fillForm`).
- [ ] Review screen in the side panel: "Fill form" under the skills, groups Ready / Check before filling / Already filled / For you, values edited in place, "Fill N fields", the result per field, "The form changed".
- [x] Instruction for forms in Settings → Profile with its default text; best-guess answers by the model to every field the form card leaves empty, checked by code; the options of custom selects read with the form; the denylist narrowed to passwords, one-time codes, payment data and ID numbers (ADR 0010). The form page is not sent yet, and there is no form eval yet.
- [x] Rewrite an answer from a note, with "Use previous" and "Also add to background" (the model words the note's fact as one Background line); also gives an answer to a free-text field left to the user.
- [x] The current job across pages (session storage, a line under the header); the form applies to it, and "Tailor a CV" in the CV row runs a CV skill's CV step for it.
- [ ] Own Autofill fields in the form card (a schema change).
- [ ] Open Shadow DOM and same-origin frames; cross-origin frames after a per-origin `chrome.permissions.request`, granted origins with revoke in the settings.
- [ ] Hand-off from a `text` answer to a free-text field; best-effort Undo.
- [ ] Consider answer presets to choose from in the settings, such as "fill everything possible" (best guesses ticked, today's default), "only what I am sure of" (the form card, Background and the instruction; no guesses), and "suggest, tick nothing". To decide: what each preset ticks, whether it can be switched per form in the review, and how it sits with the instruction for forms (ADR 0010).
- [ ] Form fixtures: plain HTML, React, Vue, Angular, open Shadow DOM, same-origin and cross-origin iframes; a reference site matrix of at least 5 ATS types after a terms-of-use check.

Exit: 0 writes without approval, 0 Submits, 0 fills in frames without a grant; mapping precision and coverage measured against `PROJECT.md` §15.2.

## H — Hardening

- [ ] Storage of jobs and drafts in Dexie; task state with `interrupted` on restart; RPC validation (sender, tab, frame, document, type allowlist, size limit).
- [ ] E2E with Playwright: job → skill → CV → letter → form.
- [ ] Adversarial fixtures: prompt injection in postings and form labels, hostile skill instructions; verify that checks and approvals hold.
- [ ] Evals on the full dataset with the recommended model; publish results and cost per job.
- [ ] Installation guide, limitations, changelog, Chrome Web Store privacy disclosure.
- [ ] Internal pilot on the reference site matrix.

Exit: all acceptance criteria and the Definition of Done are met.

## Open questions

Each is decided in an ADR before work on it starts.

- **Beyond applications (stage G).** Decided in ADR 0011: the Free mode of a skill, in every profile.

- **Cheaper models.** Compare other providers on the extraction and fit evals through the OpenAI-compatible adapter; offer one in the extension only if it holds the scores at a lower cost per job.
- **Paid tier.** A server with accounts, billing and a server-side key, so users need no API key of their own. Needs its own ADR (privacy policy, data processing) and lives in a separate private repository.
