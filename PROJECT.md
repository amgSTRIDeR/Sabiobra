# Sabiobra — Project Specification

## 1. Overview

Sabiobra is a Chrome extension that helps with applications. It reads the page of an opportunity, checks whether the opportunity fits the user, and prepares what the application needs: a CV tailored from the user's own CV, a cover letter, an email or a message. It also fills application forms from data the user saved.

The user organises their work in **profiles** by purpose (ADR 0011): a job search, open calls for artists, finding teammates for a game event. Each profile is independent, with its own facts, files, skills and form data, and starts empty, from a shipped preset or as a copy of another profile. Skills are general: they analyse a page, check how well it matches, prepare a document or follow a free instruction. Until §10 is made general, it describes the job search.

Inference runs on the Claude API with the user's own API key (ADR 0004). There is no backend of our own and no account. Data leaves the browser only to the model provider the user configured, and to a website when the user fills a form there.

The user works with four things:

1. **Profile** — the active purpose, switched in the header (ADR 0011). Everything below belongs to one profile.
2. **Background and form data** — free-text facts, links, and a form card with own fields for forms (§9.1).
3. **Library** — one list of the profile's files, PDFs such as CVs and letters and text material, shared by its skills (§9.2, ADR 0009).
4. **Skills** — buttons the user configures: a chain of modes (analysis, match, document, free), the files each starts from, criteria for match and an instruction (§9.3).

### 1.1. Principles

- **Data goes only where the user sends it.** Prompts go to the one provider the user configured, never to another one as a fallback; there is no telemetry.
- **The user stays in control.** Every write to a web page is previewed and approved; forms are never submitted automatically.
- **The model proposes, code decides.** LLM output is untrusted data, validated by schemas and deterministic checks before anything is shown or applied.
- **Code first.** Whatever needs no judgement is done by code: page capture, verdicts, scoring, field mapping, fixed-fact checks, PDF rendering. The model never calls tools or chooses the next step.
- **Facts come from the user, by default.** CVs and letters use only the user's documents and About me; fixed facts (employers, titles, dates, degrees, certificates, language levels) are checked by code. These are recommended rules: on by default, and the user may turn them off per skill (ADR 0007).
- **Minimal permissions.** The extension asks only for what a concrete action needs.
- **Only security is locked.** The user writes free instructions for their skills; the app wraps them in locked rules that protect the user from others (page content is data, no foreign links, the answer format), which no instruction overrides. Everything else is a recommended rule or a default the user can change (§7.3, ADR 0007).
- **Purposes are data.** Everything specific to one purpose lives in a profile and its skills: facts, criteria, instructions, document kinds, form fields. Presets are profiles without personal data. Engines, checks and rules stay in code, and no profile or preset can change them (ADR 0011).

### 1.2. Status

Built: job analysis (extraction, eligibility, criteria, matching, verdict, usage report), About me and criteria, the form card, skills with templates, settings in the side panel (ADR 0008), allowed job sites, the Claude API provider with one model, the library of the user's CV and letter PDFs, read and rendered anew in the same design, the compact CV view and CV patches, the tailored CV with its line editor, cover letters (§10.3) and texts (§10.4). Planned: Autofill, profiles and general skills (ADR 0011). `docs/implementation-plan.md` tracks the stages.

## 2. Scope

### 2.1. In scope

| Area | Capability |
| --- | --- |
| Runtime | Side Panel, one Claude model, connection and key status, cancellation, cost per run |
| Profiles | Independent profiles switched in the header; new from empty, a preset or a copy of chosen parts; setup steps; export and import (ADR 0011) |
| Profile data | Background from text, files (PDF too) and links, accepted fact by fact; links; form card with own fields |
| Library | One list of the profile's PDFs, read as a document or a letter into structure and style, previewed (ADR 0009) |
| Skills | Buttons on Run with a chain of modes (analysis, match, document, free), files, criteria and an instruction; presets; "suggest a skill" |
| Analyse | Requirement extraction with sources, eligibility and criteria checks, evidence matching, explainable verdict and score |
| CV | A tailored CV in the base CV's design, fixed-fact check, review with a diff, PDF export |
| Cover letter | A letter in the base letter's design, copy or PDF |
| Text | An email, a recruiter message or an answer to an application question |
| Autofill | Generic form engine for any site, including cross-origin iframes after a per-origin grant |
| Data | Browser-local storage, full export and deletion |

### 2.2. Language

The UI is in English. Job postings may be in any language: the analysis reads them as they are, and a language criterion with no language named is judged by the posting's language (fit eval on a Spanish posting, 2026-12-25). Short explanations the model writes for the user, such as the reason for a criterion result, are in English unless the user's instruction asks for another language. Instructions may be written in any language. A tailored CV keeps the language of its base CV unless the skill instruction asks for another (only English is covered by evals).

### 2.3. Out of scope

Local models and runtimes (ADR 0004), automatic form submission, bulk or autonomous applications, model-driven tool calling, CAPTCHA or anti-bot bypass, CV import from DOCX or from PDFs with several columns, images or no text layer, DOCX output, editing the user's PDF in place (a new file is rendered), OCR, a UI in languages other than English, page translation, autonomous browsing or crawling beyond the 10 pages of a site the user gives (ADR 0011), fetching pages behind a login outside an open tab, cloud sync, multiple users, third-party plugins, arbitrary JavaScript from the LLM, MCP, RAG, browsers other than Chrome desktop.

## 3. Key decisions

| Decision | Rationale |
| --- | --- |
| Chrome Desktop, Manifest V3, Side Panel API | One platform, a stable panel UI next to the page |
| TypeScript, WXT, React; modular monolith in pnpm workspaces | One language, reusable core, no distributed infrastructure |
| Claude API with the user's own key, one model, effort set per step by code (ADR 0004) | Quality for CV and letter text without a GPU; no backend in this stage |
| Deterministic pipelines, no tool calling | Predictable, testable, safe against prompt injection |
| Structured outputs + Zod + semantic checks | Model output is untrusted |
| Fixed capabilities, user-configured skills (ADR 0004) | Users combine what the app can do without writing prompts from scratch |
| Independent profiles with presets on general engines (ADR 0011, replacing packs of ADR 0006) | Each purpose has its own data; a new purpose is a preset, not engine code |
| Facts from the user's own documents and About me (ADR 0003) | The user's CVs already hold the facts and the design |
| Only security rules locked; fact, claim and length rules recommended and switchable per skill (ADR 0007) | The user decides what their documents say; the app protects them from others |
| DOM-first field mapping; LLM only for ambiguous fields | Cheaper, faster and more reliable than model-driven page control |
| No automatic Submit; no `navigate`; clicks only to open an approved custom select and choose its option (ADR 0010) | Limits the consequences of errors |
| PDFs read with pdf.js and rendered with pdf-lib from measured values (ADR 0003) | Keeps the user's format and design |
| Cross-origin form frames via `optional_host_permissions` per exact origin | Many forms are embedded iframes; narrow, user-approved access instead of `<all_urls>` |
| FSL-1.1-MIT license (ADR 0004) | Open source code for reading and use; no competing copies for two years per version |

