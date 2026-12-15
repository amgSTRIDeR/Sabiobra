# ADR 0003: CV library, instructions and tailoring of the user's own documents

- Status: Accepted; decisions 1, 5 and 6 (tracks, track selection, the general instruction) superseded by ADR 0004
- Date: 2026-12-15

## Context

`PROJECT.md` planned CV Builder (§10.3) and Cover Letter (§10.4) on top of a structured profile with an ID for every fact, rendered into a new PDF from one fixed template; importing or editing the user's own CV file was out of scope (§2.3), and the target was "0 unsupported claims" (§15.2). The profile editor (S2) does not exist yet; the app knows the user only through About me.

The user already keeps a set of finished CVs and cover letters, one pair per direction (for example "Backend Engineer (Python)", "Senior Frontend Engineer (Angular)"), together with one general instruction that states how a CV is adapted: which facts are fixed, which wording is allowed, how a cover letter is written and how files are named. The instruction allows some embellishment that a strict fact check would reject (rounding experience up to whole years, plausible approximate metrics), and forbids changes that are easy to verify (employers, titles, dates, degrees, certificates, language levels).

The user wants the app to pick the matching CV for a job and adapt it, keeping its format and design unless told otherwise, and to write the cover letter the same way.

## Decision

1. **Document library.** The user keeps *tracks* (directions): each has a name, a base CV (PDF), an optional base cover letter (PDF) and its own instructions. One *general instruction* applies to every track. Files and instructions are added in the app; nothing personal is bundled with the extension or kept in the repository (§14.4).
2. **Source of facts.** For CV and letter, the facts are the base CV of the chosen track, the general and track instructions, and About me. The structured profile (§9) is not required for these Skills.
3. **Fact rules.** The instructions decide what wording is allowed. Code enforces only what can be checked without judgement, against the base CV: the order and headings of the sections, employers, job titles, the dates of every entry, education, certificates and language levels stay unchanged. A violation blocks export. Every other change is shown as a diff against the base CV for the user to accept or edit. "0 unsupported claims" (§15.2) is replaced for these Skills by "0 changed fixed facts in exported documents".
4. **Format and design.** A base CV is read from its PDF into a structured document (header, sections, entries with dates, bullets, paragraphs, links) and a style (page size, margins, font sizes, weights, alignment, colours, rules under headings). The tailored CV is rendered from the same structure and style. Only single-column text PDFs are supported; a PDF with columns, images or no text layer is rejected with a reason instead of being approximated silently. Rendering uses a bundled Liberation Sans (SIL OFL 1.1), metric-compatible with Arial and Helvetica; other fonts are mapped to it and the user is told. A cover letter is read the same way into the same header and a list of paragraphs, each a list of lines with hard breaks (so a sign-off keeps its lines), with its own style: an optional rule under the header and the distances between lines and between paragraphs.
5. **Track selection.** For an analysed job the app proposes the best track; the user can choose another before generation.
6. **Prompts.** `cv-builder.select`, `cv-builder.tailor` and `cover-letter.letter` follow the prompt layers of §7.3. The general instruction and the track instructions are a new layer between the Skill instructions and the run instruction; they may be in any language. Documents stay in English (§2.2).
7. **Libraries.** `pdfjs-dist` reads PDFs (text, fonts, positions, links), `pdf-lib` with `@pdf-lib/fontkit` writes them, instead of pdfmake (§3, §5): the output must reproduce a measured layout, which needs absolute positioning. `pdf-lib` has had no release since 2022; it is small, MIT-licensed and has no known vulnerabilities (OSV, 2026-12-15). pdf.js runs with `isEvalSupported: false` and a bundled worker under the MV3 CSP.
8. **Token budget.** The prompts send only what each step needs:
   - `cv-builder.select` gets the job extraction and each track's name, instructions and CV headings and headline, never the general instruction; a clear winner by skill overlap needs no model call.
   - The general instruction has three parts: for CV and letter (facts, allowed embellishment), for the CV only, for the letter only. Each prompt gets the parts it needs.
   - The base CV is sent as compact text with block IDs (`b7 • …`), bold as `**…**`, links as `[text](L1)` with IDs. Header contact lines are not sent; the name only to the letter.
   - `cv-builder.tailor` answers with operations, not a document: replace the text of a paragraph or bullet, insert one after a block, delete or move one within its entry, replace the headline. Entries (title, employer, dates) and section headings have no IDs the operations accept, so the fixed facts cannot be addressed; links only by their IDs.
   - The parts that repeat across jobs (instructions, base CV) come before the job in the prompt, so a provider's prompt cache can reuse them.

## Consequences

- `PROJECT.md` §2.3 no longer excludes CV import from PDF; editing the user's file in place stays excluded (a new file is rendered). §3, §5, §10.3, §10.4, §11 and §15.2 change accordingly.
- New stored data: tracks with their PDF files and instructions, the three parts of the general instruction. They are part of full export and deletion.
- Fixtures stay synthetic: tests render synthetic CVs with the app's own renderer and read them back (roundtrip). Real CVs are checked only locally, from the gitignored `private/` folder.
- A PDF made by another tool may be read with small differences (line breaks, spacing). The user sees the parsed base CV before the first use of a track.
- The general instruction is long (about 15,000 characters for the first user), so its limit is set to 20,000 characters, separately from the 2,000-character run instruction.
