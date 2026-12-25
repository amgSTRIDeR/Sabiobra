# ADR 0005: Reading job sites without a click on the icon

- Status: Accepted
- Date: 2026-12-15
- Amends: `PROJECT.md` §12.1 (access to pages only through `activeTab`)

## Context

The side panel reads the open page through `activeTab`. Chrome grants it only when the user clicks the extension icon, uses its keyboard shortcut or a context menu item. The grant covers one tab and ends when the tab moves to another site. A click inside the side panel does not grant it. In practice the user clicks the icon again on almost every job page, and the panel can only say "click the icon".

Options:

| Option | How | Cost |
| --- | --- | --- |
| A. Allow a site | After one click on the icon the panel knows the site and offers "Always allow on this site"; `chrome.permissions.request` for that exact origin | One icon click and one confirmation per new site; job sites are few |
| B. Allow all sites, on request | One button in Options requests `https://*/*` at runtime | No clicks at all, but Chrome warns "read and change all your data on all websites", the Web Store reviews it more closely, and users trust it less |
| C. `<all_urls>` in the manifest | Access from installation | The same warning at installation; worst for a product that aims to be paid for |

Without access Chrome hides the tab's URL from the extension, unless it holds the `tabs` permission, whose warning reads as access to the browsing history. So the panel cannot offer to allow a site before the first click on the icon.

## Decision

1. **Option A.** After `activeTab` is granted on an https site, the side panel offers "Always allow on <host>". The request names that exact origin (`https://host/*`) and runs in the click handler. Later visits to the site are read without a click.
2. **Keyboard shortcut.** `_execute_action` with the suggested key Alt+Shift+J does what a click on the icon does. The user can change it in Chrome's shortcut settings; the panel shows the current one.
3. **What a grant allows.** The side panel reads an allowed site when it is open on it, as it does after a click on the icon. The text stays in the browser; nothing is sent until the user runs a skill. No content script runs on its own on allowed sites.
4. **Control.** Options → Sites lists the allowed sites with Remove. The model API origin is listed under Model, not here. Code never requests a wildcard or a site the user did not choose; http pages, Chrome pages and the Web Store are never offered. (Amended 2026-12-25, asked by the author: Settings → Allowed sites also offer "Allow all sites", one request for `https://*/*` made only from that click, with one line on what it means; while it is granted the header says "<host> · all sites allowed" without a per-site Remove, as Chrome cannot take one site out of it, and Settings remove it as a whole. It is the user's choice, like the grant of one site.)
5. **`activeTab` stays** for sites the user does not want to allow.

## Consequences

- Permissions in the manifest do not change: `optional_host_permissions: ["https://*/*"]` already exists for the Claude API and form frames. No new warning at installation.
- On a granted site the side panel shows access as soon as the page loads. (2026-12-17: the badge on the icon was dropped, as it covered the icon; the panel says whether the site is allowed always or for this visit, with "Always allow" when it can be. While the panel is open on a tab it cannot read, the icon breathes twice and keeps a small dot until a click; the panel holds a port to the background so the dot goes when it closes.)
- A preset list of common job sites and applicant tracking systems to allow from Options is possible later; it would ask for each origin by name, not for a wildcard.
