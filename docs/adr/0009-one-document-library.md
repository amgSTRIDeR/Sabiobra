# ADR 0009: One document library, files picked in the skill

- Status: Accepted
- Date: 2026-12-17
- Amends: ADR 0004 decision 5 (shared library), PROJECT.md §9.2 and §9.3

## Context

The library showed two fixed sections, CVs and Cover letters, and a skill picked files from one list of checkboxes. That ties the library to job applications, while the app is meant for other uses too (ADR 0006, domain packs). The owner asked for a library that is not about job search, with files chosen where a skill needs them.

## Decision

1. **One list.** The library is one list of the user's files, with no sections. A file carries how it was read: a **document** (header, sections, entries, as a CV), a **letter** (header and paragraphs) or **text**. The app tells a document from a letter by itself: a PDF with sections of dated entries is a document, else one that reads as a letter is a letter. Before adding it, the user sees what was read and can read the same PDF as another kind.
2. **Places in the skill.** A capability that writes a document asks for files of one kind: `cv` asks for a "Document to tailor", `cover-letter` for a "Sample letter". The skill editor shows one place per such capability, with the library files of that kind and an upload that reads the PDF as the place needs it.
3. **Text as material.** Text can be pasted, uploaded as `.txt` or `.md`, or taken from any PDF with a text layer, whatever its layout (at most 20,000 characters a file). A skill has a "Materials" place, open to every skill and optional. Each line of its texts is one more fact about the user after the lines of About me: it goes to the model as data in the same place, under the same rules, and counts in the estimated cost. Text is never rendered.
4. **Files stay shared.** A file uploaded from a skill joins the library and is picked for that skill; other skills can pick it too. A file is not copied into a skill, so an updated CV is changed once.
5. **No migration.** Stored files stay valid: `kind` is `cv` or `letter` as before, shown as Document or Letter; `text` is a new kind. DOCX is left for later: reading its design is a separate piece of work.

## Consequences

- The words of the library are neutral; a place in a skill names its use ("Document to tailor"), and a pack may name it in its own words later.
- Files a skill picked for a capability it no longer has stay in the skill and do no harm, as before.
- Long materials make every request of the skill larger; a request over the model's context limit fails with the usual error.
