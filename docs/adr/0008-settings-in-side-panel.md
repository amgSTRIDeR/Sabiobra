# ADR 0008: Settings live in the side panel

- Status: Accepted
- Date: 2026-12-17
- Amends: PROJECT.md §13 (Side Panel and Options)

## Context

Settings were a separate Options tab. To change the model, a criterion or a skill while reading a job, the user left the job page and came back. The owner chose to keep every setting in the side panel and to drop the Options page.

## Decision

1. **One place.** The gear in the panel header shows the settings in the panel; an arrow in its place returns to the run. Options no longer exists.
2. **Same tabs.** Model, Profile, Skills, Library and Allowed sites, as in variant B of the canvas page "Settings", in one column; two columns of fields only when the panel is dragged wide.
3. **Nothing is lost on a switch.** The run and the settings both stay mounted while hidden: a result in progress, its view and unsaved edits in any tab survive switching between them.
4. **Quiet themes while settings are shown.** The panel sets `data-view="settings"` on `<html>`; settings use the quieter tokens of variant B, the run keeps the Night look.
5. **No browser dialogs.** Deletion asks again in place instead of `window.confirm`, which a side panel cannot rely on.

## Consequences

- The narrow panel is tight for long instructions and the CV preview; they wrap and scroll.
- Links that opened Options (the setup line, "Add one in settings") open the matching tab in the panel.
- The `permissions.request` calls of Model and Sites now run from the panel; they still run straight from a click, as Chrome requires. This is checked by hand in Chrome.
