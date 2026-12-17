# ADR 0009: One document library, files picked in the skill

- Status: Accepted
- Date: 2026-12-17
- Amends: ADR 0004 decision 5 (shared library), PROJECT.md §9.2 and §9.3

## Context

The library showed two fixed sections, CVs and Cover letters, and a skill picked files from one list of checkboxes. That ties the library to job applications, while the app is meant for other uses too (ADR 0006, domain packs). The owner asked for a library that is not about job search, with files chosen where a skill needs them.

## Decision

1. **One list.** The library is one list of the user's PDFs, with no sections. A file carries how it was read: a **document** (header, sections, entries, as a CV) or a **letter** (header and paragraphs). The user chooses this on upload in the library.
2. **Places in the skill.** A capability that writes a document asks for files of one kind: `cv` asks for a "Document to tailor", `cover-letter` for a "Sample letter". The skill editor shows one place per such capability, with the library files of that kind and an upload that reads the PDF as the place needs it.
3. **Files stay shared.** A file uploaded from a skill joins the library and is picked for that skill; other skills can pick it too. A file is not copied into a skill, so an updated CV is changed once.
4. **No migration.** The stored format is unchanged: `kind` is `cv` or `letter` as before and is shown as Document or Letter.

## Consequences

- The words of the library are neutral; a place in a skill names its use ("Document to tailor"), and a pack may name it in its own words later.
- Files a skill picked for a capability it no longer has stay in the skill and do no harm, as before.
