# Side panel design

Agreed on 2026-12-16, built on 2026-12-17. The mockup is a design canvas on claude.ai (artifact `E5qirEXj28NkmqRRP7bSVy`), owned by the project owner. The page "Redesign" has the chosen variant C (`RC-Ready`, `RC-ReadySelected`, `RC-Result`). The page "Night" has the colours, the logo and the Day theme of every screen.

## Principles

- Calm and friendly: no alarm marks. A result that does not fit is shown in a soft clay red, never as an error (decided 2026-12-18).
- Few frames and little text. Zones are set apart by background and spacing, not borders. Details go under "Details".
- The block the user acts on stands out; the rest stays quiet.

## Layout: two steps

1. **Skills.** One row per skill (variant A of the canvas page "Skills", decided 2026-12-19): the skill's icon on a tile, its name and under it its steps; a click on the row runs it. Large six dots in the right corner, in a grab zone as tall as the row and set off by a hairline, drag the row to another place (changed 2026-12-19: a small handle that showed only on hover was hard to catch, and a separate run button was not liked); the row stays as a dashed place and a cue line shows where it lands; the up and down arrows on the dots move it from the keyboard. A quiet round pencil and a round bin before the dots show on hover or keyboard focus: the pencil opens the skill's screen, the bin asks in the row before it deletes (the library files stay; ochre, never red). There is no Skills tab (ADR 0011, 2026-12-20): "+ New skill" in the zone's head opens the templates. The order is saved at once over the saved skills, never over an unsaved edit on a skill's screen. A skill that cannot run (a missing file) has an ochre tile, says what to fix in place of its steps, and opens its screen when clicked. The icon is the one the user chose, else the icon of the skill's last step: fit → target, CV → page, letter → envelope, text → bubble; the set has 20 line icons drawn for Sabiobra. They stay above the result, so another skill runs with one click. The panel never names the subject before the page is read.
2. **Result.** Whatever the skill made, read top-down as a timeline on a thin line:
   - "Read the whole page" or "Read the selection", with the subject "what · who" from the pack (ADR 0006); for jobs, job title · company, else the page title;
   - Fit: the verdict beside a ring of every check (conditions, criteria, requirements), a segment per status in proportion to its count (decided 2026-12-21, built 2026-12-24): the ring and its legend count a gap and a missed nice to have apart, as the Criteria and Skills lines mark them, "not met" kept for a failed condition or a dealbreaker; order not met, gap, nice to have, met, unclear, skipped; not met clay, gap ochre, nice to have grey (outlined keys, as their marks; both in the legend only when there are any), met grass, unclear grey, skipped faint; the score unchanged (both give 0), with the overall score in its middle in the verdict's colour (code weighs a condition or dealbreaker 3, important 2, nice to have 1, a required skill 2, a preferred one 1; unclear counts half; skipped is left out; canvas page "Workspace", 2026-12-19). Under them, two to four key points picked by code, in the order of statuses, each with its status mark, its name, the quote or reason and where it comes from (Condition, Dealbreaker, Important, Required skill), opening that check on a click: conditions and dealbreakers not met, then unclear, required skills missing, gaps in important criteria, at most three, then one strength (a dealbreaker met or a required skill shown); a job with little against it is filled to three with strengths and what is unclear (2026-12-19). Criteria open in three groups, Dealbreaker, Important, Nice to have; only dealbreakers decide the verdict, so an important criterion not met is a "gap" (ochre outlined minus) and a nice-to-have not met is "nice to have" (grey; called "no bonus" until 2026-12-25), and the Criteria line shows them only when nothing worse is there; for "not a fit", the condition or criterion that decided it comes first among the key points, then what was not checked after it, and the parts the skill did not write because it stops when the job is not a fit (no separate empty steps for them); then one line per check (Eligibility, Criteria, Skills) with a status mark (tick, question, cross, dash) for the worst of its items and its counts, opening to its items and counts in one order everywhere (not met, met, unclear, not checked; decided 2026-12-19), each with its level (a criterion's level, Required or Preferred for a skill) and reason; unclear is grey, only the verdict uses ochre; the line that decides the verdict is open, Skills when the job fits. The Skills line has soft marks only, as the skills never decide the verdict: a gap with "N missing" when a required skill is not shown, no bonus with "N preferred missing", else unclear, else a tick; not matched keeps an empty mark; inside, a missing required skill is a gap and a missing preferred one is no bonus (2026-12-19). The skills score is a neutral bar, never in the colour of the verdict (page "Fit result" of the canvas, variant B, 2026-12-18); then "Job details";
   - CV: the whole tailored CV (no scroll of its own: the panel scrolls) with its changes marked, each part, name and headings included, edited in place by a click (Done, Cancel, Use original, Add a line below, Delete; Enter applies, Escape cancels), and its download.

   A part the skill did not make is not shown: a skill may check fit without a CV, or write a CV without checking fit. Fit and CV are not separate steps.

