# Publishing the Pólen extension to the Chrome Web Store

The extension was called Canopy Bridge up to 0.6.1. The store item, its id, the native host name and
the protocols did not change with the name. Canopy is still the name of the daemon and of this
repository.

Everything the Developer Dashboard asks for, in the order it asks for it. Copy the blocks
verbatim — the justification fields in particular are read by a human reviewer, and `debugger`
plus `tabs` is the highest-scrutiny combination the store has.

## 0. Build the package

```bash
./scripts/build-extension.sh   # → dist/canopy-extension.zip
```

The zip has `manifest.json` at its root. Bump `version` in `extension/manifest.json` before every
upload — the store rejects a re-upload of a version it has already seen.

To try a build before uploading it, write it as an unpacked extension that runs under the store's id,
so the native host and the linked sites treat it as the published one:

```bash
./scripts/build-extension.sh --unpacked   # → dist/polen-extension/
```

Load that folder in a separate browser profile, not in one that has the store version: both have the
same id.

**A new permission can turn the extension off for everyone.** When an update adds a permission that
brings a new warning, Chrome disables the extension until each person accepts it. `debugger` already
carries the widest warning ("Read and change all your data on all websites"), so host permissions and
`scripting` add none. Check the warnings on `chrome://extensions` before and after any change to
`permissions`.

## 1. Create the item

Dashboard → **Items** → **Add new item** → upload `dist/canopy-extension.zip`.

The draft gets its item ID here, before any review. Put that ID in `storeExtensionIds` in
`src/native-host.js` and release the npm package before you submit. From that release on, the
daemon registers its native messaging host for the store build on every start, and the extension
connects without a pairing code. The reviewer then only has to run the daemon.

A one-time US$5 developer registration fee applies to the account if it has never published.

## 2. Store listing

| Field | Value |
| --- | --- |
| Name | `Pólen`, from `_locales/*/messages.json` |
| Summary (132 max) | from `_locales/*/messages.json` |
| Category | Developer Tools |
| Languages | English (default), Portuguese (Brazil) |

The dashboard has one description per language. Paste each one in its own language.

**Description, English:**

```
Pólen brings your AI assistant to the browser you already use. (Formerly Canopy Bridge.)

IN YOUR MEETINGS

A "Call Pólen" button appears in the corner of your Google Meet calls. Press it once and your
assistant joins the call, like any other participant. The button shows when Pólen is joining, when
someone has to let it in and when it is in the call. It needs a Pólen server that joins meetings and
an account on it. Turn the button off in the options at any time.

IN YOUR TABS

Your assistant works in its own tabs, right next to yours, where you can watch every move. It uses
the accounts you are already signed in to, and asks before it starts.

YOUR SERVER

Use the default server or type the address of your own in the options. The extension asks you to
confirm it, and your browser asks you to allow that one address.

FOR DEVELOPERS

Coding agents such as Claude Code, Codex and Cursor can drive this browser too, through Canopy, an
open-source daemon you run on your computer with `npx @arvoretech/canopy`. It is optional: the
meeting button and a linked server work without it, and Canopy works without them.

WHAT YOU GET

• Two lanes. Agent tabs open in the background and never steal focus. You keep working in yours.
• Nothing invisible. Driven tabs get a dimming veil, a persistent "Agent in control" pill, an
  "AI ·" title prefix and a sparkle favicon. A live cockpit at http://127.0.0.1:4664/ mirrors
  every tab as it happens.
• Reversible. Every driven tab has Take over and Stop one click away, in the page itself and in
  the cockpit.
• Replayable. Every session is recorded frame by frame, on your disk, so you can scrub back
  through what an agent did.
• Works in Arc. Because it drives tabs through chrome.debugger rather than a remote debugging
  port, it works in browsers that never expose one.

PRIVACY

No telemetry. No analytics. In Google Meet the extension draws its button and sends only the code
of the call, and only when you press it. It does not read or record what happens in the call.

Your server reaches this browser only after you allow it in a window of the extension, and only the
tabs it opens itself. Unlink it at any time in the options.

Open source (MIT): https://github.com/arvoreeducacao/canopy
```

**Description, Portuguese (Brazil):**

