# ADR 0011: Independent profiles and general skills

- Status: Accepted
- Date: 2026-12-20
- Supersedes: ADR 0006 (domain packs), except its subject line (decision 7) and evals per domain (decision 8)
- Amends: ADR 0004 decisions 6 and 7 (capabilities, skills), ADR 0009 (one library becomes one per profile), PROJECT.md §1, §2, §9, §11, §12.1; answers the open question "Beyond applications (stage G)"

## Context

ADR 0006 planned domains as packs: one active pack, About me and the library shared, skills and criteria tied to a pack, engines made domain-neutral by the pack's field definitions. The owner wants something wider and simpler:

- What the user says about themselves differs by purpose. Facts for a job search are not facts for finding teammates for a Dota 2 event; links, files, form answers and criteria differ too.
- Skills should not be bound to jobs. A skill chooses what it does: analyse a page, check how well it matches, prepare a document, or follow a free instruction.
- Criteria belong to the skill that checks them, not to the profile.
- Background should be filled from pasted text, files (PDF included) and links (a GitHub profile, a site with several sections such as an artist's site), parsed by the model and accepted by the user.
- The result of the last analysis should be kept and used by other skills and by Autofill.
- The Skills tab duplicates Run: skills are edited and deleted where they run.

## Decision

1. **A profile is independent.** It holds its own name and icon, Background, links, library, skills (with their criteria and instructions), form card with own fields, instruction for forms and last context. Nothing of one profile is visible to another. Shared by all profiles: the model and key, the theme, allowed sites (Chrome grants them to the extension, not to a profile).

2. **One active profile, switched in the header.** The header's left side shows the active profile with a menu: switch, new profile, manage. A run belongs to the profile it started in; switching does not mix results, and caches are keyed by profile.

3. **A new profile** is created in one of three ways:
   - empty, then the setup steps;
   - from a shipped preset, then the setup steps;
   - from an existing profile, copying the parts the user ticks: Background, links, skills, library files, form card and instruction for forms. The last context is never copied. The copy is deep with new IDs; later edits never reach the source. When skills are copied without the files they use, the dialog says so and offers the files; a skill left without its file shows the usual missing-file mark.

   Storage (decided 2026-12-20): the active profile's data stay under the keys the screens read, the others wait as snapshots `profile.<id>`, and a switch swaps them in repeatable steps. This leaves every reader unchanged; a switch with a large library takes a moment.

   A copy keeps the records' IDs (decided 2026-12-20): profiles never share storage, so equal IDs cannot clash, and a skill's files stay found when the library is copied with it. The copy is still deep: later edits never reach the source.

   Export and import of a profile reuse the same snapshot as a file; the key is never part of it. An imported profile is validated like stored data.

4. **Setup steps** (each but the first can be skipped and done later in the Profile tab): name and start (empty, preset, copy) → Background from text, files and links → links → form fields, which the model may propose from Background → documents for the library → the profile's skills.

5. **Presets are data.** A preset is a profile without personal data: skills with modes, instructions, criteria templates, and suggested form fields. Shipped presets: Job search, Artist open calls, Grants and fellowships, University and PhD admissions, Freelance proposals, Conference talks (CFP), Team finder (games and events), General (one free skill). The current skills, criteria and form card migrate into a profile "Job search". A preset never contains code or locked rules; its texts enter the prompt as the skill instruction does.

6. **A skill is a chain of modes**, run in a fixed order, as capabilities run today:

   | Mode | Does | Built from |
   | --- | --- | --- |
   | Analysis | Reads the page: what it is, who offers it, requirements, conditions, dates; the subject line "what · who" | `analyze` extraction, made general |
   | Match | Analysis, then the conditions, the skill's criteria and the requirements against Background; verdict and score by code | the current fit check |
   | Document | A document in a chosen format (PDF or text): tailor a library file (template) or write a new one | `cv`, `cover-letter`, `text` |
   | Free | The skill's instruction on the page, Background and materials; a text answer citing the facts it used | stage G |

   Match includes Analysis. "Stop when not a fit" needs Match. Locked rules, schemas, citation and fixed-fact checks, approvals and the absence of Submit stay in code whatever the mode.

7. **Criteria live in the skill** that has Match: text, importance, optional title, optional rule. Rule kinds of the job domain (citizenship, residency, clearance, export control, relocation) stay available as criteria templates of the Job search preset. A skill can copy criteria from another skill of the profile. The criteria check cache is keyed by the criteria, so two skills with different criteria on one page reuse the extraction only.

8. **The general engine keeps the job scores.** Analysis and Match get general prompts; what ADR 0006 called the domain instruction becomes part of the skill instruction from its preset. Changing the engine needs the extraction and fit evals of jobs to keep their recorded scores, plus fixtures for at least two other presets. A step that lowers the job scores does not land.

9. **Background from text, files and links.** One structured request turns the input into proposed facts, proposed form fields and links, each with its source; nothing is saved until the user accepts each item, as with "Tidy up" today. Text from pages and files is untrusted data: a planted instruction stays a quoted fact at most and is shown before acceptance.
   - Files: `.txt` and `.md` as text; PDF text by pdf.js, any layout, since only the text is needed (not a document to render).
   - GitHub: the public REST API (`https://api.github.com`, exact origin requested once), read by code; the model only words facts.
   - A site: the user pastes it; the exact origin is requested once; code fetches the page, lists links of the same site from it, the user ticks sections (at most 10 pages), code extracts the text as page capture does, and the model proposes facts naming the page they came from. A page with no text (rendered by script) is reported, with "open and read" as the way.
   - Any page, also behind a login (LinkedIn): "Add to Background from this page" on the open tab, with the access the tab already has. No fetch behind a login, no bypass of anti-bot measures.
   - All links are kept in the profile's links, so Autofill can insert them. These are the form details' links (decided 2026-12-20): one list per profile, already inserted by Autofill. GitHub's API allows any origin, so it needs no site access; a site's access is asked for with and without "www.", since many sites redirect between the two.

10. **Last context.** After Analysis or Match, the profile keeps its last context: the subject line, the extraction, the page URL and the time. It replaces the session-only current job: it is stored in `chrome.storage.local`, per profile, shown with its age and cleared by the user. Document, Free and Autofill use it when the skill or form has no fresh analysis of its own; the user sees which context is used. Decided 2026-12-20: it keeps the whole result (verdict, CV, letter, text and the user's edits), never the page text (page snapshots are not stored); a saved context that needs the page again, such as tailoring from another file, asks to run the skill on the page.

11. **Autofill fields per profile.** The form card gets own fields (label, value, optional sensitivity note) next to the fixed keys; the model may propose fields from Background, accepted one by one. Values are inserted by code and never sent to the model (§9.1).

12. **Skills on Run only.** The Skills tab goes; a skill is created, edited and deleted from Run with the same screen. Tabs: Run, Profile, Library, Settings.

13. **Storage.** Data move to keys per profile and an index of profiles; existing data migrate into "Job search". The manifest gets `unlimitedStorage`, since copies duplicate library files; files stored once with reference counts may come with Dexie (stage H). A full export precedes the migration in the build order.

14. **Scope.** Sabiobra becomes an assistant for pages, organised in profiles by purpose; applications stay the first use. Generic questions about a page are in scope through the Free mode; translation, autonomous actions, Submit, OCR and languages other than English stay out of scope.

## Consequences

- PROJECT.md changes in §1, §2, §3, §7.3, §9, §11 and §12.1 now; §10 changes when the engines become general.
- `docs/implementation-plan.md`: stage P is replaced by stage PR (profiles) and stage G is widened to the general modes.
- Code to move: `userContext` (aboutMe, criteria), the form card, the library, skills and the current job become per profile; `Skill` gets `modes` instead of `capabilities` and `criteria`; skill templates become presets.
- Copies duplicate data; independent profiles mean an edit in one never reaches another, by design.
- The general engine is the main risk to job quality; the job evals gate it.
- Threat model: fetched pages and files feed Background, which later backs CV and letter claims. Every fact is accepted by the user with its source shown; site reading is limited to the exact origin the user gave and to 10 pages; nothing is fetched with the user's cookies outside an open tab.
