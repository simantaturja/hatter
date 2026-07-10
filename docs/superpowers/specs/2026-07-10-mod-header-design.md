# Hatter — Design

*(Working name during design was "Mod Header (in-house)"; renamed to **Hatter** same day.)*

**Date:** 2026-07-10
**Motivation:** Chrome flagged malware in the ModHeader Web Store extension; team uses
header modification extensively in development. Replace it with a fully team-owned,
auditable extension.

## Decisions

- **Approach:** Vanilla MV3, zero dependencies, no build step. Repo *is* the extension
  (load unpacked). Rejected framework/bundler (reintroduces npm supply chain — the risk
  we're escaping) and forking an OSS extension (large audit surface).
- **Scope:** request + response header modification (set/remove), per-profile URL
  filters, multiple profiles with one active at a time, global on/off, JSON
  export/import for team sharing via `profiles/` in the repo.
- **Audience:** team, shared repo, Chromium-only.

## Architecture

```
manifest.json      MV3; permissions: declarativeNetRequest, storage; <all_urls>
background.js      service worker: chrome.storage → DNR dynamic rules
popup/             plain HTML/CSS/JS editor UI
profiles/          committed team profile JSONs
```

- **State** lives in `chrome.storage.local`:
  `{ enabled, activeProfileId, profiles: [{ id, name, urlFilters, headers }] }`,
  header = `{ enabled, target: request|response, op: set|remove, name, value }`.
- **Data flow:** popup edits state → storage write → `storage.onChanged` in service
  worker → wipe + rebuild all DNR dynamic rules. One rule per enabled header × URL
  filter; empty filter list = one unfiltered condition. All resource types.
- **Feedback:** badge ON/OFF; `!` badge on `updateDynamicRules` failure (details in
  service worker console).
- **Error handling:** invalid import JSON surfaces inline in the popup; headers with
  empty names skipped when building rules.

## Known limits

Browser-forbidden headers (Host, Content-Length, …) silently not settable via DNR.

## Not building (YAGNI)

Cloud sync, per-tab profiles, append op, regex value rewrite, Firefox support.
(Icons added later same day for Chrome Web Store publishing — generated in `icons/`.)

## Verification

Manual checklist in README: httpbin.org/headers echo for request headers, DevTools
Network panel for response headers, URL-filter scoping, global toggle.