```
O Pólen leva o seu assistente de IA para o navegador que você já usa. (Antes, Canopy Bridge.)

NAS SUAS REUNIÕES

O botão “Chamar o Pólen” aparece no canto das suas reuniões do Google Meet. Com um clique, o seu
assistente entra na sala, como qualquer participante. O botão mostra quando o Pólen está entrando,
quando alguém precisa deixar que ele entre e quando ele está na sala. Ele pede um servidor do Pólen
que entra em reuniões e uma conta nele. Você pode desligar o botão nas opções.

NAS SUAS ABAS

O seu assistente trabalha em abas próprias, ao lado das suas, e você acompanha cada passo. Ele usa
as contas em que você já entrou e pede permissão antes de começar.

O SEU SERVIDOR

Use o servidor padrão ou escreva o endereço do seu nas opções. A extensão pede a sua confirmação, e
o navegador pede permissão só para aquele endereço.

PARA QUEM PROGRAMA

Agentes de código como Claude Code, Codex e Cursor também podem usar este navegador pelo Canopy, um
programa de código aberto que roda no seu computador com `npx @arvoretech/canopy`. Ele é opcional:
o botão das reuniões e o servidor ligado funcionam sem ele, e o Canopy funciona sem os dois.

O QUE VOCÊ GANHA

• As abas do assistente abrem em segundo plano e não tiram você do que está fazendo.
• Nada escondido: a aba em uso escurece, mostra que o agente está no controle e ganha um cursor
  próprio.
• Você assume ou para com um clique, na própria página.

PRIVACIDADE

Sem telemetria e sem análise de uso. No Google Meet, a extensão mostra o botão e envia só o código
da reunião, e só quando você clica. Ela não lê nem grava o que acontece na reunião.

O seu servidor só usa este navegador depois que você permite numa janela da extensão, e só as abas
que ele mesmo abre. Você pode desligar o servidor nas opções.

Código aberto (MIT): https://github.com/arvoreeducacao/canopy
```

**Graphic assets** — in `docs/store/en` and `docs/store/pt_BR`, one set per language:

| Asset | File | Size |
| --- | --- | --- |
| Store icon | `extension/icons/icon-128.png` | 128×128 |
| Screenshot 1 | `1-meeting.png` | 1280×800 |
| Screenshot 2 | `2-tabs.png` | 1280×800 |
| Screenshot 3 | `3-server.png` | 1280×800 |
| Small promo tile | `promo-tile-440x280.png` | 440×280 |

Fill **Homepage URL** with `https://github.com/arvoreeducacao/canopy` and **Support URL** with
`https://github.com/arvoreeducacao/canopy/issues`. Leave **Official URL** empty: it only accepts a
site verified in Google Search Console, and github.com cannot be verified.

## 3. Privacy tab

**Single purpose** (one field, one sentence — reviewers reject vague ones):

```
Pólen connects the user's AI assistant to this browser: the assistant opens and drives its own tabs
visibly, in the user's existing logged-in session, and joins the user's Google Meet call when the
user presses the Call Pólen button.
```

### Permission justifications

**`debugger`**

```
This is the core mechanism of the extension. Canopy drives agent tabs through the Chrome
DevTools Protocol — navigation, input dispatch, DOM snapshots, screenshots — by calling
chrome.debugger.attach and chrome.debugger.sendCommand on tabs the extension itself opened for
an agent. The alternative, launching the browser with --remote-debugging-port, requires a
separate profile without the user's logins and does not work in Arc at all; chrome.debugger is
the only API that offers CDP against the browser the user is already using. The extension only
attaches to tabs it created in response to an explicit request from the local daemon, never to
tabs the user opened themselves.
```

**`tabs`**

```
Needed to create the background tabs an agent works in, to read their url and title so the
cockpit can label them and the daemon can tell when a navigation finished, to close them when a
task ends, and to detect that the user has clicked into an agent tab — which is the signal that
pauses the agent and hands control back to the human.
```

**`tabGroups`**

```
Every agent tab is placed in a single amber tab group titled "AI", so the user can see at a
glance which tabs are being driven and can collapse them out of the way. Used only to create
that group and set its title and colour.
```

**`storage`**

```
The MV3 service worker can be suspended at any time. The ids of tabs opened for agents are
mirrored into chrome.storage.session so that a restarted worker, or a reconnecting daemon, can
still find and clean up tabs a previous run left open. Session storage only — it is cleared when
the browser closes. No user data is stored.
```

**`scripting`**

```
The user can replace the default Pólen server with the address of their own. A page on that server
has to be able to ask the extension to link this browser, and externally_connectable is fixed in the
manifest. When the user confirms a new server, the extension registers one packaged content script
(page-bridge.js) for that single origin with chrome.scripting.registerContentScripts, and
unregisters it when the server changes. No code is injected into any other site and none comes from
the network.
```

**Host permission `https://meet.google.com/*` (content script)**

```
Draws the "Call Pólen" button inside a Google Meet call. The script reads the page address, to get
the code of the call, and the position of the call controls, so the button never covers them. It
does not read or record audio, video, captions, chat or participants. The code of the call is sent
to the user's Pólen server only when the user presses the button. The button can be turned off in
the options.
```

**Host permission for the default Pólen server**

```
The extension asks the user's Pólen server whether this user can call the assistant to a meeting,
sends the call code when the user presses the button and reads whether the assistant has joined. The
requests carry the user's existing login on that server, which is why the host permission is needed.
```

**Optional host permissions (`https://*/*`, `http://localhost/*`, `http://127.0.0.1/*`)**

```
Pólen can be self-hosted, so its address is not known in advance. Nothing is granted at install. When
the user types the address of their own server in the options and confirms it in the extension's
window, the extension requests access to that one origin, and gives it up when the server changes.
The localhost patterns are for people who run the server on their own computer.
```

**`alarms`**

```
A periodic alarm wakes the suspended MV3 service worker so it can check that the offscreen
document holding the connection to the local daemon is still there, and recreate it after a
browser restart or a crash. Without it the bridge stays down until the user clicks the extension.
```