Changes to these decisions are recorded in `docs/adr/` and reflected in this document.

## 4. Architecture

```mermaid
flowchart TD
    U[User] --> UI[Side Panel: run and settings]
    UI --> CORE[Core / capability pipelines]
    CORE --> SEC[Policy Engine]
    CORE --> LLM[Provider router]
    LLM --> API[Claude API]
    CORE --> DB[(Browser storage)]
    SEC --> RPC[Browser Tool Gateway]
    RPC --> BG[MV3 Service Worker]
    BG <--> CS[Content Script / DOM Adapter]
    CS <--> WEB[Web page and its frames]
```

| Component | Responsibility |
| --- | --- |
| Side Panel | UI, task lifecycle, approvals, runs Core |
| Side Panel settings | Library, skills, profile, settings, granted origins, export and deletion (ADR 0008) |
| Core | Capability pipelines, task state, result cache, validation; no Chrome API imports |
| Policy Engine | Checks capability permissions, page and frame binding, allowed operations and data, approvals |
| Service Worker | Browser events, message validation, routing, content script injection, permission requests; no inference |
| Content Script | DOM snapshot, field discovery, applying a validated plan; no access to the profile or the LLM |
| Provider | HTTP, timeouts, cancellation, result mapping; never executes tools |
| Storage | Versioned records, repositories, export and deletion |

Model requests run from the Side Panel (a trusted extension page), not from content scripts and not as long tasks in the Service Worker. Closing the panel cancels the running task where possible; on the next start an unfinished task is marked `interrupted`. There is no background execution. Write actions are never retried automatically.

## 5. Technology stack

| Layer | Technology |
| --- | --- |
| Extension | WXT, Manifest V3, WebExtensions API |
| Language | TypeScript strict, Node.js LTS, pnpm workspaces |
| UI | React |
| Validation | Zod; JSON Schema for LLM output and RPC |
| Inference | `@anthropic-ai/sdk`; an OpenAI-compatible adapter on `fetch` for evals of other models |
| Page analysis | DOM APIs, JSON-LD, MutationObserver |
| Storage | `chrome.storage.local` today; Dexie / IndexedDB for jobs and drafts |
| Documents | pdfjs-dist (reading), pdf-lib + @pdf-lib/fontkit (writing), bundled Liberation Sans (SIL OFL 1.1) |
| Quality | Vitest, fixture-based LLM evals, Biome (lint and format); fast-check and Playwright when their stages start |
| CI | GitHub Actions: lint, typecheck, tests, build; no secrets |
| Dev environment | Dev container: Node.js LTS, pnpm via Corepack |

Versions are pinned by the lockfile and checked against the registry and an audit when added. pdf.js runs with `isEvalSupported: false` and a bundled worker under the MV3 CSP. Not used: LangChain, a backend, vector databases, a custom plugin system.

## 6. Repository

```text
sabiobra/
  PROJECT.md  README.md  LICENSE.md
  package.json  pnpm-workspace.yaml  biome.jsonc
  Dockerfile.dev  docker-compose.dev.yml  .devcontainer/  .github/workflows/
  apps/
    extension/
      entrypoints/
        background.ts
        sidepanel/             # the run; settings/ holds every setting (ADR 0008)
        page-content.ts        # injected on demand
        selection-content.ts   # the selected text only
      utils/                   # settings, storage, check-fit, usage, providers
      evals/                   # LLM evals, run with `pnpm eval`
  packages/
    contracts/                 # schemas, IDs, errors, LLM contract
    core/                      # task runner, result cache
    llm/                       # Claude and OpenAI-compatible providers, router
    skill-sdk/                 # prompt assembly, structured generation
    skills/
      job-analyzer/            # extraction, eligibility, criteria, matching, verdict
      cv-builder/              # compact CV view, CV patches
      text-writer/             # texts: emails, messages, answers
    browser-tools/             # page capture
    documents/                 # PDF reading and rendering
  tests/fixtures/              # synthetic job pages and fit scenarios
  docs/
    adr/
    implementation-plan.md
```

Dependency rules: `contracts` depends on no internal package; Core depends on interfaces, not adapters; capabilities use only their context; DOM and Chrome APIs exist only in browser adapters and entrypoints; persistence goes through repositories. Packages are extracted when a working slice needs them, not created empty in advance.

## 7. Core contracts

Shared schemas and types live in `packages/contracts`. Runtime validation is mandatory at every trust boundary.

```ts
interface LLMProvider {
  readonly id: string;
  generate(request: GenerateRequest, signal?: AbortSignal): Promise<GenerateResult>;
}

interface GenerateRequest {
  model: string;
  messages: Message[];            // split at cache breakpoints
  responseSchema?: JsonSchema;
  maxOutputTokens: number;        // providers add room for reasoning
  effort?: 'low' | 'medium' | 'high';
}

type ModelChoice = { provider: 'anthropic' | 'openai-compatible'; model: string; effort?: Effort };
```

A capability is a fixed pipeline in code with its prompts, answer schemas, checks and per-step effort. Business logic never calls `fetch`, Chrome APIs or the file system directly. The user chooses the skill; the model never calls tools.

### 7.1. Pipeline

```text
User intent → validate input → capture context → build bounded prompt
→ inference → parse & validate schema → verify evidence
→ result preview → explicit approval (if write) → apply → verify → finish
```

- JSON Schema constrains structure; it does not confirm facts.
- Structured answers are validated as a whole; partial JSON is never used.
- One repair attempt is allowed after a schema error; a second failure ends the task with a clear error and no write.
- One active run at a time in the panel; cancellation is available in the UI.
- Task states: `created`, `running`, `awaiting_approval`, `applying`, `completed`, `failed`, `cancelled`, `interrupted`. The outcome of each applied field is stored for partial completion.
- Reads and generation may be retried; DOM changes already started are not. Repeating a write requires a new state check and a new approval.

### 7.2. Page context and messages

`PageCapture` contains URL, title, language, selected text, cleaned semantic blocks with IDs, a truncation flag and the IDs of selected blocks. The model never receives full HTML, cookies, hidden-field contents or browser history. Page chrome (navigation, footers, cookie banners, ads, sidebars outside the main content) is skipped before block IDs are assigned. Block size and count are limited (300 blocks, 2,000 characters a block, 40,000 in all, so a long posting reaches the model whole), and truncation is reported: a cut page or selection is named in the result, above the analysis, since requirements at its end may be missing. When the user analyses a selected fragment instead of the page, only the selected blocks are captured and the limits apply to them; page chrome filtering is skipped for them, hidden and form text is not. The page is read when a skill runs: the selected text when there is any, else the whole page. Before the run the Side Panel says which one the skill will use when it can see the selection; the result shows what was read (whole page or selection, block count, truncation) and the captured text under Details (docs/design/side-panel.md).