## Autofill

Variant A of the canvas page "Autofill" (chosen 2026-12-18, ADR 0010). Under the skills, after a hairline, "A form on this page?" with a round "Fill form" button like "Always allow". It reads the form; the result shows "Read the form" (fields · host), then "Fill": a hint that values are edited by a click, groups with a faint uppercase label and a count (Ready, Check before filling with its hint, Already filled with "Replace with", For you with the reason), rows of a checkbox, the label and the value in place, a blue bar on a value the user changed, a lime bar on an answer the model rewrote; one quiet line that filling can start the site's scripts and nothing is submitted; "Fill N fields", the one lime element. After the fill: "Filled" with a tick or a grey question per field and what is left for the user; when the page changed, "The form changed" with "Read the form again" and nothing written. While the form is read and answered, the ring of the run (0/2, 1/2) with shimmering outlines of rows. Rows put the value under the question in a narrow panel and in a second column from about 460 px of the panel; long text wraps. An answer the model guessed has a faint "· guess" after its question. "Fill N fields" and "Read the form again" sit in a footer that stays at the bottom of the panel. Under a free-text answer, "Change with a note" ("Answer with a note" for an empty one under For you) opens a note, "Also add to background" (off) and "Rewrite"; after it, "Use previous". Under a CV upload, "Tailor a CV" with the skill run last, a list of the others when there are more, progress with Stop in the row, then "For this job · Review the CV"; the review shows the CV step over the form with "← Back to the form". At the top of Fill, "For <job> · Not this job" when there is a current job.

## Current job

A quiet line under the header, above the skills: a faint "JOB" label, the job's title · company, what is ready ("CV · letter ready"), "Open" when it is not the shown result, and × to put it away (ADR 0010). It shows on every page, so the form page shows which job its answers and CV are for.

## Reading the page

The page is read when a skill runs, not when the panel opens. The text selected on the page is used when there is any; there is no switch. In the header, one quiet line says what a skill will read, with the hint after a dot; it has no surface of a control, so it does not look like a switch. Its value sits in a dashed frame, in the cue colour for the selected text. There is no icon.

| State | Sentence | Hint |
| --- | --- | --- |
| No selection | Runs on [the whole page] | · select text to narrow it |
| Text selected | Runs on [the selected text] | · clear it to use the whole page |

The "Captured text" preview moves under "Details".

## Header

Two quiet parts above the tabs, the same on every tab, while the tab can be read (decided 2026-12-19): first what a skill will read ("Runs on the whole page" or "the selected text", with its hint), then the site's access ("<host> · always allowed" with Remove, or "this visit only" with Always allow). They sit at the two ends of one line when they fit with at least 48 px between them, else one under the other. Without access there is no header; the run shows the way to give access. Above both, on every tab and with or without access, "Profile" and a select of the profiles with "Manage profiles…" last, which opens the Profile tab (ADR 0011); it is disabled while a skill runs. The header has no buttons: Settings are a tab, and the theme is chosen there.

## Tabs

Under the header: Run · Profile · Library · Settings. Run is the skills and the result, and a skill's screen opens from it with Run still selected; the other tabs hold forms and use the quiet settings tokens. Settings hold Theme first, then Model and Allowed sites. Theme: System (the default, following the computer's colours as they change), Dark (Graphite) or Light (Day), three choices in one segmented row. Every tab stays mounted, so a switch never drops unsaved edits. Chrome already shows the name, "Sabiobra – Application Assistant", and the logo (Logo A, a zorzal on a lime square) above the panel, so the panel does not repeat them; the logo is the extension icon.

### Skill screen

Opened from Run (ADR 0011; the Skills tab of 2026-12-19 is gone): by a row's pencil, by a skill that cannot run, or by "+ New skill", which opens a sheet of templates as cards with their steps, Blank last; Create opens the new skill on its screen. It uses the quiet settings tokens.

The skill screen: "‹ Run", the name as the title, and ⋯ for Duplicate and Delete. What stops the skill from running sits in an ochre box on top. Then numbered sections, each a framed group with a short summary by its title: 1 Name and icon (the icon button before the name opens the set; "By steps" lets the icon follow the last step), 2 Steps, then Criteria for a skill with Check fit (the editor that was in Profile, unchanged, with "Copy from a skill…"; ADR 0011), Starts from (the files of each place), CV rules (only for a CV, folded behind "Change"), Instruction with its cost; the numbers follow the sections shown. While something is unsaved, "Unsaved changes" with Undo and Save stays at the bottom; leaving the skill then, by "‹ Run" or another skill's pencil, asks first to discard the changes or keep editing.