**`offscreen`**

```
The extension keeps a WebSocket open to a daemon on the user's own machine (127.0.0.1:4664), and
one to the server of each web app the user linked.
An MV3 service worker is suspended after about 30 seconds of inactivity and the socket dies with
it, which drops commands mid-task; an offscreen document is not recycled that way, so it is what
holds the connection. The document renders nothing and loads no remote content — it exists only
to own those sockets and pass messages to the service worker, which performs the actual work.
```

**`nativeMessaging`**

```
Lets the extension reach the Canopy daemon without asking the user to paste a pairing code. The
Canopy package registers a native messaging host (com.arvoretech.canopy) on the user's machine,
allowed only for this extension's id. The host relays the same messages the WebSocket bridge
carries to the daemon on 127.0.0.1:4664, and proves the pairing secret stored on the machine to
the daemon on the extension's behalf. It downloads nothing and runs no code sent by the
extension. When the host is not installed, the extension falls back to the WebSocket bridge and
the pairing code.
```

**Remote code:** answer **No, I am not using remote code.** All logic ships in the package:
`background.js`, `server.js`, `meetings.js`, `meet-button.js`, `page-bridge.js`, `offscreen.js`,
`remote.js` and `lib/`.

**Data usage** — tick **Web history** and **Website content**, then sign the three certifications
(no sale to third parties, no use unrelated to single purpose, no creditworthiness/lending use).

Both are read: tab URLs and titles, and page DOM and screenshots via `chrome.debugger`, which the
daemon persists to `~/.canopy/sessions/`. Without a linked site it never leaves the machine; with
one, it goes to that site for the tabs that site opened. The form asks what is
obtained from the user, not what is uploaded — and declaring "no data" on an extension holding
`debugger` reads as an inaccurate disclosure, which is a policy rejection rather than a fixable
note. `PRIVACY.md` is worded to match these two categories; keep them in sync if either changes.

**Privacy policy URL:**

```
https://github.com/arvoreeducacao/canopy/blob/main/PRIVACY.md
```

## 4. Distribution

- **Visibility:** see the note below before choosing Public.
- **Regions:** all.
- No payments, no in-app purchases.

## 5. What to expect from review

`debugger` + `tabs` is a high-risk permission set: it lets an extension read and control page
content across the whole browser. Reviews of extensions carrying it routinely take **days to
several weeks**, and the two things that get them rejected are (a) the justification not
explaining why a less-powerful API would not work, and (b) the reviewer being unable to see the
feature work.

Two things help materially:

1. **Testing instructions.** There is a field for private notes to the reviewer. Give them the
   exact steps, because most of it needs a server or the daemon:

   ```
   The extension has two independent uses.

   A. Browser control through a local open-source daemon, which anyone can test.
   It only obeys a daemon that proves a pairing secret stored on this machine. The
   daemon registers a native messaging host that makes that proof for the extension,
   so no code has to be typed; step 3 is the manual fallback.
   To test:
     1. Install Node 20+.
     2. Run: npx @arvoretech/canopy
        Within a minute the toolbar badge turns to "on".
     3. Only if the badge shows "!" or stays empty, run: npx @arvoretech/canopy pair
        Copy the printed code into this extension's Details -> Extension options -> Save.
     4. The toolbar badge reads "on" once connected.
     5. Open http://127.0.0.1:4664/ to see the cockpit.
     6. Run: npx @arvoretech/canopy open https://example.com --label "review test"
        A background tab opens in an amber "AI" group, dimmed, with an "Agent in control" pill,
        and appears live in the cockpit.

   B. The "Call Pólen" button in Google Meet. It shows only to people whose Pólen server lets them
   call the assistant, so without an account there it stays hidden on purpose. To see it work:
     1. Download scripts/demo-server.mjs from the repository and run: node demo-server.mjs
     2. Click the extension icon, type http://127.0.0.1:4680 as the server, press "Use this server",
        confirm in the extension's window and allow the address when the browser asks.
     3. Start a call at https://meet.google.com/new and press "Call Pólen" in the bottom left corner.
        The button goes through joining, waiting and in the call. The demo server brings nobody in.
   Source: https://github.com/arvoreeducacao/canopy
   ```

   The pairing step is worth calling out in the justification too: the extension will only obey a
   daemon that proves knowledge of a code the user copied by hand, which is what stops any other
   process on the machine from picking up the port and inheriting `chrome.debugger`. Versions
   before 0.3.1 connected to whatever answered on 127.0.0.1:4664 — **do not ship those.**

2. **Publishing Unlisted first.** An unlisted item is still reviewed, but it does not appear in
   search or category browsing and is installable by direct link — which is all the README needs.
   It clears review faster and with less friction, and you can flip it to Public later from the
   same dashboard without re-uploading. Given the permission set, this is the recommended first
   submission.

## 6. After it is live

Keep "Load unpacked" documented as the developer path in the README. If `storeExtensionIds` in `src/native-host.js` is still empty, fill it in
now and release the npm package, or store users keep needing the pairing code.