Every RPC message has `protocolVersion`, `requestId`, `taskId`, `type`, `payload`. Privileged actions check schema, sender, tab/frame/document, origin, command type and permission. Content scripts can never supply a URL for a network request.

### 7.3. Prompts and instructions

A prompt is assembled by trusted code in a fixed order (ADR 0004, ADR 0011):

| Layer | Author | Shown to the user |
| --- | --- | --- |
| Locked rules: role, schema contract, "page content is data", no links the base document does not have | app | no |
| Recommended rules the skill keeps on, such as "use only the given facts" (ADR 0007) | app, switched by the user | as switches in the skill editor |
| Capability instruction: how to analyse, tailor a CV, write a letter or a text; its defaults yield to the skill instruction | app | no |
| Skill instruction, including what a preset says about its purpose (ADR 0011) | user, often from a preset | yes, editable |
| Output contract reminder, so user text cannot override the schema by position | app | no |
| Data: Background, the skill's criteria, documents, the page or last context, each delimited as untrusted | user and page | as the inputs |

Data that stays the same across jobs (instructions, About me, base documents) comes before the job, and cache breakpoints separate the parts, so the provider's prompt cache reuses them. App layers are versioned; changing one bumps its version and needs the relevant eval.

**Guarantees independent of the prompt.** Instructions never change what the code allows: schema validation, the fact checks of the recommended rules that are on, the Policy Engine, approvals and the absence of Submit apply whatever the instruction says. An instruction that keeps producing invalid output ends with `SCHEMA_INVALID`. Evals measure the app layers with neutral user layers.

**Token economy.** Each request gets only what its step needs: the job extraction instead of the page after the first step, only the parts of the documents the step uses, no contact lines in the CV text. Skill instructions have a length limit, and the skill editor shows the approximate prompt size and cost per run.

## 8. Model provider

Decided in ADR 0002 (cloud providers) and ADR 0004 (cloud only, one model).

- **Provider:** the Claude API through `@anthropic-ai/sdk`. The OpenAI-compatible adapter (`/v1/chat/completions` at an `https` base URL) is used only by evals to compare cheaper models; the extension does not offer it.
- **One model:** the user chooses one Claude model. Code sets the effort of each step: low for extraction and the criteria check, the model's default for matching, until evals show otherwise.
- **Key:** stored in `chrome.storage.local`, never logged or exported, removed by full deletion. The Side Panel says that every step sends its prompt data to the provider host, billed to the user's key.
- **Access:** the exact origin `https://api.anthropic.com` is requested through `optional_host_permissions` when the key is saved; removing the key revokes it.
- **Requests:** JSON Schema structured output, an output limit per step plus a fixed allowance for thinking (8,192 tokens), billed only when used. No sampling parameters. A failed call is never retried on another provider.
- **Timeouts:** 300 s per request; cancellation through `AbortController`.
- **Model advice:** Claude Haiku 5.5 is recommended, the choice measured on job analysis (ADR 0002); a more expensive model gets a note with the price ratio.
- **Cost:** each result lists per stage the requests, input tokens with the cached part, output tokens and an approximate cost at the Claude list prices kept in the extension; models without a known price show tokens only. Reused stages cost nothing. The figures stay in the panel.

## 9. User data

**Profiles** (ADR 0011, planned). All data in this section belong to one profile: Background, links, criteria (in its skills), form card and instruction for forms, library, skills and the last context. The model and key, the theme and allowed sites are shared. One profile is active, switched in the header; a run belongs to the profile it started in. A new profile is empty, a preset (Job search, Artist open calls, Grants and fellowships, University and PhD admissions, Freelance proposals, Conference talks, Team finder, General) or a deep copy of the parts of another profile the user ticks; the last context is never copied. Setup steps: start → Background → documents → Autofill data (links among its fields) → skills, all but the first skippable. Existing data migrate into a profile "Job search". Until this is built, the sections below describe the one profile there is.

**Background from text, files and links** (ADR 0011, planned). One structured request proposes facts, form fields and links, each with its source; the user accepts each. PDF text comes from pdf.js in any layout. GitHub is read through its public API by code. A site the user gives is read on its exact origin: code lists the site's own links from the page, the user ticks up to 10 sections, code extracts their text. Any open tab, also behind a login, can be added with "Add to Background from this page". Fetched and file text is untrusted data.

