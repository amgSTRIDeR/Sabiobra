# ADR 0006: Domains as template packs

- Status: Superseded by ADR 0011, except decisions 7 (subject) and 8 (evals per domain)
- Date: 2026-12-16
- Amends: ADR 0004 decisions 6 (capabilities), 7 (skills) and 8 (instruction layers)

## Context

Sabiobra is built for job applications, and the job domain is written into the code:

- the extraction fields (title, company, location, work mode, salary, eligibility condition kinds);
- the rule kinds of criteria;
- the fixed facts of a CV (employers, titles, dates, education, certificates, languages);
- the texts (a message to a recruiter), the keys of the form card, the skill templates;
- the words of the interface ("job", "not a fit", the job title and company in the result).

The owner wants a multi-purpose assistant for applications. Jobs are the first use, and the same app should serve others, for example submissions to galleries and open calls for artists. Switching or adding a domain should mean adding or replacing templates, not rewriting the app. Every domain setting lives in templates that are easy to replace and add.

ADR 0004 already left "Opportunities other than jobs" as an open question (`docs/implementation-plan.md`). This ADR answers it.

## Decision

1. **A domain is a pack.** A pack is a versioned data file, validated by a schema in `contracts`. It holds everything that is specific to one kind of application:

   | Part | Jobs pack today | Galleries pack, for example |
   | --- | --- | --- |
   | Identity | `jobs`, "Jobs", the noun "job" | `galleries`, "Galleries", the noun "open call" |
   | Subject fields: what to extract from a page, each with a name, a type from a closed set and a description for the model | title, company, location, work mode, employment type, salary, requirements | call title, gallery, deadline, fee, media, size limits, requirements |
   | Subject line: the two fields shown as "what · who" | title · company | call title · gallery |
   | Condition kinds: who may apply | hiring location, relocation, work authorization, visa, citizenship, residency, clearance, export control | residency, age, career stage, membership |
   | Criteria templates and rule kinds | relocation, clearance… | fee, media, location of the show… |
   | Document kinds and their fixed facts | CV: employers, titles, dates, education, certificates, languages; cover letter | artist CV: exhibitions, venues, years, awards, education; artist statement |
   | Text kinds | email, message to a recruiter, answer to a form question | message to a gallery, answer to a form question |
   | Form card keys | name, email, phone, work authorization, salary… | name, email, website, portfolio link… |
   | Domain instruction per capability | how to read a job posting, how to tailor a CV for a job | how to read an open call, how to tailor an artist CV |
   | Labels | "job", "Check before applying", "Not a fit" | "open call", "Check before submitting", "Not a fit" |
   | Skill templates | Check fit, CV for this job, CV and cover letter, Message to the recruiter | Check the call, Artist CV for this call, Statement for this call |

2. **Capabilities become domain-neutral engines in code.** `analyze` extracts the pack's subject fields, checks the pack's condition kinds and the user's criteria, matches requirements and gives the verdict. `cv` tailors a library document of a kind the pack names, and checks the fixed facts the pack lists for it. `cover-letter` and `text` write the pack's kinds. Autofill fills the pack's card keys. Code still owns:
   - the locked rules;
   - the answer schemas, built by code from the pack's field definitions, with closed types only;
   - the citation and fixed-fact checks, the verdict and score logic;
   - effort per step, approvals, the Policy Engine and the absence of Submit.

3. **What a pack cannot do.** A pack is data, not code. It cannot:
   - replace the locked rules or the output contract;
   - define a free-form answer schema;
   - run code or call tools;
   - ask for permissions;
   - change how verdicts, scores or fixed-fact checks work.

   Its texts go into one prompt layer under the locked rules. A field type outside the closed set, an unknown condition kind or a document kind without fixed facts makes the pack invalid, and it is not loaded.

4. **Instruction layers.** The "general analysis instruction" layer of ADR 0004 becomes the domain instruction of the active pack:

   | Layer | Author | Shown to the user |
   | --- | --- | --- |
   | Locked rules | app | no |
   | Capability instruction: how the engine works | app | no |
   | Domain instruction | pack | in the pack editor |
   | Skill instruction | user | yes, editable |
   | Output contract reminder | app | no |
   | Data, delimited as untrusted | user and page | as the inputs |

5. **Packs in the app.**
   - The app ships its packs, with Jobs first.
   - The user chooses the active pack in Options. Skills and criteria belong to a pack, and the side panel shows the skills of the active pack.
   - About me, the library, the key and the model are shared by all packs. Library files carry a document kind, so a pack sees the files of its kinds.
   - Stored skills and criteria are migrated to the Jobs pack.

6. **Pack files.** The user can export a pack, and import one as a file. An imported pack is validated like a shipped one and marked "not evaluated" until it has evals. Imported packs come after the engines are domain-neutral and the Jobs pack passes its evals on them.

7. **The subject of a result.** Every analysis returns a subject, "what · who", taken from the two subject fields of the pack. The side panel shows it in the result. With neither field found, it shows the page title. The panel never names the subject before the page is read.

8. **Evals per pack.** A pack ships with synthetic fixtures and evals. Changing a pack's texts bumps its version and needs its evals, as for app layers (§7.3). Moving the Jobs pack onto the domain-neutral engines must keep the scores recorded for the current extraction, fit and tailoring evals.

9. **Positioning and language.** Sabiobra is presented as an assistant for applications, with jobs as the first domain. English stays the only language (§2.2).

## Consequences

- `PROJECT.md` changes now in §1, §2, §3, §7.3 and §9.3. §9.1, §10 and §11 change when their engines become domain-neutral; until then they describe the Jobs pack.
- `docs/implementation-plan.md` gets stage P (packs), placed after the CV stage, and the open question on other opportunities is closed.
- Code to move:
  - the job extraction schema and prompts, the condition kinds and rule kinds, the CV fixed sections, the form card keys and the skill templates move into the Jobs pack;
  - `Skill` and criteria get a pack ID;
  - stored data are migrated to the Jobs pack.
- Each engine becomes more general and so harder to tune. The Jobs pack's evals are the gate for every step: a step that lowers a score does not land.
- A new domain is still real work: writing the pack's texts, field definitions and fixtures, and running its evals. But it needs no new engine code, unless the domain needs a document or check the engines do not have. That case is decided in its own ADR.
- Threat model: an imported pack is untrusted text placed inside the locked rules, like a skill instruction. Because a pack's schema is built by code from closed types, a pack cannot widen what the model may return.