## Themes

| Token | Graphite (dark) | Day (light) |
| --- | --- | --- |
| bg | #17191C | #F2F1EC |
| surface | #22252A | #FFFFFF |
| surface2 | #2B2F35 | #E8E6E0 |
| line | #33373D | #DAD8D1 |
| text | #EDEDE8 | #1C1D1F |
| muted | #A3A8AE | #575A61 |
| faint | #8B9096 | #6A6D74 |
| cue (current action) | #C8F560 | #1C1D1F |

Accent: lime #C8F560.

Statuses:

| Status | Colour | Text on Day |
| --- | --- | --- |
| fits | muted grass #8DB36B | #3B6420 |
| check before applying | ochre #D4A84B | #7E5A0E |
| not a fit | soft clay red #D9837A (Graphite), #C2645A (Day) | #9A3C32 (Graphite text #E8A097) |

## Implementation notes

- Seeing a live selection before a run needs access to the tab. Without an always-allowed site, the hint shows the default text, and after navigating the user clicks the icon again (ADR 0005).
- UI texts stay in English (§2.2). Labels such as "Check before applying" come from the pack.
- The panel asks the tab whether text is selected when the pointer enters the panel or the panel is shown; only a yes or no leaves the page.
- The CV step has no card of its own (2026-12-17): one muted line above the document (file · changes · edits · length; why this CV was picked on hover of the file name), the white document, a legend of small colour squares with one faint hint line ("Click a line to edit it"), then "Download PDF", the one lime element. Notes come after it, only when there is something to say: a close pick of the CV, a CV much longer than its base, changed facts (ochre text when they block the download), then "Tailor another CV" as one row with its list.
- Tooltips are the panel's own, not the browser's title: soft, in the raised colour of the theme (surface2 with a line border), easing in after 0.35 s and going at once, kept inside the panel. A skill that cannot run still shows why.
- Marked lines of the CV and letter previews (2026-12-18, the faint tints and the dotted underline of "Moved" were hard to see): a solid 3 px bar on the left, in the margin so the text stays in place, over a tint of the same kind: changed lime (bar #7FA61A, tint #E2F3A8), added green (#3F8F2A, #C9E7AD), moved grey (#8A8F98, #ECEEF1), edited by the user blue (#4F6F99, #D6E2F1). The legend squares show the same bar and tint. Hovering or focusing a marked line shows its base version under it, in a dark tooltip headed "Was" that keeps its bold text and the layout of an entry; it eases in after 0.3 s, moving 3 px, and goes at once; there is no browser title. The labels come from the pack with stage P.
- Access to the tab is a quiet line in the header, not a badge on the icon: "<host> · always allowed" with a grass dot and a quiet "Remove" (text, no cross), "<host> · this visit only" with an "Always allow" button that looks like a skill button but round; both buttons are 30 px high, so the line does not move when one replaces the other. Without access the skills zone and the result are hidden; the panel shows only a raised block (a tab switched back to shows what it had at once; a new tab or page shows the outline of the skills zone, shimmering softly after 0.15 s, until its access is known), which eases in once: a drawn piece of Chrome's toolbar (address "sabiobra.com", Chrome's puzzle icon traced from Chrome) where a pointer moves to the Sabiobra icon and clicks it, again and again with a rest between; when Chrome says the icon is not pinned (`action.getUserSettings`), the pointer opens the puzzle menu and clicks Sabiobra there, and the text asks to pin it. Under reduced motion the pointer rests where it clicks. Then "Click the Sabiobra icon to read this page" and the shortcut (canvas page "Workspace", 2026-12-19). While the panel is open on such a tab, the toolbar icon breathes twice (scale 1 → 0.84 → 1, about a second) and then keeps a small ink dot on a white ring in its top-right corner, until the tab can be read or the panel closes.
- The fonts of the mockup (Space Grotesk, Inter) are not bundled: the panel uses them only when installed and falls back to the system font, since an extension page loads no web fonts from the network.
- The user checks the panel by hand in Chrome in both themes.
- In settings, a skill's instruction grows with its text (`field-sizing: content`), with no scroll of its own. About me is a list of facts in one field: each fact a row with a cue-coloured dot in its vertical centre (hollow while empty) and a hairline between rows, growing as it wraps. Enter starts the next fact, Shift+Enter stays in the fact, Backspace at the start joins the fact before, arrows move between facts, and a pasted text with several lines becomes several facts. It is stored as before, a fact per line, which is what the model cites.