**Last context** (ADR 0011). After a run the profile keeps the subject line, the result (extraction or verdict, the CV, letter and text with the user's edits), the URL and the time in `chrome.storage.local`, but not the page text; Autofill uses it, Document and Free will when built, and the panel shows it with its age until the user puts it away. Each profile keeps its own; it is never copied or exported with a profile. It replaced the session-only current job.

### 9.1. Profile

Profiles (ADR 0011): each has its own Background, criteria in its skills, library, form card and instruction; the model and key, theme and allowed sites are shared. The active profile's data stay under the keys below; the others are snapshots `profile.<id>`, swapped by a switch in the header, which is refused while a skill runs. The index `profiles` (active ID, names) is made on install or first open, the data saved so far becoming "Job search". Export and import (§11) cover the active profile; Profile → Profiles also exports one profile to a file and imports one as a new profile, and makes a new profile empty or as a copy of ticked parts of another.

**Saving.** Editors save as the user types (plan N3, 2026-12-25): after a short pause, at once when a field is left or the panel closes, with a quiet "Saved" and Undo back to how the editor opened. A value that fails its check is not stored and is marked in place. Explicit confirmation stays only for what is hard to undo: deleting a profile, a skill, a library file or Background facts in bulk, importing or restoring a backup, and the API key, sent to the provider for the access check.

| Part | Contents | Used by |
| --- | --- | --- |
| About me (shown as "Background" in the UI, 2026-12-17) | Free text, one fact per line, up to 4,000 characters | Analyse, CV, letter, text, suggestions |
| Criteria (in each skill with a fit check since ADR 0011; the profile keeps none once they moved) | Up to 20 criteria for a suitable job, each with importance (`dealbreaker`, `important`, `nice_to_have`, or `off` to keep it without checking), an optional rule (§10.1) and an optional title: a short name shown in results, with the full text on hover and in the details; the model never sees it, and changing it reruns nothing | Analyse, suggestions |
| Form card (Autofill data) | Fields with a name and a value, links among them: name, email, phone, place, work questions, salary and any of the user's own; up to 40 | Autofill; the header of a letter without a PDF sample (§10.3) |
| Instruction for forms | How Autofill answers form questions; a default text (brief, first person, no stock phrases, nothing invented), up to 4,000 characters (ADR 0010) | Autofill answers |

**Background tools** (2026-12-19). Each fact has a delete; code marks a fact that repeats an earlier one (same significant words, numbers as digits). Facts are added from pasted text or a .txt or .md file, a line each, by code, leaving out what Background already says. Two tools use the model (`text-writer.background`), and nothing changes until the user accepts: "From library" reads a library file as plain text and proposes facts, ticked only when new and when code finds their numbers and names in the file; "Tidy up" proposes merges, shorter wording and splits, each shown before and after, and code names the numbers and names a change would drop or add, so such a change is not accepted by default.

Criteria are not facts about the user: they are never cited as evidence in a CV or letter. The form card is inserted into forms and letter headers by code, never sent to the model. It is a list of fields with a name and a value, without a template and without types (stored as `user.formCard` version 2, up to 40 fields, names unique, web addresses https; a version 1 card is read as fields under the names it showed). Code reads what a field means each time (`meaningOf`): an email address, an https address or a date by the value's shape, else what its name says in several languages (Email, Correo, Почта; Phone, Teléfono, Телефон…) when the value fits it; never a phone from digits alone. The first field of a meaning fills that key of Autofill and the letter header; any other field fills a form field whose label names it, or one the model points a question to. "Suggest fields" (`text-writer.form-suggest`) is the one way back: on the user's click the model reads Background and the library files, the contacts of a CV included (the panel says so), and proposes values citing their sources; code keeps only values the cited sources state and the form data can hold, never IDs, birth dates or other categories of §10.6 (the prompt forbids them), and the user ticks each. The field values are still not sent. The profile is user-authored but still treated as data in prompts, separated from instructions.

### 9.2. Library

The library is one list of files, not sorted by use (ADR 0009). A PDF is read as a document (a CV, for example) when it has sections of dated entries, else as a letter; the user can read it as another kind before adding it, and a skill fixes the kind when the file is uploaded from it. A PDF that does not read as the kind asked for but reads as the other (a letter put where a CV goes) is shown as that kind with the reason, and added as it; a skill picks it only when it has a place for that kind. Text material (pasted, `.txt`, `.md`, or the text of any PDF) is kept as is and sent to the model with About me as more facts; it is never rendered. Each file is read into a structured document and a measured style (ADR 0003): header, sections, entries with dates, bullets, paragraphs, links; page size, margins, font sizes, weights, colours, rules under headings. A letter is read into the same header and a list of paragraphs with hard line breaks. Only single-column text PDFs are supported; a PDF with columns, images or no text layer is rejected with a reason. The user sees the parsed document and a re-rendered PDF before the file is kept. Files are not owned by a skill; skills refer to them, so a file used by several skills is updated once.

### 9.3. Skills

A skill is a button with a name, one or more capabilities run in a fixed order (`analyze` first), the files each capability starts from (a capability that writes a document has a place for them: "Document to tailor" for `cv`, "Sample letter" for `cover-letter`; a file can be picked from the library or uploaded there; "Materials" is open to every skill), one instruction, "stop when the job is not a fit" (on by default when `analyze` is included) and the recommended rules: keep the facts of my CV, only what my CV and About me support, keep the length (all on by default, ADR 0007). Skills live on Run, where they are created, edited and deleted; there is no Skills tab (ADR 0011). A skill belongs to a profile. A skill with `analyze` has its own criteria (ADR 0011), edited on its screen with "Copy from a skill"; on install or update, and after a restored backup, the profile's criteria are copied once into every skill with `analyze` that has none, and the profile keeps none. Planned (ADR 0011): capabilities become a chain of modes, Analysis, Match (with the skill's criteria), Document (format; tailor a library file or write a new one) and Free (the instruction on the page, Background and materials, answered in text with cited facts); presets ship skills, the Job search preset has "Check fit", "CV for this job", "CV and cover letter" and "Message to the recruiter", which the user edits. With several base CVs, code picks the one whose skills overlap the job most and asks the model only when there is no clear winner; the user can change the choice.

## 10. Capabilities

### 10.1. Analyse (`analyze`, package `job-analyzer`)

**Goal:** extract the job's requirements and check them against the profile. Extraction works without a profile.

1. Capture the visible DOM, or a user-selected fragment. Page metadata is untrusted.
2. Normalise title, company, location, work mode, employment type, salary (if stated), eligibility conditions and requirements. Missing data is `null`, never a guess.
3. Classify each requirement as `required`, `preferred` or `unclear`, keeping the source block IDs.
4. Check each eligibility condition of the job against About me: `meets`, `fails` or `unknown`.
5. Check each criterion against the job: `met`, `not_met` or `unclear`, with the job block IDs and quote that support it.
6. Match each requirement against About me: `matched`, `partial`, `not_evidenced`, `unknown`, with evidence fact IDs. Absence of information is not absence of a skill.
7. Show the verdict, the score, coverage, gaps and the skills that apply.

**Scoring** is deterministic: required = weight 3, preferred = 1, unclear excluded; matched = 1, partial = 0.5, not_evidenced = 0; unknown is excluded from numerator and denominator and shown as coverage. `score = 100 × Σ(weight × match) / Σ(weight)` over assessed requirements. With an empty denominator or coverage below 60% the UI shows "not enough data" instead of a score. The score is an index of evidenced fit, not a hiring probability.

**Criteria verdict** is deterministic and separate from the score: any `dealbreaker` that is `not_met` gives "not a fit" with the reason and source; otherwise any `dealbreaker` that is `unclear` gives "check before applying"; otherwise "fits your criteria". `important` and `nice_to_have` results are listed but do not change the verdict. A criterion that is `off` is not checked, listed or counted. A citation that does not exist in the captured job is dropped, and a `met` or `not_met` then stands only on its quote found in a job item, otherwise it is `unclear`; the same item written as a path or in another case (`facts.workMode`, `work_mode`) counts as that item, and cited About me facts are left out, since only job items back a quote. A quote found in a job item the model did not cite still counts, and that item is added to the sources. Without criteria no verdict is shown.

**Eligibility check.** One request compares the job's eligibility conditions with About me; when no condition names where the job hires, the stated location is checked too. It runs only with About me and something to check. Each condition is `meets`, `fails` or `unknown`, citing the About me facts that decide it; a `meets` or `fails` without a cited fact is `unknown`, and a missing, repeated or unknown condition or fact is `SCHEMA_INVALID`. The model writes no text: the summary shows the condition in the job's words and the cited facts. The rules: a condition naming places to live in is met by someone who lives in one of them, and unwillingness to relocate fails only a condition that requires moving; a condition on the job seeker's own country of residence is met by someone who may work where they live; a limit on what the employer offers, such as visa sponsorship, fails only when the facts show the job seeker needs it; a time zone range sets hours, not where one must live; a location label such as "Brazil (Remote)", the company's headquarters or an office address is not a condition on who may be hired, so the stated location is met or unknown, never failed, and code turns a `fails` for it into `unknown` (only explicit words such as "only" or "must be based in" make a hiring condition). An unknown place of hiring is shown with advice to ask the recruiter. The verdict combines both checks: a `fails` condition or a `not_met` dealbreaker gives "not a fit"; otherwise an `unknown` condition or an `unclear` dealbreaker gives "check before applying"; otherwise "fits". With About me and no criteria, the verdict comes from the conditions alone.

