# Hatter

Team-owned Chrome extension for modifying request/response headers during development —
it puts hats (headers) on your requests. Built in-house after malware was found in the
ModHeader Web Store extension.

**Zero dependencies. No build step. No network calls. No telemetry.**
The entire extension is ~500 lines of plain JS you can audit in one sitting.

## Install

1. Clone this repo.
2. Open `chrome://extensions` (works in Chrome, Edge, Brave, Arc).
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select this folder.

Updates: `git pull`, then click the reload icon on the extension card.

## Usage

- Click the toolbar icon to open the popup.
- **Enabled** toggle turns everything on/off globally. Badge shows ON/OFF
  (`!` means the rule update failed — check the service worker console).
- One **profile** is active at a time. Create/duplicate/delete via the buttons,
  rename via the name field.
- Each header row: enable checkbox, Request/Response, Set/Remove, name, value.
- **Copy as curl** builds a `curl` command for the current tab URL with the active
  profile's enabled request headers (`remove` becomes curl's `-H 'Name:'` unset
  syntax; response headers skipped) and copies it to the clipboard.
- **URL filters**: one per line; the profile applies only to matching URLs.
  Empty = all URLs. Uses [declarativeNetRequest `urlFilter` syntax](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest#filter-matching-charactersets):
  - `*://*.dev.dngroup.cloud/*` — wildcard match
  - `||example.com` — domain and subdomains
  - `|http://localhost` — prefix match

## Sharing profiles with the team

- **Export profile** downloads the active profile as JSON — commit it under `profiles/`.
- **Import profile(s)** accepts a single profile object, an array, or `{ "profiles": [...] }`.
- See `profiles/example.json`.

## Known limits

- Browser-forbidden headers (`Host`, `Content-Length`, and a few others) cannot be
  set; Chrome silently ignores them.
- Rules apply to all resource types (documents, XHR/fetch, scripts, websockets, …).
- Does not affect other extensions' traffic handling.

## Verify it works

1. Load unpacked, add a request header `X-Test: hello` with no URL filter.
2. Visit <https://httpbin.org/headers> — response body must echo `X-Test: hello`.
3. For response headers: set `X-Resp-Test: hi` (target Response), reload any page,
   check DevTools → Network → the request → Response Headers.
4. Add URL filter `||httpbin.org`, confirm header still applied there but absent
   on other sites.
5. Toggle Enabled off, reload — headers gone, badge shows OFF.
