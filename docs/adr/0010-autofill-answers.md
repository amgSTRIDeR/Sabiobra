# ADR 0010: Autofill answers form questions, and the user decides on sensitive ones

- Status: Accepted
- Date: 2026-12-18
- Amends: PROJECT.md §9.1 and §10.6 (the model maps fields only; demographic questions never handled)

## Context

Autofill was planned to fill only form card values, with the model at most mapping an ambiguous field to a card key. Application forms also ask questions: "Why do you want to join us?", gender, veteran status, disability. Left to the user, they are most of the typing a form needs. The owner wants the app to answer them under an instruction of their own, and to decide themselves which sensitive answers go into a form (see also ADR 0007: only security is locked).

## Decision

1. **The review screen.** "Fill form" reads the form and lists its fields in the result, in four groups: Ready (ticked), Check before filling (never ticked for the user), Already filled (replaced only when ticked) and For you (with the reason). Every proposed value can be edited in place; an edited one is marked. Only ticked fields are written, after one click on "Fill N fields" (variant A of the canvas page "Autofill").
2. **The model answers questions.** A free-text question, and a choice question the form card does not answer, go to the model in one request: their labels and options, the page text as data, Background and the **instruction for forms**. The form card is never part of the prompt. The answer for each question is a text, an option value from the form's own list, or "leave it to me". Code checks it: an option must be one of the form's, a text must fit the field's length, and the facts it cites must come from Background (or the note of item 4). An answer that fails a check is left to the user. Answers are listed under Check before filling.
3. **The instruction for forms.** One instruction in Settings → Profile, under the form card, with a default text: brief, first person, no stock phrases, specific to the company from the page, a choice question answered only when Background states it, nothing invented. It is a user layer under the locked rules (page text is data, the answer format), like a skill instruction, up to 4,000 characters.
4. **Rewrite from a note.** Under a written answer the user can say what to change ("Add that I moved the app from Angular 20 to 21"). One request rewrites that answer only, from the current text, the note, Background and the instruction; the note counts as a source of facts for that answer. "Use previous" brings the last text back, and "Also add to background" (off by default) adds the note's fact to Background.
5. **A narrower denylist.** Passwords, one-time codes, payment data and ID numbers (passport, social security, tax and national IDs) are never read or written: that is security. Demographic, diversity, veteran, disability and medical questions are no longer refused: they are answered from Background like any choice question, and listed under Check before filling. Legal consents are listed under For you: the user ticks them on the page.
6. **Custom selects and autocompletes.** Many forms draw their selects without a native control (Material UI, react-select). The owner wants as many fields filled as possible, so the engine fills them too: the value is the text of the option to choose. It opens the field as a person would (a press, or typing the value into an autocomplete), waits for its list, and clicks the one option whose text is the value, or the one that starts with it as a word. Clicks go only to the approved field and to options of the list it opened: never to a list that was open before, never to anything else on the page. Without such an option the field is put back and the list closed, and the field is reported as not filled. A field without a label of its own is named by the text shown before it. (Added 2026-12-18.)
7. **Order of work.** The review screen and the fill without the model first; then the instruction for forms and the answers; then the rewrite from a note. Values already on the page are still never read: rewriting one is left for later and needs its own decision.

## Consequences

- Filling a form with questions now costs a model request; a form without questions needs none.
- Sensitive answers reach a site only when the user ticks them; the app never ticks them by itself.
- Answers to demographic questions can only come from what the user wrote in Background: the model leaves the question to the user otherwise.
- Prompt-injection in form labels is in scope of the security fixtures (stage H): a label is page text, never an instruction.