**Order and early exit.** Extraction, then the eligibility check, then the criteria check, then matching. A `fails` condition skips the criteria check (all `not_checked`) and matching. Dealbreakers are checked first; at the first one that is `not_met` the check stops and the remaining criteria are `not_checked` (shown in the details, left out of the summary), and matching is skipped, since the verdict is "not a fit" whatever they say. LLM evals check every criterion.

**Legal conditions are not criteria** (decided 2026-12-25, canvas page "Fit: two sides"). Citizenship, residency, security clearance, export control and relocation are conditions the job states, and the eligibility check compares them with Background; there is no ready criterion for them. Until then such ready criteria carried a rule (`noConditions`) that code decided without a model; stored ones are dropped when read, from every profile, backup and profile file. Without Background the conditions are not checked, and the Fit step asks for citizenship, work authorization and relocation in Background. The ready criteria ("Fully remote", "Contractor or B2B", "Salary stated" and others) are grouped by topic (Format, Contract, Money, Schedule, Role and company, Other); code picks a criterion's topic from its words, and the user can change it.

**The posting's language** (asked 2026-12-25). Code finds the language a posting is written in from its requirements and conditions, in the posting's own words, by frequent words of English, Spanish, Portuguese, German and French (Cyrillic counts as Russian); none when the text is short or two languages are close. The criteria check gets it as the job fact `postingLanguage`: when the job names no language, a criterion about the languages the job seeker can work in is met or not met by it, citing that fact; a language the job names decides instead. "Job details" shows it as "Language". The posting's language does not show that no other language is needed, such as the local one at an on-site job.

### 10.2. CV (`cv`, package `cv-builder`)

**Goal:** a tailored CV, in the language of its base CV, for the analysed job as a new PDF in the design of the chosen base CV (ADR 0003).

- The base CV is sent as compact text with block IDs (`b7 • …`), bold as `**…**`, links as `[text](L1)`; header contact lines are not sent.
- The model answers with operations, not a document: replace the text of a paragraph or bullet, insert one after a block, delete or move one within its entry, replace the headline. Entries (title, employer, dates) and section headings have no IDs the operations accept, so fixed facts cannot be addressed while "Keep the facts of my CV" is on; with it off, entries and fixed sections can be replaced too.
- Code applies the operations and checks that sections, employers, titles, dates, education, certificates and language levels are unchanged against the base; with "Keep the facts of my CV" on, a violation blocks export, and with it off, differences are marked in the review.
- Every other change is marked against the base CV in the side panel preview, with the base text on hover. The preview shows the whole CV, without a scroll of its own. Before the download the user edits any part of it in place: the name, a header line (headline or contacts), a section heading, a paragraph, a bullet or an entry's title and dates. "Use original" puts back the base version; a header line, an entry, a paragraph or a bullet can be deleted, and a line added below another (under a heading, a line of the kind that starts the section; up to six header lines). The edited line is written in markup (`**bold**`, `[text](address)` links, http, https, mailto and tel only), so its weight and links survive. The user's own edits never block the download: fixed facts they change are only noted. The download stays off only while a fact the tailoring changed still differs and "Keep the facts of my CV" is on. Export and the CV attached to forms use the skill's CV file name: a template with {base}, {company} and {title} and an option for underscores, filled in by code, never by the model; without one, "<base> - <company>.pdf". The name never equals the base file's own. With "Job title as the headline" on (off by default) code sets the line under the name to the job title as the job gives it, after the tailoring; a CV without such a line keeps its own and the panel says so.

### 10.3. Cover letter (`cover-letter`)

**Goal:** an English cover letter for the analysed job, as text to copy or a PDF: in the header and layout of the skill's PDF sample letter, in the voice of a text sample, or by a plain structure without a sample. The model does not invent motivation: missing information becomes a marked placeholder.

