# Canopy

> **This repository is archived.** The browser extension now lives in a private repository and is published in the Chrome Web Store as [Pólen](https://chromewebstore.google.com/detail/fjkncjpmpfaokcpogiilmnacmakkbmka). The daemon stays on npm as `@arvoretech/canopy`.

**Let AI agents drive the browser you already use — in their own tabs, next to yours, where you can watch every move.**

[![License: MIT](https://img.shields.io/badge/License-MIT-F59E0B.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%E2%89%A520-3C873A.svg)](https://nodejs.org)
[![MCP](https://img.shields.io/badge/MCP-streamable%20http-6366F1.svg)](https://modelcontextprotocol.io)

Canopy is a local daemon (MCP + CDP) plus a browser extension. Agents like Claude Code, Codex
and Cursor open their own tabs in your real browser — with your logins — while you keep working
in yours. Every action shows a visible AI cursor on the page, streams to a live cockpit, and is
recorded frame by frame so you can replay it later.

![The Canopy cockpit: four agent tabs streaming live, with the action log on the right](docs/cockpit.png)

## Why

Headless automation throws away the thing that makes browser agents useful: **your session**.
You are already logged into the admin panel, the CRM, the ticketing system. Canopy drives *that*
browser instead of a clean-room Chromium — and pays for the privilege with observability, because
an agent acting with your cookies is something you should be able to see and stop.

Three properties it is built around:

- **Two lanes.** Agent tabs open in the background and never steal focus. You are not handing
  over the machine — you are working alongside it.
- **Nothing invisible.** Driven tabs get a dimming veil with light flowing around its edge, a
  persistent "Agent in control" pill, an `AI ·` title prefix and a sparkle favicon. The cockpit
  mirrors it live.
- **Reversible.** Every driven tab has *Take over* and *Stop* one click away, in the page itself
  and in the cockpit.

## How it compares

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/compare-dark.png">
  <img alt="Capability matrix comparing Canopy with ego lite, Claude in Chrome, BrowserOS, Browser MCP and mcp-chrome, Playwright and Chrome DevTools MCP, and Browserbase and Steel. Canopy is the only one that runs inside Arc, guards human input on driven tabs, ships a live cockpit and stores replays locally; it is behind on stable refs, shadow DOM reach and Windows/Linux support." src="docs/compare-light.png" width="100%">
</picture>

The row nobody else fills is **your real browser, no CDP port**. Because the extension goes through
`chrome.debugger` instead of `--remote-debugging-port`, Canopy runs inside Arc — where
[Claude in Chrome](https://code.claude.com/docs/en/chrome) (Chrome only), Playwright MCP and
Chrome DevTools MCP do not go.

The closest project in spirit is [ego lite](https://github.com/citrolabs/ego-lite), which reaches the
same two-lane conclusion from the other end: it ships its own browser and asks you to migrate into it,
and buys real things with that — refs that survive a DOM reshuffle, shadow-DOM and cross-origin iframe
reach, no "is being debugged" banner. Canopy is the other side of that trade: keep the browser you have,
accept a thinner page model. [BrowserOS](https://www.browseros.com/) forks Chromium for the same
independence; [Browserbase](https://www.browserbase.com/) and [Steel](https://steel.dev/) have the
observability but in a clean-room cloud browser, without your session.

And prompt injection is not going to be fixed — OpenAI has said as much, and independent tests of the
agentic browsers keep confirming it. If the attack has no patch, the honest mitigation is auditability:
watch it live, replay it after, both from your own disk. That is the column Canopy is actually built for.

<details>
<summary>Where these claims come from</summary>

- ego lite — [repo](https://github.com/citrolabs/ego-lite) · [site](https://lite.ego.app/) (MIT, macOS, Spaces, skill-based, no MCP, no replay)
- Claude in Chrome — [Claude Code docs](https://code.claude.com/docs/en/chrome) (Chrome only, side panel, own tab group, paid plans)
- BrowserOS — [site](https://www.browseros.com/) · [releases](https://github.com/browseros-ai/BrowserOS/releases) (Chromium fork, 11+ providers, local models)
- Browser MCP — [Chrome Web Store](https://chromewebstore.google.com/detail/browser-mcp-automate-your/bjfgambnhccakkhmkepdoekmckoijdlc) · Chrome MCP Server — [repo](https://github.com/hangwin/mcp-chrome)
- Chrome DevTools MCP — [announcement](https://developer.chrome.com/blog/chrome-devtools-mcp) · [focus-stealing issue](https://github.com/ChromeDevTools/chrome-devtools-mcp/issues/2290)
- Browserbase — [session live view](https://docs.browserbase.com/platform/browser/observability/session-live-view) · Steel — [comparison](https://steel.dev/blog/steel-vs-browserbase-a-practical-comparison)
- Prompt injection in agentic browsers — [AI browser security risks](https://research.aimultiple.com/ai-browser-security/)

Checked August 2026. Corrections welcome — open an issue if a row is wrong or has gone stale.
</details>

## Quick start

Requires Node ≥ 20. The daemon itself is portable; the `--launch-chrome` helper in Option A is
macOS-only for now (see [Limitations](#limitations)).

```bash
npx @arvoretech/canopy setup   # mints the token, registers the MCP server in Claude Code, installs the skill
npx @arvoretech/canopy         # starts the daemon
```

`setup` is idempotent; add `--launchd` (macOS) to also start the daemon at login. If you don't
use Claude Code, `setup` prints the equivalent `claude mcp add` command so you can adapt it to
your agent — the MCP endpoint is `http://127.0.0.1:4664/mcp` with
`Authorization: Bearer $(cat ~/.canopy/token)`. (Or from a clone: `pnpm install && node bin/canopy.js`.)

The daemon mints a token at `~/.canopy/token` on first run and requires it on every route and
socket (see [Security model](#security-model)). Then open the cockpit at
**http://127.0.0.1:4664/** and ask your agent to do something on a website.

If you use the browser extension, pair it once — run `canopy pair`, then paste the code into the
extension's **Details → Extension options**. The extension will not talk to an unpaired daemon,
which is what stops another local process from taking the bridge and, with it, the debugger on
every tab in your browser.

Or skip the code. Canopy can register a native messaging host, a small local program the browser
starts on the extension's behalf, which proves the pairing secret to the daemon for it. The daemon
registers it on every start for the extension ids it knows; for an unpacked extension, give the id
once with `canopy install-native-host --ext-id <id>` (the options page shows the id and the exact
command). The extension tries the native host first and falls back to the pairing code, so nothing
changes for a browser that never got the host.

If the browser is closed when an agent asks for a tab, the daemon launches it in the background
(Arc or Chrome, macOS) and waits for the bridge to come up — no manual step.

The same binary is also a small CLI against a running daemon:

```bash
canopy setup                 # one-shot install: token, Claude Code MCP + skill (--launchd: start at login)
canopy pair                  # print the code that pairs the browser extension
canopy install-native-host --ext-id <id>   # let that extension connect with no pairing code
canopy uninstall-native-host # remove the native host from every browser
canopy status                # connected browser + open agent tabs
canopy open https://example.com --label "checking something"
canopy tabs
canopy screenshot t1 out.png
canopy close t1
```

### Embedding Canopy in an app

A desktop app can run the daemon inside its own process and register the native host with its own
binary, so the person never installs Node or types a pairing code:

```js
import { createRequire } from 'node:module'
import path from 'node:path'
import { startDaemon } from '@arvoretech/canopy/daemon'
import { installNativeHost } from '@arvoretech/canopy/native-host'

const require = createRequire(import.meta.url)
const cliPath = path.join(path.dirname(require.resolve('@arvoretech/canopy/package.json')), 'bin', 'canopy.js')

const daemon = await startDaemon({ port: 4664, cdpUrl: null })
installNativeHost({ cliPath, nodePath: process.execPath, nodeEnv: { ELECTRON_RUN_AS_NODE: '1' } })
await daemon.close()
```

- `cdpUrl: null` leaves the remote debugging port alone: the daemon waits for the extension only.
- `nodeEnv` goes into the host launcher. `ELECTRON_RUN_AS_NODE=1` lets an Electron app run the host
  with its own executable, which needs the `RunAsNode` fuse left on.
- There is one native host and one port per machine. Before starting a daemon, check whether
  `GET http://127.0.0.1:4664/status` answers with the token from `~/.canopy/token`, and use that daemon
  if it does.

The daemon reaches a browser two ways and accepts both at once. When the extension is connected it
wins, because only that path can group tabs and work without a CDP port.

### Option A — a dedicated test browser

Branded Chrome 137+ ignores `--load-extension`, so the dev browser is Chrome for Testing:

```bash
pnpm dlx @puppeteer/browsers install chrome@stable --path ~/.canopy/browsers   # once
node bin/canopy.js --launch-chrome
```

This launches in the background (`open -g`, so it does not steal focus) with the extension loaded
and a separate profile under `~/.canopy/chrome-profile`. Best for trying Canopy out without
pointing it at your logged-in session.

### Option B — your real browser (Arc, Chrome)

1. Install [Pólen from the Chrome Web Store](https://chromewebstore.google.com/detail/fjkncjpmpfaokcpogiilmnacmakkbmka).
   Pólen is the name of the extension (Canopy Bridge up to 0.6.1); Canopy is the daemon. To run it from a
   clone instead, go to `arc://extensions` (or `chrome://extensions`) → enable **Developer mode** →
   **Load unpacked** → pick `extension/`.
2. The extension badge reads `on` once it reaches the daemon.
3. That's it. Agents now drive your real browser through `chrome.debugger` — no
   `--remote-debugging-port`, no separate profile, your logins intact.

The extension path is the interesting one: because it uses `chrome.debugger` rather than a CDP
port, it works in browsers that never expose one — which is how Canopy runs inside Arc.

## What you see while an agent works

Agent tabs are grouped into an amber **AI** tab group, titled `AI · <page title>`, with a sparkle
favicon. On the page itself: a frosted veil with a slowly drifting dot lattice, an aurora of warm
light breathing along the viewport edges, the AI cursor visible the whole time the agent owns the
tab (not just during actions), and a pill naming the current task:

![A Wikipedia page under agent control, dimmed, with the "Agent in control" pill](docs/overlay.png)

While the agent owns a tab, **human input on that page is blocked** — clicks and keystrokes are
swallowed so you can read over the agent's shoulder without fighting it for the cursor. The pill's
*Take over* and *Stop* buttons stay clickable, and they are how control changes hands:

- **Take over** — the agent's next tool call on that tab fails with an explicit "the user took
  over" error, telling it to stop and check in with you.
- **Stop** — same, but signals you want the whole task halted.
- **Hand back** — the pill stays visible while you hold the tab (even across navigations) so you
  can return control to the agent right from the page, or from the cockpit.

Merely *focusing* an agent tab does not pause it. That is deliberate: the input guard already
makes watching safe, so control only moves when you actually ask for it.

## MCP tools

| Tool | What it does |
|---|---|
| `browser_status` | Connected browser, sessions, open agent tabs, cockpit URL. Call it first. |
| `session_start` / `session_end` | One named session per task — its own tab group and its own recording. |
| *header* `X-Canopy-Session: <name>` | Sent on `/mcp` or REST, names the default session for that client — `browser_open` without `session` lands there, the session is created on first use, and the tab budget (`CANOPY_MAX_TABS_PER_SESSION`, 8) counts per session. Open the cockpit at `/?session=<name>` to watch only that client. |
| `browser_open` | Open a background tab; returns its id plus a snapshot with `[ref]` numbers. |
| `browser_tabs` | List the agent's tabs (never yours). |
| `browser_navigate` | Navigate an existing tab. |
| `browser_snapshot` | Interactive elements as numbered refs — the cheap alternative to screenshots. |
| `browser_act` | `click` · `fill` · `press` · `scroll`, each with the animated cursor and keystroke HUD. Refuses hidden or covered refs, and reports what changed. |
| `browser_read` | Page text. |
| `browser_eval` | Run JS in the page — *code mode*, see below. |
| `browser_wait` | Wait `until` a selector, text, JS expression or `load`. |
| `browser_screenshot` | PNG at 1:1 with CSS pixels, so coordinates read off it are valid click targets. |
| `browser_console` | Console errors, uncaught exceptions and failed/4xx-5xx requests — why a page "just does nothing". |
| `browser_resize` | Emulate a viewport (`phone` · `tablet` · `desktop` · `wide`, or explicit size) without touching the user's window. |
| `browser_requests` / `browser_request_body` | Inspect the XHR/Fetch the page made, and their responses. |
| `browser_close` | Close a tab. |

A REST mirror of the same surface lives on the daemon (`/status`, `/tabs`, `/tabs/:id/act`, …) if
you would rather drive it with `curl`. `skills/canopy/` packages the usage patterns below as a
Claude Code skill.

### Failures are not silent

The expensive failure mode in browser automation is not the error — it is the step that returns
successfully and does nothing. A dead API host behind a swallowed `catch`, a click that lands on a
modal still hidden in its portal, a 401 that leaves the page exactly as it was. The agent moves on,
and finds out ten steps later. So Canopy makes each of those visible at the moment it happens:

- Console errors, uncaught exceptions and failed or 4xx/5xx requests are captured per tab and
  **injected into every snapshot and every action result** as a `⚠` block — no extra call needed.
  `browser_console` has the full log.
- A navigation that never resolved is reported as `⚠ THE PAGE DID NOT LOAD: net::ERR_NAME_NOT_RESOLVED`
  instead of a clean snapshot of Chrome's error page.
- Snapshots omit elements that are not really on screen — inside `aria-hidden`, `inert`, a
  zero-opacity wrapper — and `browser_act` refuses a ref that is hidden or covered, naming whatever
  sits on top of it.
- Every action returns an `after:` line (`text changed`, `interactive elements 4 -> 6`,
  or `NO CHANGE DETECTED`), so "the click worked" is an observation rather than an assumption.

## The cheap path: code mode and API mining

Clicking through a UI burns tokens — a snapshot per step, a screenshot when you are unsure. Two
patterns are roughly an order of magnitude cheaper, and Canopy is shaped to make them easy.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/cost-dark.png">
  <img alt="Measured cost of reading the Hacker News front page through Canopy: browser_snapshot 6,446 tokens, browser_read 1,069 tokens, browser_eval in code mode 1,060 tokens for the same 30 stories already structured. Read calls take 29–56 ms; an animated action takes about 520 ms." src="docs/cost-light.png" width="100%">
</picture>

**Code mode** — one `browser_eval` replaces ten `browser_act`s:

```js
(async () => {
  const rows = [...document.querySelectorAll('tr.item')]
  return rows.map(r => ({
    name: r.querySelector('.name')?.innerText,
    price: r.querySelector('.price')?.innerText
  }))
})()
```

**API mining** — the page is already talking to an API with your cookies. So: do the UI action
*once*, find the call it triggered, then skip the UI entirely.

1. `browser_requests { tab, filter: "api" }` — what XHR/Fetch did this page make?
2. `browser_request_body { tab, request }` — what does the response look like?
3. `browser_eval` with `fetch(url, { credentials: 'include', … })` — same session, no clicks.

For anything repetitive — pagination, bulk edits, polling a job — this turns a 40-step click
sequence into one request. Canopy enables `Network` on `about:blank` *before* the real
navigation, so the page's very first API calls are captured too.

## Architecture

| Piece | Role |
|---|---|
| `src/daemon.js` | HTTP on `127.0.0.1:4664`: cockpit `/`, MCP `/mcp`, REST, WebSockets `/ws` (cockpit) and `/ext` (extension) |
| `src/core.js` | Sessions, tabs, actions with the animated cursor, ref snapshots, network capture, screencast |
| `src/cdp/*` | Two interchangeable transports: a direct CDP port, and a bridge through the extension |
| `src/overlay.js` | In-page presence: veil, pill, AI cursor, keystroke HUD, title and favicon badging |
| `src/snapshot.js` | DOM → numbered interactive refs (password values are never captured) |
| `src/recorder.js` | Append-only action log + JPEG frames per session |
| `extension/` | MV3 service worker: tab lifecycle, CDP without a port |
| `cockpit/` | Live Feed (tiles + action log) and Flight Recorder (scrubbable replay) |

Screencast only runs while someone is actually watching the cockpit; otherwise frames are sampled
sparsely, because `captureScreenshot` on N tabs is the one real background CPU cost.

## Recordings and replay

Every session writes to `~/.canopy/sessions/<id>/` — a JSONL action log plus JPEG frames. They are
plain files: grep them, diff them, delete them. The cockpit's **Flight Recorder** tab replays a
session on a scrubbable timeline, filterable by tab, so "what did the agent actually do at 14:32"
has an answer.

## Agents that run somewhere else

The daemon and the agent do not have to share a machine. Anything that lands port 4664 on the
agent's loopback works — `ssh -R 4664:127.0.0.1:4664 you@remote`, a VPN address, a port forwarded
into a container or a pod. On the far side it is an ordinary local connection:

```bash
claude mcp add --scope user --transport http canopy http://127.0.0.1:4664/mcp \
  --header "Authorization: Bearer $(cat ~/.canopy/token)"
```

Two things have to hold. The token travels with the agent — it is what the daemon checks, so copy
the file (mode `0600`) or paste it into the header. And the `Host` the daemon sees stays loopback,
which a forwarded port gives you for free; putting a reverse proxy in front instead means
`CANOPY_PUBLIC_HOST`, as in cloud mode below.

What does not move is the cockpit: the browser, the recordings and the live view stay on your
machine, so an agent on the other side of the world drives tabs you can watch, take over and stop
from your own screen. Cloud mode, below, is the opposite trade — the browser moves too, for when
nobody is at the screen.

## Linking a web app

A web app can drive the browser without anything installed on the computer except the extension.
The extension runs the same controller and the same tools as the daemon, and opens its own
WebSocket to the app's server. The local daemon keeps working beside it: each side only sees and
touches the tabs it opened.

Only one site can ask: the Pólen server on the options page. The default is the first `https`
origin of `externally_connectable` in `extension/manifest.json`, so a fork changes it in one place.
The person can type another address, `https` or loopback `http`. It counts only after they confirm it
in the extension's own window and the browser asks them to allow that one origin. A loopback origin
that is not the chosen server is accepted only by an unpacked extension, for development.

From a page on the default server:

```js
const ask = message => new Promise(resolve => chrome.runtime.sendMessage(extensionId, message, resolve))

const begin = await ask({ t: 'link.begin' })
// The extension opens its own window: "Let polen.example.com use this browser?" Nothing happens
// without Allow. On Allow it creates a P-256 key that never leaves the extension.
// begin = { ok: true, publicKey: { kty, crv, x, y }, browser, version }

const { device } = await registerOnYourServer(begin.publicKey)
await ask({ t: 'link.finish', device, url: 'wss://polen.example.com/gateway/browser/connect' })

await ask({ t: 'link.status' })   // { ok, linked, device, state: 'connecting' | 'connected' | 'idle' }
await ask({ t: 'link.forget' })   // unlinks and closes the tabs the link opened
```

`externally_connectable` is fixed when the extension is packed, so on a server the person typed
`chrome.runtime` is not there. The extension puts `page-bridge.js` on that origin instead, and the
same messages go through `window.postMessage`. The bridge marks the page with a
`data-polen-extension` attribute on `<html>` before any page script runs, so the page knows at once
whether to ask:

```js
const ask = message => new Promise(resolve => {
  const id = crypto.randomUUID()
  addEventListener('message', function answered(event) {
    if (event.source !== window || event.data?.polenExtension !== 'answer' || event.data.id !== id) return
    removeEventListener('message', answered)
    resolve(event.data.answer)
  })
  postMessage({ polenExtension: 'ask', id, message }, location.origin)
})
```

The link address must be on the same host as the page, `wss:` for `https:` pages. The person can
unlink a site at any time on the extension options page.

**Connecting.** The extension connects to the link address with four query parameters: `device`,
`ts` (Unix seconds), `nonce` and `sig`. `sig` is an ECDSA P-256 / SHA-256 signature, base64url,
over:

```
canopy-link/v1\n<host><path>\n<device>\n<ts>\n<nonce>
```

Verify it before upgrading the socket. The package ships the check:

```js
import { verifyConnectUrl } from '@arvoretech/canopy/remote-link'

const result = await verifyConnectUrl({
  url: `wss://${request.headers.host}${request.url}`,
  publicKeyFor: async device => /* the { x, y } you stored at registration, or null */,
  firstUse: async (nonce, expiresAt) => /* true the first time a nonce is seen */
})
// { ok: true, device } or { ok: false, reason: 'expired' | 'bad_signature' | 'replayed' | ... }
```

**Messages.** JSON, one per frame.

| From | Message | Meaning |
| --- | --- | --- |
| extension | `{ t: 'hello', protocol, browser, version, tools }` | Sent once on connect. `tools` are the MCP tool definitions (name, description, JSON Schema). |
| server | `{ t: 'call', id, tool, args, session }` | Run a tool. `session` groups tabs the way `X-Canopy-Session` does. |
| extension | `{ t: 'result', id, content, isError }` | MCP-style content. Bad arguments come back as `isError: true`. |
| server | `{ t: 'ping' }` | Send one at least every 60 s; the extension answers `{ t: 'pong' }` and reconnects after 70 s of silence. |

Close the socket with code `4401` or `4403` when the device was removed: the extension forgets the
link and stops reconnecting. Any other close is retried with backoff.

## Google Meet button

In a Google Meet call the extension shows a "Call Pólen" button next to the call controls. It needs
neither the daemon nor a linked browser, only a server that answers these routes, with the person's
login cookie. Every request carries `x-moss: 1`, which a page cannot add across origins without a
preflight.

| Request | Answer |
| --- | --- |
| `GET /gateway/meetings` | `200 { allowed }`. Asked when a call opens. It does not say which call. |
| `POST /gateway/meetings` with `{ code }` | `200` or `202 { state, reason }`. Sent when the person presses the button. Calling twice for the same code must not bring two assistants. |
| `GET /gateway/meetings/:code` | `200 { state, reason }`. Asked every 3 s while joining and every 15 s inside. |

- `state` is `starting`, `waiting` (someone has to let it in), `inside`, `left` or `failed`.
- `reason` is `null`, `not_admitted`, `denied`, `removed`, `ended`, `limit` or `unavailable`.
- Errors are JSON `{ error }`: `401 signed_out`, `403 not_allowed`, `400 invalid_code`, `409 busy`,
  `503 unavailable`. A `404` on the first route means the server does not join meetings.

Who cannot call does not see the button, and the options page says why. Chrome sends no `Origin` on
the two `GET` requests of an extension; the `POST` carries `chrome-extension://<id>`.

To try the button with no Pólen server, run `node scripts/demo-server.mjs` and type
`http://127.0.0.1:4680` on the options page. It walks through the states and brings nobody in.

## Cloud mode

Everything above runs against the browser on your machine. Cloud mode runs the *same* daemon
next to a headless Chromium in a container — a self-hosted [Browserbase](https://browserbase.com)-style
browser-in-the-cloud, with the cockpit, the flight recorder and the MCP/REST surface included:

```bash
docker build -t canopy .
docker run -d -p 4664:4664 \
  -e CANOPY_TOKEN=$(openssl rand -hex 24) \
  -e CANOPY_PUBLIC_HOST=canopy.example.com \
  -v canopy-data:/data \
  canopy
```

(or start from [docker-compose.cloud.yml](docker-compose.cloud.yml)). Point a TLS-terminating
reverse proxy at port 4664 and connect agents to `https://canopy.example.com/mcp` with
`Authorization: Bearer <token>`. Humans open the cockpit once as `/?token=<token>`: the daemon
sets an `HttpOnly; Secure; SameSite=Strict` cookie and redirects, so the token leaves the URL and
never becomes readable by page JavaScript.

What changes when the bind leaves loopback:

- **Everything requires the token** — REST, `/mcp`, the cockpit WebSocket (it carries frames and
  accepts takeover/stop), recordings and replays. Only the static cockpit shell is served open.
  The daemon refuses to start public with `CANOPY_NO_AUTH=1`.
- **The Host allowlist replaces the loopback guard** — requests whose `Host` is not in
  `CANOPY_PUBLIC_HOST` are refused.
- **The Chromium profile lives on the `/data` volume**, so logins the agent performs survive
  restarts and redeploys — the cloud equivalent of "the browser you are already logged into".
- **Private networks are off limits** — RFC1918, loopback, link-local (`169.254.169.254`) and bare
  single-label hostnames are refused. This is a guardrail against an agent wandering, not a
  boundary against the token holder: it applies to `openTab`/`navigate`, so `browser_eval` can
  navigate around it, a redirect lands after the check, and a public name that *resolves* into
  private space is never caught. Egress filtering in front of the container is the real control.

| Env | What it does |
|---|---|
| `CANOPY_BIND` | Listen address. Default `127.0.0.1`; the Docker image sets `0.0.0.0`. |
| `CANOPY_PUBLIC_HOST` | Comma-separated Host allowlist (your public hostnames). |
| `CANOPY_TOKEN` | Sets the API token explicitly (otherwise minted at `$CANOPY_DATA_DIR/token`). |
| `CANOPY_DATA_DIR` | Data dir (token, sessions, profile). The image sets `/data`. |
| `CANOPY_SSO_HOST` | Host whose requests arrive through your proxy's forward-auth (e.g. oauth2-proxy). On that host — and only there — a request carrying `CANOPY_SSO_HEADER` **and** `CANOPY_SSO_SECRET` counts as authenticated, so SSO'd humans get the cockpit with no token. |
| `CANOPY_SSO_SECRET` | **Required for SSO to work at all.** Your proxy must inject it as `X-Canopy-SSO-Secret`. Without it Canopy ignores `CANOPY_SSO_HOST` entirely — see the note below. |
| `CANOPY_SSO_HEADER` | The identity header your forward-auth sets. Default `x-auth-request-email`. Only trust this if the middleware *overwrites* it (oauth2-proxy with `authResponseHeaders` does). |
| `CANOPY_ALLOW_SCHEMES` | Extra URL schemes agents may navigate to, comma-separated. Default allows `http:`/`https:` only. |
| `CANOPY_MCP_ORIGIN` | Origin the cockpit displays in its "connect an agent" command (useful when agents use a separate token-auth domain next to an SSO-protected cockpit domain). |
| `CANOPY_CDP_URL` | Where the browser's CDP endpoint lives. Default `http://127.0.0.1:9222` (the in-container Chromium). |
| `CANOPY_ISOLATE_SESSIONS` | `1` gives each named session its own browser context in the same Chromium, so cookies and storage of one client never leak into another. The persistent profile itself is not isolated, and the extension transport does not support it. |

A cockpit opened at `/?session=<name>` dials `/ws?session=<name>`, and the daemon only screencasts
(and only sends frames for) the tabs someone is actually watching — the other seats stay at the
sparse replay rate.

A practical two-domain setup: `canopy.example.com` → cockpit behind your SSO middleware
(`CANOPY_SSO_HOST`), and `canopy-mcp.example.com` → token-only, for agents that can't do OAuth.
Both point at the same container.

SSO is only as good as the guarantee that requests really came through your proxy, and Host-based
routing alone does not give that guarantee for traffic that never passes the proxy. So Canopy also
requires `CANOPY_SSO_SECRET`, a value only your proxy knows and injects. Set `CANOPY_SSO_HOST`
without it and Canopy logs a warning and keeps SSO off, leaving the token as the only way in.

One container is one browser (sessions are tab groups inside it) — multi-tenant means one
container per tenant, each with its own token, volume and hostname.

## Security model

Canopy deliberately gives an agent a lot: a browser holding your live sessions. Please read this
section before pointing it at a profile that matters.

What the design gives you:

- **Token auth on everything.** The daemon mints a random token at `~/.canopy/token` (mode `0600`)
  on first run and requires it on every route and both WebSockets — the sole exception is the
  cockpit shell at `/`, which carries no data. Loopback is not a security boundary — any local
  process can reach `127.0.0.1` — so control of your logged-in browser, *and the recordings of
  it*, are gated on being able to read that file. `CANOPY_NO_AUTH=1` opts out locally and is
  refused outright on a non-loopback bind.
- **The cockpit holds no credential.** It gets the token as an `HttpOnly; SameSite=Strict` cookie:
  unreadable from page JavaScript, absent from the URL and from proxy logs. Because `SameSite`
  ignores ports — any other service on `127.0.0.1` is "same site" — the cookie is only honoured on
  requests the browser labels as coming from our own origin, and never for a write without a
  matching `Origin`.
- **No CORS, Host and Origin validated.** REST responses carry no `Access-Control-Allow-Origin`,
  and a non-loopback `Host` is refused (DNS-rebinding guard). WebSockets are exempt from CORS, so
  `/ws` also requires that any `Origin` present match the `Host` — that is what stops a page you
  have open from dialing `127.0.0.1` and subscribing to the live frames of every agent tab.
- **The extension bridge is paired.** Extension and daemon prove a shared secret to each other
  (HMAC over a nonce; the secret never crosses the wire), so no web page and no port-squatting
  local process can pose as either. Pair once with `canopy pair`. The native messaging host makes
  the same proof on the extension's behalf: the browser only starts it for the extension ids listed
  in its manifest, and it reads the secret from `~/.canopy/ext-secret` like the daemon does.
- **`http(s)` only.** `file:`, `chrome:`, `devtools:` and `view-source:` are refused, so a
  navigation cannot turn into a file read. `CANOPY_ALLOW_SCHEMES=file:` opts back in.
- **Loopback only by default.** Nothing listens on a routable interface unless you explicitly
  enable [cloud mode](#cloud-mode) — and there, private and link-local destinations are blocked
  too, so the browser cannot be used as an SSRF pivot into the network it sits in.
- **Your data stays local.** Recordings are files in your home directory. Canopy ships no
  telemetry. Nothing from your tabs reaches a server unless you [link a site](#linking-a-web-app), and
  from Google Meet only [the code of a call](#google-meet-button) leaves, when you press the button. Treat recordings as screenshots of whatever the agent
  saw — because that is what they are.
- **Passwords are skipped.** `browser_snapshot` records the value of every field except
  `type="password"` — so a one-time code typed into an ordinary text field *does* land in the
  snapshot and the action log.
- **Visible by construction.** An agent cannot drive a tab without the veil, the pill, the marked
  title and the cockpit tile. There is no silent mode, on purpose.
- **Prompt injection is the real risk.** An agent reading a page with your cookies can be
  instructed *by that page*. Nothing here prevents that. The live cockpit and the replay are the
  mitigation — watch what happens, and use a dedicated profile for anything sensitive.

The extension requests `debugger`, the most powerful permission a Chrome extension can ask for:
it can read and control any page it attaches to. That is inherent to the goal — driving arbitrary
pages in a browser that exposes no CDP port. The extension holds itself to the tabs it opened for
an agent: it refuses to attach to, drive, group, focus or close any other tab, whatever the daemon
asks.

[Cloud mode](#cloud-mode) is a different risk posture and worth naming as such: one static token
with no rotation or per-user identity, and a container whose Chromium runs `--no-sandbox`, sitting
next to a logged-in profile on a volume. If you point `CANOPY_SSO_HOST` at an SSO-protected
hostname you **must** also set `CANOPY_SSO_SECRET` — see [SECURITY.md](SECURITY.md).

Found a vulnerability? See [SECURITY.md](SECURITY.md).

## Project status

Early, honest about it: `0.1.0`, one contributor, built on top of an earlier Electron prototype
and ported to this two-lane architecture.

**Works and is exercised:** the MCP and REST surfaces, both transports, the overlay and input
guard, network capture and replay of API calls, session recording, multi-tab replay filtering,
the cockpit's live feed, token auth, the CLI. Exercised end-to-end inside Arc (open, navigate,
act, background-tab keyboard, screenshots) and against Chrome for Testing.

Two reliability details worth knowing: the daemon pings the extension every 20 s because MV3
service workers idle out after ~30 s and would otherwise drop the bridge; and agent tabs survive
short bridge drops (60 s grace) while tabs left over from a *dead* daemon are swept closed on
reconnect (the extension remembers them in `chrome.storage.session`).

**Known-thin, help welcome:**

- Tab grouping in Arc returns `-1`; Arc may not render Chrome tab groups at all (degrades cleanly).
- The Windows/Linux launcher paths are written but only macOS has been run.

## Limitations

- **macOS is the tested platform.** The launcher and CLI carry Windows/Linux paths, but only
  macOS has actually been run; auto-launching a closed browser is macOS-only (`open -g`).
- Background tabs cannot screencast, so their feed falls back to ~1.5 s polling. Foreground tabs stream smoothly.
- In extension mode Chrome shows its "is being debugged" banner. That is the cost of driving a
  real browser without a CDP port.
- Snapshots cap at ~180 elements (form fields always included). Long pages: scroll and re-snapshot, or go code mode.
- **Every action costs ~520 ms** — cursor travel and settle time, so a human can follow along. A raw
  CDP click is ~10× faster. That is the price of the overlay, and the reason long repetitive runs
  belong in code mode rather than in `browser_act`. The post-action change check adds ~250 ms on top;
  `verify: false` buys it back for steps whose effect you are about to read anyway.
- Refs are positional: reshuffle the DOM between a snapshot and an act and the ref can go stale.
  Shadow DOM and cross-origin iframes are not reachable yet.

## Contributing

Issues and PRs welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). The security items above are the
most useful place to start.

## License

MIT © Árvore Educação. See [LICENSE](LICENSE).
