const PRESETS = {
  phone: { width: 390, height: 844, mobile: true },
  tablet: { width: 820, height: 1180, mobile: true },
  desktop: { width: 1440, height: 900 },
  wide: { width: 1920, height: 1080 }
}

const text = s => ({ content: [{ type: 'text', text: typeof s === 'string' ? s : JSON.stringify(s, null, 2) }] })

const str = description => (description ? { type: 'string', description } : { type: 'string' })
const num = description => (description ? { type: 'number', description } : { type: 'number' })
const bool = description => (description ? { type: 'boolean', description } : { type: 'boolean' })
const oneOf = (values, description) => (description ? { type: 'string', enum: values, description } : { type: 'string', enum: values })
const input = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false })

export const tools = [
  {
    name: 'browser_status',
    description: 'State of the Canopy bridge: connected browser, sessions, open agent tabs, cockpit URL. Call this first.',
    inputSchema: input({}),
    run: async (controller, _args, context) => text({ ...controller.status(), defaultSession: context.defaultSession || 'default', cockpit: context.cockpit })
  },
  {
    name: 'session_start',
    description: 'Start a named agent session (its own group of tabs, recorded for replay). Use one session per task.',
    inputSchema: input({ label: str('Short human-readable task name, shown in the cockpit') }, ['label']),
    run: async (controller, { label }) => text(controller.startSession(label))
  },
  {
    name: 'session_end',
    description: 'End a session: closes its tabs and finalizes the recording.',
    inputSchema: input({ session: str() }, ['session']),
    run: async (controller, { session }) => text(await controller.endSession(session))
  },
  {
    name: 'browser_open',
    description: 'Open a new tab (background — never steals the user focus) and return its id plus a snapshot of interactive elements with [ref] numbers.',
    inputSchema: input({
      url: str(),
      session: str('Session id or label; defaults to the X-Canopy-Session header, then "default". An unknown name creates the session'),
      label: str('What you are doing, shown to the user in the tab overlay')
    }, ['url']),
    run: async (controller, { url, session, label }, context) => {
      const tab = await controller.openTab(url, { session: session || context.defaultSession, label })
      await controller.waitFor(tab.id, { until: 'load', timeoutMs: 12000 }).catch(() => {})
      let snap = await controller.snapshot(tab.id)
      if (snap.snap.elements.length < 3 && !tab.navError) {
        // This snapshot is about to be discarded — its errors must not be, or a
        // page with few controls silently loses everything its console said.
        controller.rewindProblems(tab.id, snap.problems)
        await new Promise(r => setTimeout(r, 1500))
        snap = await controller.snapshot(tab.id)
      }
      // A page that never loaded still snapshots fine — as Chrome's error page.
      // Say so up front instead of letting the agent debug a phantom UI.
      const head = tab.navError
        ? `tab: ${tab.id}\n\n⚠ THE PAGE DID NOT LOAD: ${tab.navError} (${tab.navErrorUrl || tab.url}) — check the host/DNS before trying anything in the UI\n`
        : `tab: ${tab.id}\n`
      return text(`${head}\n${snap.text}`)
    }
  },
  {
    name: 'browser_tabs',
    description: 'List agent tabs (id, url, title, session, control state).',
    inputSchema: input({ session: str() }),
    run: async (controller, { session }, context) => text(controller.listTabs(session || context.defaultSession))
  },
  {
    name: 'browser_navigate',
    description: 'Navigate an existing tab to a URL.',
    inputSchema: input({ tab: str(), url: str(), label: str() }, ['tab', 'url']),
    run: async (controller, { tab, url, label }) => {
      await controller.navigate(tab, url, { label })
      await controller.waitFor(tab, { until: 'load', timeoutMs: 12000 }).catch(() => {})
      const { text: snapText } = await controller.snapshot(tab)
      const navError = controller.getTab(tab).navError
      return text(navError ? `⚠ THE PAGE DID NOT LOAD: ${navError} — check the host/DNS first\n\n${snapText}` : snapText)
    }
  },
  {
    name: 'browser_snapshot',
    description: 'Fresh snapshot of a tab: url, title and interactive elements as [ref] lines. Refs go stale after navigation — re-snapshot then.',
    inputSchema: input({ tab: str() }, ['tab']),
    run: async (controller, { tab }) => text((await controller.snapshot(tab)).text)
  },
  {
    name: 'browser_act',
    description: 'Act on a tab with the animated AI cursor the user can watch — this is the ONLY reliable way to click or type (a synthetic .click() via browser_eval does not fire pointer-event handlers used by most component libraries). action=click needs ref (or x/y); fill needs ref+text (replaces the field content); press needs key (Enter, Tab, Escape, ArrowDown…); scroll takes dy. Always pass label describing the step in Portuguese. The result includes an "after" line saying what actually changed — if it says NO CHANGE DETECTED, do not assume the step worked. Refs that are hidden or covered by an overlay are refused; pass force:true to act anyway.',
    inputSchema: input({
      tab: str(),
      action: oneOf(['click', 'fill', 'press', 'scroll']),
      ref: num('[ref] number from the latest snapshot'),
      x: num('CSS pixels, same scale as browser_screenshot'),
      y: num(),
      text: str(),
      key: str(),
      dy: num(),
      button: oneOf(['left', 'right']),
      double: bool(),
      force: bool('Act even if the element looks hidden or covered'),
      verify: bool('Set false to skip the post-action change check (default true)'),
      label: str()
    }, ['tab', 'action']),
    run: async (controller, args) => text(await controller.act(args.tab, args))
  },
  {
    name: 'browser_resize',
    description: "Resize the tab viewport (emulated — the user's window is untouched). Use to test responsive layouts or to get a deterministic viewport before working from coordinates. Pass reset:true to go back to the real window size.",
    inputSchema: input({
      tab: str(),
      width: num(),
      height: num(),
      preset: oneOf(['phone', 'tablet', 'desktop', 'wide']),
      deviceScaleFactor: num('Default 1 — keep it at 1 so screenshot pixels stay 1:1 with click coordinates'),
      mobile: bool('Mobile viewport + touch emulation'),
      reset: bool()
    }, ['tab']),
    run: async (controller, { tab, preset, ...options }) => {
      const p = preset ? PRESETS[preset] : null
      return text(await controller.resize(tab, { ...p, ...options }))
    }
  },
  {
    name: 'browser_read',
    description: 'Read the visible text of the page (innerText, truncated).',
    inputSchema: input({ tab: str(), maxChars: num() }, ['tab']),
    run: async (controller, { tab, maxChars }) => text(await controller.readPage(tab, maxChars))
  },
  {
    name: 'browser_eval',
    description: "Code mode: run JavaScript in the page and return the JSON-serializable result. Prefer this over many small acts for READING — extraction, measuring, locating elements (getBoundingClientRect) — and for replaying the page's own API with fetch(). Await is allowed (the expression may be an async IIFE). Do NOT drive the UI from here: element.click() and setting .value are synthetic and are ignored by components that listen for pointer/keyboard events — use browser_act for that.",
    inputSchema: input({ tab: str(), code: str(), label: str() }, ['tab', 'code']),
    run: async (controller, { tab, code, label }) => text({ result: await controller.eval(tab, code, { label }) })
  },
  {
    name: 'browser_wait',
    description: 'Wait until the page settles: until=load | selector (value=CSS) | text (value=substring) | js (value=expression).',
    inputSchema: input({
      tab: str(),
      until: oneOf(['load', 'selector', 'text', 'js']),
      value: str(),
      timeoutMs: num()
    }, ['tab']),
    run: async (controller, { tab, until, value, timeoutMs }) => {
      await controller.waitFor(tab, { until, value, timeoutMs })
      return text({ ok: true })
    }
  },
  {
    name: 'browser_screenshot',
    description: 'PNG screenshot of the tab (works for background tabs). Use to visually verify a step. The image is 1:1 with CSS pixels, so coordinates measured on it can be passed straight to browser_act x/y.',
    inputSchema: input({ tab: str(), fullPage: bool('Capture the whole scrollable page instead of the viewport') }, ['tab']),
    run: async (controller, { tab, fullPage }) => {
      const { data, size, viewport } = await controller.screenshot(tab, { fullPage })
      const note = size && viewport && (size.width !== viewport[0] || size.height !== viewport[1])
        ? `image ${size.width}x${size.height} px covering a ${viewport[0]}x${viewport[1]} CSS-pixel area — MULTIPLY image coordinates by ${(viewport[0] / size.width).toFixed(3)} before passing them to browser_act`
        : `image ${size ? `${size.width}x${size.height}` : '?'} px · 1 image pixel = 1 CSS pixel, coordinates map directly to browser_act x/y`
      return { content: [{ type: 'image', data, mimeType: 'image/png' }, { type: 'text', text: note }] }
    }
  },
  {
    name: 'browser_console',
    description: 'Console messages, uncaught exceptions and failed/4xx-5xx requests captured on the tab. Call this the moment something "just does not happen" — a swallowed catch, a dead API host or a 401 is invisible in the DOM but obvious here. Errors also appear automatically in snapshots and act results.',
    inputSchema: input({
      tab: str(),
      level: oneOf(['error', 'warn', 'all'], 'Default error'),
      limit: num(),
      clear: bool('Empty the buffer after reading, to isolate what the next step produces')
    }, ['tab']),
    run: async (controller, { tab, level, limit, clear }) => {
      const { messages, omitted } = controller.consoleMessages(tab, { level, limit, clear })
      if (!messages.length) return text('no messages captured at this level')
      const head = omitted ? `showing the ${messages.length} most recent of ${messages.length + omitted} — raise limit to see the older ones\n` : ''
      return text(`${head}${JSON.stringify(messages, null, 2)}`)
    }
  },
  {
    name: 'browser_requests',
    description: 'List the XHR/Fetch requests the page made (method, url, status, postData). This is the key to cheap automation: perform a UI action once, inspect which API call it triggered, then replay that API directly with browser_eval fetch() — same cookies, no clicking, far fewer tokens. Filter by substring of the URL, method or mime type.',
    inputSchema: input({ tab: str(), filter: str(), limit: num() }, ['tab']),
    run: async (controller, { tab, filter, limit }) => text(controller.listRequests(tab, { filter, limit }))
  },
  {
    name: 'browser_request_body',
    description: "Fetch the full request metadata + response body of a captured request (id from browser_requests). Use it to learn an API's shape, then automate via browser_eval fetch().",
    inputSchema: input({ tab: str(), request: str('request id from browser_requests') }, ['tab', 'request']),
    run: async (controller, { tab, request }) => text(await controller.requestBody(tab, request))
  },
  {
    name: 'browser_close',
    description: 'Close an agent tab.',
    inputSchema: input({ tab: str() }, ['tab']),
    run: async (controller, { tab }) => {
      await controller.closeTab(tab)
      return text({ ok: true })
    }
  }
]

export function toolDefinitions() {
  return tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }))
}

function invalid(name, problem) {
  return new Error(`invalid arguments for ${name}: ${problem}`)
}

export function checkArguments(tool, args) {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) throw invalid(tool.name, 'expected an object')
  const { properties, required } = tool.inputSchema
  for (const key of required) {
    if (args[key] === undefined) throw invalid(tool.name, `${key} is required`)
  }
  const checked = {}
  for (const [key, value] of Object.entries(args)) {
    const property = properties[key]
    if (!property || value === undefined) continue
    if (typeof value !== property.type) throw invalid(tool.name, `${key} must be a ${property.type}`)
    if (property.enum && !property.enum.includes(value)) throw invalid(tool.name, `${key} must be one of ${property.enum.join(', ')}`)
    checked[key] = value
  }
  return checked
}

export async function runTool(controller, name, args, context = {}) {
  const tool = tools.find(t => t.name === name)
  if (!tool) throw new Error(`unknown tool ${name}`)
  return tool.run(controller, checkArguments(tool, args ?? {}), context)
}