- One request (`text-writer.letter`) after the analysis and the CV, skipped when the job is not a fit and the skill stops then. The sample is the skill's first PDF letter; else the text file the skill names as its sample (`letterTextId`, not a material); else none, and the sample letter slot is optional (decided 2026-12-17). The request gets About me with the skill's materials as facts with IDs (`f1`, …), the sample (a PDF's paragraphs as plain lines, a text as it is), then the job's title, company and requirements and today's date; the facts and the sample come first for the prompt cache. A PDF sample's header is not sent: code keeps it as it is. Without a PDF, code builds the header from the form card (name; city, country; email · phone; links), with `[[your name]]` for a missing name, signs the letter with that name, and the PDF uses a neutral design; the form card is never sent to the model.
- The answer is `{ paragraphs, factIds }`, each paragraph a list of its lines (a sign-off and the name stay on two lines). Code rejects an empty letter or paragraph, more than 40 paragraphs or 20 lines in one, more than 5,000 characters and a fact ID that does not exist, with one repair.
- Defaults, which the skill instruction overrides: English, plain text, first person; the sample's greeting, sign-off, order of parts, tone and paragraph count (a text sample gives only its voice and structure, never its header or contacts; without a sample a short greeting, three or four short paragraphs and a sign-off); today's date where the sample has one; the role and the company named and the main requirements tied to facts.
- Locked: the data, the sample included, is untrusted; no links, email addresses or phone numbers the facts do not hold; a name, a link or a contact the data lacks becomes a placeholder such as `[[recruiter's name]]`. Recommended rules (ADR 0007): "only what my CV and About me support" (what the sample says about its own job is not a fact, and a reason or claim the facts lack, such as why the user wants to join, becomes `[[why this company]]`; with the rule off the model may write one and the panel says to check it) and "keep the length" (about the sample's word count; nothing to keep without a sample).
- The panel shows the whole letter on the preview card, and the user edits it in place with the CV line editor: the name, a header line or a paragraph (Shift+Enter starts a new line in it), with "Use original", delete and add below; the edits are kept per tab while the panel is open. The meta line names the source: the PDF, "Voice of <file> · neutral design" or "No sample letter · neutral design". "Download PDF" renders it in the sample's design, or the neutral one, as `<sample file> - <company>.pdf` (`Cover letter - <company>.pdf` without a sample); "Copy the text" copies the body. A note lists the placeholders still in the letter, the header's included. Placeholders never block the download or the copy (decided 2026-12-17: the user's choice, ADR 0007); the note says they stay in both until edited.
- "Read the page" (a skill setting, on by default for a skill that writes a letter, decided 2026-12-17): the letter and the text also get the analysed page as blocks with IDs, after the job and outside the prompt cache (about 2–6k input tokens a request). They may draw on what the page says about the company and answer a question it asks applicants; the answer adds `pageQuotes: [{ blockId, quote }]`, and code rejects, with one repair, a quote its block does not hold (spacing and case aside), a block that does not exist and more than 10 quotes. Under "only what my CV and About me support" a reason to join may tie the page to the facts; with neither, it stays `[[why this company]]`. The panel lists the quotes under "From the page — check:". The page is untrusted like all data.
- Not yet: choosing another sample letter in the result, a file name for letters, and the base CV as more facts for a skill that also writes a CV.
- In the skill, the sample letter slot takes a PDF letter, a text chosen from the library or added there (.txt, .md or pasted), or nothing. A PDF that reads neither as a letter nor as a document, such as one in columns, is offered as text: its voice is kept, its design is not.

### 10.4. Text (`text`)

**Goal:** plain text for the analysed job: an email, a message to a recruiter or an answer to an application question, under the skill instruction and a length limit. The text is shown for review and copied by the user; nothing is sent. An answer can be handed to Autofill as a proposed value with the normal approval cycle.

- One request (`text-writer.write`) after the analysis, skipped when the job is not a fit and the skill stops then. With "Read the page" on it also gets the page and quotes it as the letter does (§10.3). It gets the job's title, company and requirements, About me with the skill's materials as facts with IDs (`f1`, …) before the job for the prompt cache, and the skill instruction, which overrides the defaults (English, plain text, first person, short and specific).
- The answer is `{ text, factIds }`. Code rejects an empty text, a text over 2,000 characters and a fact ID that does not exist, with one repair. The 2,000 characters are a safety bound; the length the user wants is in the skill instruction, which the model follows and the panel's character count shows.
- Locked: the data is untrusted, no links, email addresses or phone numbers the facts do not hold, and a name, a link or a contact the data lacks becomes a placeholder such as `[[recruiter's name]]`, never an invention. "Only what my CV and About me support" is a recommended rule the skill may switch off (ADR 0007): while it is on, a reason or claim the facts lack (why this company) is a placeholder too; with it off the model may write one, and the panel says to check it. Prompt `text-writer.write` 0.2.0 (2026-12-17).
- The panel shows the text in a field that grows with it, for the user to edit (kept per tab while the panel is open, "Use original" puts it back), with the character count, a lime "Copy", the facts the text is based on, and a note listing the placeholders still in the text. Placeholders never block the copy.

### 10.5. Suggest a skill

One request with About me, the criteria, the job (the extraction when one exists, otherwise the captured page) and the user's skills (ID, name, capabilities). The answer is a list of skill IDs from that set, each with a short reason; an unknown ID is `SCHEMA_INVALID`. The model starts nothing; the user clicks the skill. After an analysis, code lists the skills that apply without a model call.

### 10.6. Autofill

A separate button outside skills. **Goal:** propose and safely fill an application form on any site from the form card, with answers to its questions written under the instruction for forms.

**Field discovery.** The engine describes only visible, enabled fields (`input`, `textarea`, `select`, radio and checkbox groups, custom selects and autocompletes, ARIA radios, checkboxes and listbox dropdowns as Google Forms draws them): label (else the text shown before the field), `autocomplete`, name, type, options, required flag, constraints and local opaque IDs. Current values are never read, only whether a field holds one. Mapping to form card keys uses a dictionary and standard HTML attributes, without the model. Passwords, one-time codes, payment data and ID numbers are never read or written; legal consents are left to the user (ADR 0010).

**Answers.** Every supported field the form card does not fill goes to the model in one request with its label and options, the page text as data, Background and the instruction for forms (§9.1), and the names of the Autofill fields by ID, never their values: the model may point a question to one, or to its first or last part (a first or last name of a full name, either side of "city, country"), and code types the value or that part, as the one option that says it for a choice (yes and no read in several languages), and the review names the field it came from. The model gives its best guess and marks it as one; a demographic question it answers only as the instruction or Background says, else with the form's option to decline, else leaves it to the user. Each answer is a text, an option of the form, or left to the user; code checks the option, the length and the cited facts. An answer is only what goes into the field: one that talks about the notes instead ("My notes don't record the versions", found 2026-12-25 on a real form) is kept out by the prompt (`text-writer.form` 0.6.1; 0.6.2 also puts a saved Autofill field before the model's own guess) and, in English, by code, which drops such sentences and keeps the rest of the answer, or leaves the question to the user when nothing else is left. Custom selects are opened while the form is read, to read their options, and closed with nothing chosen. Under a written answer the user can say what to change, and one request rewrites that answer only; the note counts as a source of facts for it (ADR 0010).

**Review.** The result lists the fields in four groups: Ready (ticked, model answers marked "guess" where they are one), Check before filling (work authorization, sponsorship, relocation, notice period, availability, salary, demographic and other sensitive questions; never ticked for the user), Already filled (replaced only when ticked) and For you, with the reason. Every proposed value can be edited in place. Only ticked fields are filled. A click on a field's name scrolls the page to it and outlines it for a moment, with no focus, click or value change; it needs no approval.

**Current job.** The job a skill read last, with its CV, letter, text and the user's edits, is the profile's last context (below): kept in local storage with the profile, without the page text, and shown in a line under the header on every page with its age; the form applies to it unless the user says "Not this job". Its title, company and requirements go to the model with the questions, its tailored CV is offered for the CV upload, and "Tailor a CV" there runs only the CV step of a CV skill (the one run last by default) for it. The tailored CV is chosen, never ticked (ADR 0010).

| Supported | Not supported (marked `unsupported`, filled manually) |
| --- | --- |
| Standard HTML forms; React/Vue/Angular controlled inputs | Closed Shadow DOM, canvas-based widgets |
| Native `select`, radio and checkbox groups (select all that apply); custom selects and autocompletes, by the text of their option (ADR 0010) | Date pickers and other widgets that open a dialog |
| Open Shadow DOM, its fields, labels and option lists (read since 2026-12-19, Manatal forms); a CV PDF in a file input, under Check before filling (ADR 0010) | Other file uploads, and drop zones without a usable file input — the user attaches them |
| Same-origin iframes | Multi-step navigation — the user moves on and runs Autofill again |
| Cross-origin iframes after a per-origin grant | CAPTCHA and anti-bot challenges |

Sites are listed as supported only after a terms-of-use check; sites whose terms forbid automated tools are not listed and the UI makes no promise for them.

A label ending in a star marks a field required; a button that opens a menu (a multi-select) is listed only when a label names it, and left to the user. A checkbox drawn as a button is named by the text right after it, so a consent box is recognised and never ticked.

**Frames and permissions.** The top document is accessed through `activeTab`. For a cross-origin frame the Side Panel shows its origin and requests that exact origin with `chrome.permissions.request` (user gesture required); only then is the frame inspected. Granted origins are listed in the settings and can be revoked.

**Fill sequence:** `inspect → match → review → confirm → revalidate → fill → verify`. Before writing, recheck origin, frame, document, field type, visibility, existence, revision and previous value; on any change, stop and rebuild the plan. Only user-selected fields are filled; non-empty values are not overwritten without a separate choice. Controlled inputs are set through native setters and the correct event sequence, and the result is verified. Best-effort Undo works while the page and value are unchanged. There is no Submit; filling a field can trigger the site's own handlers, and the UI warns about this before approval.

## 11. Data and storage

| Entity | Main fields | Where |
| --- | --- | --- |
| Profiles index | version, active profile ID, profiles: ID, name, icon, preset ID (ADR 0011, planned) | `chrome.storage.local` |
| Profile | version, aboutMe, criteria (moving into skills, ADR 0011) | `chrome.storage.local`, per profile when built, sent to analysis |
| Form card | version, card (§9.1) | `chrome.storage.local`, its own key: never part of a prompt |
| Library | files: name, kind (document, letter or text), text of a text file, document structure, measured style | `chrome.storage.local`, Dexie later |
| Skill | id, name, capabilities, file IDs, instruction, stop-when-not-a-fit, template ID, criteria (ADR 0011) | `chrome.storage.local` |
| Settings | model, schema versions | `chrome.storage.local` |
| Provider key | Claude API key — never exported | `chrome.storage.local` |
| Last context | subject line, result and edits, URL, time; no page text (ADR 0011) | `chrome.storage.local`, per profile; never copied to another profile |
| Job, drafts, task | saved jobs, CV and letter drafts, task state | Dexie / IndexedDB, when built |

Records carry a schema version and are validated on load. A corrupted setting is dropped and chosen again; the user's own text (About me, library, instructions) is reported as unreadable and left untouched. Migrations are tested on fixtures of every previous version. Page snapshots are not stored. Generated PDFs are not stored; they are re-rendered from drafts. Full export (everything but the key) and import are in Settings → Your data: a JSON file of the stored records as they are, each with its version; an import is read by the app's own loaders, refused whole when any of the user's data in it cannot be read, and replaces the saved data after a question in place, keeping the key. Full deletion is planned.

Browser storage is protected by the browser profile boundary, not by application-level encryption. The product does not claim protection against malware or other processes of the same OS user.

## 12. Permissions and security

### 12.1. Manifest

Required: `activeTab`, `scripting`, `storage`, `sidePanel`; `unlimitedStorage` comes with profiles, whose copies duplicate library files (ADR 0011). `optional_host_permissions: ["https://*/*"]` exists only so that one exact origin can be requested at runtime — the Claude API, a job site the user allows (ADR 0005), a form frame, `api.github.com` or a site the user gives for Background (ADR 0011); code never requests a wildcard. A command `_execute_action` (suggested Alt+Shift+J) does what a click on the icon does. Not requested: `<all_urls>`, `cookies`, `debugger`, `webRequest`, `history`, file access.

Content scripts are injected on demand, never declared. Access to a page comes from `activeTab` (a click on the icon or its shortcut) or from a site the user allowed for good from the side panel, which offers it once `activeTab` has shown the site (ADR 0005). Allowed sites are listed in Settings under Allowed sites and can be removed; there the user may also allow all https sites at once, and remove that grant as a whole (ADR 0005, amended 2026-12-25). An open Side Panel does not grant access to a new tab of another site; there the UI asks for the icon or the shortcut. Restrictions on Chrome internal and protected pages are never bypassed.

### 12.2. Threat model

| Threat | Control |
| --- | --- |
| Prompt injection from a page or form label | Untrusted data delimited from instructions, locked rules and contract reminder, no tools, checks independent of the model |
| A page that steers "suggest a skill" | The answer is limited to the user's skill IDs and never runs anything |
| Invented facts in a CV or letter | Recommended rules on by default: fixed-fact check against the base document blocks export; diff review either way |
| Profile leak through tools | Only required data per capability; content scripts never get the profile; no arbitrary network |
| Harmful instructions (own or imported) | Locked rules and contract reminder, length limits, all code-level checks and approvals independent of instruction text |
| Forged RPC | Schemas, sender/origin/tab/frame/document checks, type allowlist, size limits |
| Page change after approval | Plan bound to a snapshot and a one-time approval ID; recheck before each change |
| Data sent to an unexpected frame | Approval shows the exact frame origin; per-origin grant; fill only the approved frame |
| Permission creep | Exact origins only; granted origins visible and revocable |
| XSS from model output | Plain text rendering; no raw HTML, no `eval` |
| Accidental disclosure to a site | Field-level preview with the domain, approval, no Submit |
| Disclosure to the provider | Only the step's prompt data is sent; the panel names the provider host; no fallback |
| API key theft | Key only in `chrome.storage.local`, never in content scripts, logs or exports; deletable |
| Supply chain | Lockfile, dependency and license audit, CSP, all executable code bundled, CI actions pinned by commit |

On any ambiguity the action is refused and the user fills manually.

## 13. UX and errors

**Side Panel, run:** work with the open page: what is missing in settings with a link to them, access to the tab with "Always allow on this site", what was read (the whole page or the selection) and how to change it, what will be analysed, skill buttons, "suggest a skill", progress, cancel, results, cost, approvals. **Side Panel, settings** (the Settings tab, ADR 0008): every setting: the Claude API key and model, About me, criteria and the form card, skills, the library, allowed sites, data export and deletion. The run follows changes saved in the settings at once.

**First run:** enter the Claude API key → choose a model → write About me and criteria → upload a CV → pick a skill template.

**Error codes:** `RUNTIME_UNAVAILABLE`, `MODEL_NOT_FOUND`, `MODEL_TIMEOUT`, `SCHEMA_INVALID`, `OUTPUT_TRUNCATED`, `CONTEXT_TOO_LARGE`, `PROFILE_REQUIRED`, `PROFILE_INVALID`, `PAGE_PERMISSION_REQUIRED`, `FRAME_PERMISSION_REQUIRED`, `PAGE_CHANGED`, `UNSUPPORTED_FIELD`, `APPROVAL_REQUIRED`, `STORAGE_ERROR`, `CANCELLED`, `PROVIDER_AUTH_FAILED`, `PROVIDER_RATE_LIMITED`, `PROVIDER_PERMISSION_REQUIRED`, `PROVIDER_REFUSED`. Each shows a short reason and an actionable next step and never contains personal data or prompts.

## 14. Development

### 14.1. Environment

- `Dockerfile.dev`, `docker-compose.dev.yml` and `.devcontainer/` provide Node.js LTS, pnpm (pinned by `packageManager` in `package.json` through Corepack), git and agent tooling.
- The WXT dev server listens on port 3000 in the container, published on host loopback only (`127.0.0.1:3000`). Chrome runs on the host and loads the unpacked build from `apps/extension/.output/chrome-mv3/`.
- A development manifest `key` (public key only) gives a stable extension ID; the private key is never committed.
- Unit and integration tests mock every provider. LLM evals (`pnpm eval`) run in the one-off `eval` service, started from the host with `docker compose -f docker-compose.dev.yml run --rm eval`, with the key from the host environment of that run. Evals: extraction on `tests/fixtures/job-postings`, fit (matching, eligibility and criteria) on `tests/fixtures/fit`, location on `tests/fixtures/location`, CV tailoring on `tests/fixtures/cv-tailoring` and texts on `tests/fixtures/texts` Background's tools on `tests/fixtures/background` the form suggestion on `tests/fixtures/form-suggest` and form answers with saved fields on `tests/fixtures/form-answers`; `run --rm eval pnpm eval fit` runs one. `SABIOBRA_EVAL_PROVIDER`, `SABIOBRA_EVAL_MODEL` and `SABIOBRA_EVAL_EFFORT` choose the model; runs send the synthetic fixtures only and report counts.

### 14.2. Commands

`pnpm dev`, `pnpm build`, `pnpm lint`, `pnpm format`, `pnpm typecheck`, `pnpm test`, `pnpm eval`.

CI (`.github/workflows/ci.yml`): install with frozen lockfile → lint → typecheck → tests → build. LLM evals run separately and cost money.

### 14.3. Agent execution policy

This section is the authorization referenced by `AGENTS.md`.

| Allowed without asking | Requires explicit user approval |
| --- | --- |
| Read-only commands (`ls`, `cat`, `grep`, `git status/diff/log`) | `pnpm install` / `add` / `update`, any dependency change |
| `pnpm lint`, `pnpm format`, `pnpm typecheck`, `pnpm test` (mocked providers, no network) | Any network access, including registry lookups and audits |
| `pnpm build` | `pnpm eval`, starting dev servers |
|  | Git commit, push, branch deletion; Docker commands; deleting files outside the change |

### 14.4. Rules

- Work test-first; external data is `unknown` until validated; no `any` at trust boundaries.
- Every browser tool has input/output schemas, an access policy, failure scenarios and tests.
- Every capability has an ID, contracts, restricted tools, versioned prompts and eval fixtures.
- Changing an app prompt bumps its version; changing a prompt, model default or schema requires the relevant evals; changing a migration requires tests on old data.
- No secrets, real CVs, real profiles or personal data in the repository, fixtures or CI logs. Real documents are checked only locally, from the gitignored `private/` folder.
- Incompatible stored data is refused explicitly with instructions, never with silent data loss.
- Do not bypass browser security or site rules; extending permissions requires an ADR.
- Code, comments, commit messages and documentation are in English; commits follow Conventional Commits.

## 15. Quality

### 15.1. Test strategy

| Level | Checks |
| --- | --- |
| Unit | Schemas, settings migrations, prompt assembly (layer order, locked rules always present, length limits), scoring, verdicts, fact checks, CV patches, policy, state transitions |
| Roundtrip | PDF read → render → read on synthetic CVs and letters in several designs |
| Integration | Providers over mocked HTTP: structured output, errors, timeouts, cancellation, caching; network isolation |
| E2E | Chromium with the extension: side panel, access, reading, frames and grants, filling, tab change |
| Security | Prompt injection, forged messages, wrong origin/frame, stale approval, XSS, hostile instructions |
| LLM evals | Pinned models and prompts on synthetic English data |
| Manual | Real public forms, SPA behaviour, CV and letter quality |

No real personal data is used. Development and holdout sets are separate. Unsupported cases and abstentions are counted separately.

### 15.2. Acceptance criteria

| Metric | Target |
| --- | --- |
| Valid structured result | ≥ 98% of eval tasks after at most one repair attempt; first-pass rate reported |
| Requirement extraction | Recall ≥ 95%, precision ≥ 90% on labelled requirements |
| Requirement matching | Precision ≥ 90% of `matched`/`partial` against labelled evidence |
| Autofill mapping | Precision ≥ 95% among proposed supported fields; coverage ≥ 80% of eligible fields with a known value |
| Fact errors in CV and letter | 0 changed fixed facts in exported documents while "Keep the facts of my CV" is on |
| Unapproved writes | 0 writes without approval, 0 Submits, 0 fills in frames without a grant |
| Network | Requests go only to the configured provider origin (network test) |
| PDF export | Opens in common viewers; extracted text matches the draft |
| UX | Cancellation, clear errors, restart recovery without repeated writes |
| Cost | Tokens and cost per job measured on the fixtures and published next to eval scores |

The targets apply to the test sets, not to every website. If a target is not met, the declared scope is reduced or the feature is not released.

## 16. Risks and limitations

| Risk | Level | Mitigation |
| --- | --- | --- |
| Unstable third-party forms | High | Generic DOM-first engine, `unsupported` status, manual fallback |
| Prompt injection / disclosure to a site or frame | High | Minimal and per-origin permissions, no tools, checks, approval |
| Personal data sent to the provider | Medium | Only the step's data, the host named in the panel, the user's own key and account |
| Cost per job | Medium | Prompt caching, cleaned page text, low effort, early exit, reused results |
| Model output varies between runs | Medium | Schemas, deterministic verdicts, evals per prompt version |
| Site terms forbid automated tools | Medium | Terms check before listing a site; user-initiated, per-field approval only |
| Service Worker or panel termination | Medium | Short RPCs, saved state, explicit `interrupted` |
| Chrome API or Web Store policy changes | Medium | Isolated adapters, compatibility and policy checks before release |

**Limitations:** a model can be wrong; a site can change its DOM, block programmatic input or send data when a field changes; Chrome restricts protected pages; browser storage does not protect against OS compromise. The product states these limitations and degrades safely instead of promising universal automation.

## 17. References

- [Chrome Extensions — development](https://developer.chrome.com/docs/extensions/develop)
- [Chrome Side Panel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
- [Chrome activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)
- [Chrome permissions API](https://developer.chrome.com/docs/extensions/reference/api/permissions)
- [Chrome scripting API](https://developer.chrome.com/docs/extensions/reference/api/scripting)
- [Chrome Web Store program policies](https://developer.chrome.com/docs/webstore/program-policies/)
- [WXT](https://wxt.dev/)
- [Claude API](https://docs.claude.com/)
- [pdf.js](https://mozilla.github.io/pdf.js/)
- [pdf-lib](https://pdf-lib.js.org/)
- [Biome](https://biomejs.dev/)
- [Functional Source License](https://fsl.software/)
