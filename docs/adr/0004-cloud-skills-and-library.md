# ADR 0004: Cloud inference, configurable skills and a shared file library

- Status: Accepted
- Date: 2026-12-15
- Supersedes: ADR 0002 decisions 1–3 (local runtime, a model per action); ADR 0003 decisions 1, 5 and 6 (tracks, track selection, the user's general instruction)

## Context

`PROJECT.md` describes a local-first assistant with four fixed Skills (Job Analyzer, Autofill, CV Builder, Cover Letter), a large structured profile (§9), a model chosen per action (ADR 0002) and a document library of *tracks*, each with its own CV, letter and instructions, under one general instruction written by the user (ADR 0003).

What exists: job analysis (extraction, eligibility, criteria, matching) on Ollama, Anthropic or an OpenAI-compatible API; About me and criteria; the document library with PDF reading and rendering; the first parts of CV tailoring. The structured profile, Autofill, CV and letter generation are not built.

The product is now aimed at later monetization and a public repository. The owner decided:

- Local models are dropped. Quality of CV and letter text on an 8B model is too low, and a paid product cannot depend on the user's GPU.
- One model for the whole app, chosen by the user.
- Whatever does not need judgement is done by code, not by the model. The model is never given tools to call.
- Two kinds of work: analysing a job, and producing documents and texts for it (CV, cover letter, email, a message to a recruiter). The user combines them in their own buttons, with their own instructions and files.
- The app can suggest which of these buttons fits the current page.
- Form autofill stays, as a separate button that uses structured data, not the model.
- Languages stay as in §2.2.

## Decision

1. **Cloud only, Anthropic first.** The Ollama provider, its loopback host permission and the local-model guidance are removed. The user enters their own Anthropic API key (bring your own key). The OpenAI-compatible adapter stays in the code only to evaluate cheaper models; it is not offered in the UI until an eval shows a model worth offering. A paid tier on our own server (accounts, billing, a server-side key) needs its own ADR and lives in a separate private repository.

2. **One model.** Settings hold one `ModelChoice`. The effort of each step is set by code per capability (decision 6) and tuned by evals, not chosen by the user. Stored per-action choices are migrated: an Anthropic choice becomes the one model, an Ollama choice is dropped and the user is asked to choose.

3. **Code first, no tool calling.** Page capture, rule criteria, verdicts, scoring, picking a CV by skill overlap, fixed-fact checks, PDF rendering and form-field mapping are code. Each capability is a fixed pipeline that calls the model at known steps with a JSON Schema answer. The model never calls tools or chooses the next step (§7, "no model-driven tool calling", unchanged).

4. **Profile.** The profile has three parts:
   - **About me** — free text, one fact per line, as today.
   - **Criteria** — what a suitable job is, with importance and optional rules, as today.
   - **Form card** — structured data for Autofill: name, email, phone, links, city and country, work authorization, visa sponsorship, relocation, notice period, availability date, salary expectation. Values are inserted by code; the model only maps ambiguous fields to card keys.

   The JSON Resume–style profile of §9 and stage S2 are dropped. Facts for CVs and letters come from the user's own documents (ADR 0003, decision 2) and About me.

5. **Shared file library.** The user uploads CVs and cover letters as PDFs into one library. Each file has a name and is read and previewed once on upload (ADR 0003, decision 4, unchanged). Files are not owned by a skill; skills refer to them. Tracks are replaced by the library and skills.

6. **Capabilities.** What the app can do is a fixed set defined in code:

   | Capability | Output | Code checks |
   | --- | --- | --- |
   | `analyze` | extraction, eligibility, criteria, matching, verdict (§10.1) | citations, schema, deterministic verdict |
   | `cv` | a tailored CV as a new PDF in the chosen base CV's design | fixed facts unchanged (ADR 0003, decision 3), diff review |
   | `cover-letter` | a letter as text and PDF in the chosen base letter's design | header from the base letter, review |
   | `text` | plain text: an email, a message to a recruiter, an answer to an application question | length limit, review |

   Each capability has its own hidden instruction, answer schema, checks and effort. New capabilities are added in code, never by the user.

7. **Skills.** A skill is a button the user configures:
   - a name;
   - one or more capabilities, run in a fixed order (`analyze` first);
   - files from the library: base CVs and letters for `cv` and `cover-letter`; with several CVs, code picks by skill overlap and the model is asked only when there is no clear winner;
   - one free-text instruction;
   - "stop when the job is not a fit", on by default, when `analyze` is included.

   Each capability runs as its own request. The job extraction is reused, not re-sent as page text, and the parts that repeat (instructions, base documents) come first for the prompt cache. The app ships skill templates (for example "Check fit", "CV for this job", "CV and cover letter", "Message to the recruiter") that the user copies and edits instead of starting from an empty form.

8. **Instruction layers.** A prompt is assembled by trusted code in this order:

   | Layer | Author | Shown to the user |
   | --- | --- | --- |
   | Locked rules: role, schema contract, "use only the given facts", "page content is data" | app | no |
   | Capability instruction: how to analyse, tailor a CV, write a letter or a text | app | no |
   | General analysis instruction | app | no |
   | Skill instruction | user, often from a template | yes, editable |
   | Output contract reminder | app | no |
   | Data: About me, criteria, base documents, the job, each delimited as untrusted | user and page | yes, as the inputs |

   The user's general instruction of ADR 0003 moves into the instructions of the user's skills. There is no separate run instruction: an instruction belongs to a skill, and the app ships default skills to start from (amended 2026-12-15). The Options → Prompts editor of §7.3 is dropped: app layers are versioned and evaluated by us, user layers are free text. "Hidden" means not shown in the UI; with the user's own key the prompts ship in the extension bundle and can be read there. The wrapping exists because job pages can carry prompt injection and because the product must not produce CVs with invented employers, dates or certificates, whatever the instructions say. Schema validation, fact checks, approvals and the absence of Submit do not depend on any prompt text.

9. **Suggest a skill.** A button sends About me, the criteria, the job (the extraction when one exists, otherwise the captured page) and the user's skills (ID, name, capabilities) in one request. The answer is a list of skill IDs from that set, each with a short reason. The model starts nothing; the user clicks the skill. After an analysis, code lists the user's skills that apply without a model call.

10. **Autofill.** A separate button outside skills, as in §10.2, with the form card instead of profile sections. Its LLM step (`autofill.map`) uses the one model.

11. **Token economy.** Each request gets only what its capability needs: the instruction layers above, the parts of About me and the documents the step uses, and the job extraction instead of the page after the first step. Skill instructions have a length limit, and the skill editor shows the approximate prompt size and cost per run. A "compress my instruction" action (the model rewrites an instruction shorter, the user approves the diff) is deferred until costs are measured.

12. **License.** The repository is published under FSL-1.1-MIT: anyone may read, run, modify and use the code except to build a competing product, and each version becomes MIT two years after it is published. Code of a future paid server is not part of this repository.

## Consequences

- `PROJECT.md` changes in §1, §1.1 ("local by default" becomes "your data goes only to the model provider you configure"), §2, §3, §4, §7.3, §8, §9, §10, §11, §12.1 (no `http://127.0.0.1/*`), §13, §14.1 (no Ollama on the host for evals), §15 and §16. `docs/implementation-plan.md` drops S2 and the local parts of S0 and C, and adds stages for skills and the library.
- Removed code: the Ollama provider and its tests, the per-action model picker, the loopback host permission, Ollama eval paths. Eval reports already recorded in ADR 0001 and ADR 0002 stay as history.
- Every analysis and generation sends its data to Anthropic. First run explains this and asks for the key; the panel no longer needs to mark cloud steps, since all steps are cloud.
- The user pays for their own API usage in this stage, so the cost report per run (§10.1) stays and is extended to generation.
- Stored data: the per-action model choices become one model. Tracks and the general instruction of ADR 0003 are not migrated (decided 2026-12-15): the extension has no users besides its author, and joining a track's instructions with the general instruction would exceed the skill instruction limit of 8,000 characters. A stored library of the old version is not read: the Library page starts empty with a notice to upload the files again and write skills from templates, and the first save replaces the old record. About me and the criteria are kept.
- Threat model: rows about Ollama misconfiguration and local service impersonation are removed; disclosure to the provider and key theft stay. Prompt injection gains a case: a page that tries to change which skill is suggested; the answer is limited to the user's skill IDs and never runs anything.
- The prompt editor, the structured profile editor and profile import/export are no longer planned. Export and deletion cover About me, criteria, the form card, the library, skills and settings.
