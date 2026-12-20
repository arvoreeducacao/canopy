// Pólen — MV3 service worker.
// The daemon socket lives in the offscreen document (offscreen.js), which Chrome
// does not idle out. This worker owns what that document cannot reach —
// chrome.tabs, chrome.debugger, chrome.action, chrome.storage — and is woken on
// demand by the port the offscreen document holds open. It is free to die
// between commands: nothing it keeps in memory is load-bearing.

importScripts('server.js', 'meetings.js')

const attached = new Set()
const outbox = []
let bridge = null
let creating = null

const NATIVE_HOST = 'com.arvoretech.canopy'
let native = null
let nativeLinked = false
let nativeRetry = null

// Pairing secret, shared with the daemon (~/.canopy/ext-secret, shown by
// `canopy pair`) and pasted into the options page once. It is what stops any
// unprivileged local process that grabs port 4664 — squatting it before Canopy
// starts, or in a restart window — from driving chrome.debugger over every tab
// in this browser. Never sent on the wire: both sides prove it over a nonce.
async function pairingSecret() {
  const { canopySecret = '' } = await chrome.storage.local.get('canopySecret')
  return canopySecret.trim()
}

function badge(text, color, title) {
  chrome.action.setBadgeText({ text })
  if (color) chrome.action.setBadgeBackgroundColor({ color })
  chrome.action.setTitle({ title: chrome.i18n.getMessage(title || 'name') })
}

async function hasOffscreen() {
  if (chrome.offscreen?.hasDocument) return chrome.offscreen.hasDocument()
  const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })
  return contexts.length > 0
}

async function ensureOffscreen() {
  if (await hasOffscreen().catch(() => false)) return
  if (creating) return creating
  creating = chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: ['WORKERS'],
    justification: 'Holds the WebSocket to the local Canopy daemon; a service worker is recycled mid-session and takes the socket with it.'
  }).catch(err => {
    // Two wake-ups can race here; losing the race is the same as winning it.
    if (!/single offscreen document/i.test(String(err && err.message || err))) throw err
  }).finally(() => { creating = null })
  return creating
}

// Agent tab ids live in storage.session: it survives service-worker restarts
// (an in-memory Set does not) and is cleared when the browser closes — so a
// reconnecting daemon can find tabs a dead daemon left behind and close them.
const LOCAL = 'local'
const agentTabs = new Map()
let agentTabsLoaded = null
let agentTabsReady = false
const routing = []

function loadAgentTabs() {
  agentTabsLoaded ||= chrome.storage.session.get(['agentTabOwners', 'agentTabIds']).then(({ agentTabOwners = {}, agentTabIds = [] }) => {
    for (const id of agentTabIds) agentTabs.set(id, LOCAL)
    for (const [id, owner] of Object.entries(agentTabOwners)) agentTabs.set(Number(id), owner)
    agentTabsReady = true
  }, err => {
    agentTabsLoaded = null
    throw err
  })
  return agentTabsLoaded
}
async function agentTabIds(owner) {
  await loadAgentTabs()
  return [...agentTabs].filter(([, o]) => owner === undefined || o === owner).map(([id]) => id)
}
async function ownerOf(tabId) {
  await loadAgentTabs()
  return agentTabs.get(tabId)
}
async function saveAgentTabs() {
  await chrome.storage.session.set({ agentTabOwners: Object.fromEntries(agentTabs) })
}
async function rememberAgentTab(tabId, owner) {
  await loadAgentTabs()
  if (agentTabs.get(tabId) === owner) return
  agentTabs.set(tabId, owner)
  await saveAgentTabs()
}
async function forgetAgentTab(tabId) {
  attached.delete(tabId)
  await loadAgentTabs()
  if (agentTabs.delete(tabId)) await saveAgentTabs()
}
async function liveAgentTabs(owner) {
  const ids = await agentTabIds(owner)
  const alive = []
  for (const id of ids) {
    try { await chrome.tabs.get(id); alive.push(id) } catch {}
  }
  if (alive.length !== ids.length) {
    const aliveIds = new Set(alive)
    for (const id of ids) if (!aliveIds.has(id)) agentTabs.delete(id)
    await saveAgentTabs()
  }
  return alive
}

const tabScopedOps = new Set(['cdp', 'attach', 'tabs.group', 'tabs.remove', 'tabs.activate'])

// A debugger or tab event can wake this worker while the port is still down —
// the offscreen document only reconnects it when it has something to say, and
// it has no way of knowing a new worker just started. Hold the message and ask
// the document to reconnect; onConnect drains what piled up.
function toBridge(msg) {
  if (bridge) {
    try {
      bridge.postMessage(msg)
      return true
    } catch {
      bridge = null
    }
  }
  outbox.push(msg)
  if (outbox.length > 500) outbox.shift()
  chrome.runtime.sendMessage({ t: 'wake' }).catch(() => ensureOffscreen())
  return false
}

function emit(payload) {
  if (native) {
    if (nativeLinked) postNative(native, payload)
    return
  }
  toBridge({ t: 'event', payload })
}

function chromeVersion() {
  return navigator.userAgent.match(/(Chrome\/[\d.]+)/)?.[1] || 'chromium'
}

async function closeOffscreen() {
  if (!(await hasOffscreen().catch(() => false))) return
  await chrome.offscreen.closeDocument().catch(() => {})
}

function postNative(port, msg) {
  try { port.postMessage(msg) } catch {}
}

function nativeStatus(state) {
  if (state === 'connected') return badge('on', '#FFC21A', 'badge_connected')
  if (state === 'refused') return badge('!', '#C2372B', 'badge_refused')
  badge('')
}

async function answerDaemon(port, msg) {
  if (msg.event === 'ping') return postNative(port, { event: 'pong' })
  if (msg.id === undefined || typeof msg.op !== 'string') return
  let res
  try {
    res = await runOp(msg.op, msg)
  } catch (err) {
    res = { ok: false, error: String(err && err.message || err) }
  }
  postNative(port, res.ok ? { id: msg.id, ok: true, result: res.result } : { id: msg.id, ok: false, error: res.error })
}

function connectNative() {
  if (native) return true
  if (!chrome.runtime.connectNative) return false
  let port
  try {
    port = chrome.runtime.connectNative(NATIVE_HOST)
  } catch {
    return false
  }
  native = port
  port.onMessage.addListener(async msg => {
    if (msg.host === 'ready') {
      nativeLinked = true
      return localOff()
    }
    if (msg.host === 'hello') {
      const orphans = await liveAgentTabs(LOCAL).catch(() => [])
      return postNative(port, { t: 'hello', browser: chromeVersion(), orphans })
    }
    if (msg.host === 'status') return nativeStatus(msg.state)
    answerDaemon(port, msg)
  })
  port.onDisconnect.addListener(() => {
    void chrome.runtime.lastError
    if (native !== port) return
    const wasLinked = nativeLinked
    native = null
    nativeLinked = false
    if (!wasLinked) {
      return ensureOffscreen().then(async () => {
        if ((await remoteOrigins()).length) toBridge({ t: 'local-on' })
      })
    }
    badge('')
    clearTimeout(nativeRetry)
    nativeRetry = setTimeout(ensureBridge, 2000)
  })
  return true
}

function ensureBridge() {
  if (connectNative()) return
  return ensureOffscreen()
}

async function runOp(op, a, owner = LOCAL) {
  if (tabScopedOps.has(op) && (await ownerOf(a.tabId)) !== owner) {
    return { ok: false, error: `tab ${a.tabId} was not opened by Canopy` }
  }
  if (op === 'cdp') {
    const result = await chrome.debugger.sendCommand({ tabId: a.tabId }, a.method, a.params || {})
    return { ok: true, result: result || {} }
  }
  if (op === 'attach') {
    if (!attached.has(a.tabId)) {
      // The debugger session belongs to the extension, not this worker
      // instance — after a SW restart the Set is empty but the tab may
      // still be attached from the previous life.
      try {
        await chrome.debugger.attach({ tabId: a.tabId }, '1.3')
      } catch (err) {
        if (!/already attached/i.test(String(err && err.message || err))) throw err
      }
      attached.add(a.tabId)
    }
    return { ok: true, result: {} }
  }
  if (op === 'tabs.create') {
    const tab = await chrome.tabs.create({ url: a.url, active: false })
    await rememberAgentTab(tab.id, owner)
    return { ok: true, result: { tabId: tab.id } }
  }
  if (op === 'tabs.group') {
    // All agent tabs live in one collapsed-friendly amber group ("AI").
    // In Arc the tabs.group/tabGroups promises hang forever — race a
    // short timeout so the daemon always gets a reply.
    const group = (async () => {
      const tab = await chrome.tabs.get(a.tabId)
      const title = a.title || 'AI'
      let groupId = null
      try {
        const groups = await chrome.tabGroups.query({ windowId: tab.windowId, title })
        if (groups.length) groupId = groups[0].id
      } catch {}
      if (groupId !== null) {
        await chrome.tabs.group({ tabIds: [a.tabId], groupId })
      } else {
        groupId = await chrome.tabs.group({ tabIds: [a.tabId] })
        await chrome.tabGroups.update(groupId, { title, color: 'yellow' })
      }
      return { groupId }
    })()
    const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('tab groups unsupported (timeout)')), 1500))
    return { ok: true, result: await Promise.race([group, timeout]) }
  }
  if (op === 'tabs.remove') {
    await forgetAgentTab(a.tabId)
    await chrome.tabs.remove(a.tabId).catch(() => {})
    return { ok: true, result: {} }
  }
  if (op === 'tabs.activate') {
    const tab = await chrome.tabs.get(a.tabId)
    await chrome.windows.update(tab.windowId, { focused: true })
    await chrome.tabs.update(a.tabId, { active: true })
    return { ok: true, result: {} }
  }
  if (op === 'tabs.list') {
    const own = owner === LOCAL ? null : new Set(await agentTabIds(owner))
    const tabs = (await chrome.tabs.query({})).filter(t => !own || own.has(t.id))
    return { ok: true, result: tabs.map(t => ({ tabId: t.id, url: t.url, title: t.title, active: t.active, groupId: t.groupId })) }
  }
  if (op === 'tabs.orphans') {
    return { ok: true, result: await liveAgentTabs(owner).catch(() => []) }
  }
  return { ok: false, error: `unknown op ${op}` }
}

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'canopy-bridge') return
  bridge = port
  while (outbox.length) {
    try { port.postMessage(outbox.shift()) } catch { break }
  }
  port.onDisconnect.addListener(() => { if (bridge === port) bridge = null })
  port.onMessage.addListener(async msg => {
    const answer = payload => {
      try { port.postMessage({ t: 'result', id: msg.id, ...payload }) } catch {}
    }
    if (msg.t === 'badge') return badge(msg.text, msg.color, msg.title)
    if (msg.t === 'secret') return answer({ ok: true, value: await pairingSecret(), native: nativeLinked })
    if (msg.t !== 'op') return
    try {
      answer(await runOp(msg.op, msg.args || {}))
    } catch (err) {
      answer({ ok: false, error: String(err && err.message || err) })
    }
  })
})

function deliver(owner, payload) {
  if (owner && owner !== LOCAL) return toRemote({ t: 'event', owner, payload })
  emit(payload)
}

function route(tabId, payload) {
  if (agentTabsReady && !routing.length) return deliver(agentTabs.get(tabId), payload)
  routing.push([tabId, payload])
  if (routing.length > 1) return
  loadAgentTabs().catch(() => {}).then(() => {
    while (routing.length) {
      const [id, queued] = routing.shift()
      deliver(agentTabs.get(id), queued)
    }
  })
}

chrome.debugger.onEvent.addListener((source, method, params) => {
  if (source.tabId) route(source.tabId, { event: 'cdp', tabId: source.tabId, method, params })
})

chrome.debugger.onDetach.addListener(source => {
  if (source.tabId) {
    attached.delete(source.tabId)
    route(source.tabId, { event: 'debugger.detached', tabId: source.tabId })
  }
})

// Human focused an agent tab -> daemon pauses the agent there. Read from
// storage rather than memory: this worker is usually a fresh one that never saw
// the tab being opened.
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const owner = await ownerOf(tabId)
  if (owner) deliver(owner, { event: 'tab.activated', tabId })
})

chrome.tabs.onRemoved.addListener(async tabId => {
  const owner = await ownerOf(tabId)
  await forgetAgentTab(tabId)
  if (owner) deliver(owner, { event: 'tab.removed', tabId })
})

const LINK_CONFIRM_MS = 120000
const LINK_ANSWER_MS = 20000
let remote = null
const remoteOutbox = []
const remoteWaiting = new Map()
const confirmations = new Map()
let remoteSeq = 0

async function remoteOrigins() {
  const { remoteOrigins: origins = [] } = await chrome.storage.local.get('remoteOrigins')
  return Array.isArray(origins) ? origins : []
}

function toRemote(msg) {
  if (remote) {
    try {
      remote.postMessage(msg)
      return true
    } catch {
      remote = null
    }
  }
  remoteOutbox.push(msg)
  if (remoteOutbox.length > 500) remoteOutbox.shift()
  ensureOffscreen().then(() => chrome.runtime.sendMessage({ t: 'wake-remote' })).catch(() => {})
  return false
}

function askRemote(request) {
  return new Promise(resolve => {
    const id = ++remoteSeq
    const timer = setTimeout(() => {
      remoteWaiting.delete(id)
      resolve({ ok: false, error: 'the extension did not answer in time' })
    }, LINK_ANSWER_MS)
    remoteWaiting.set(id, answer => {
      clearTimeout(timer)
      resolve(answer)
    })
    toRemote({ ...request, id })
  })
}

async function trustedOrigin(origin) {
  if (typeof origin !== 'string') return false
  if (origin === await currentServer()) return true
  if (!loopbackOrigin.test(origin)) return false
  const self = await chrome.management?.getSelf?.().catch(() => null)
  return self?.installType === 'development'
}

function confirmInWindow(request) {
  return new Promise(resolve => {
    const id = crypto.randomUUID()
    let windowId = null
    const finish = allowed => {
      if (!confirmations.has(id)) return
      confirmations.delete(id)
      clearTimeout(timer)
      if (windowId !== null) chrome.windows.remove(windowId).catch(() => {})
      resolve(allowed)
    }
    const timer = setTimeout(() => finish(false), LINK_CONFIRM_MS)
    confirmations.set(id, { ...request, finish, windowId: () => windowId })
    chrome.windows.create({ url: `confirm.html?request=${id}`, type: 'popup', width: 440, height: 400, focused: true })
      .then(win => {
        windowId = win.id
        if (!confirmations.has(id)) chrome.windows.remove(win.id).catch(() => {})
      }, () => finish(false))
  })
}

chrome.windows?.onRemoved?.addListener(windowId => {
  for (const [, request] of confirmations) if (request.windowId() === windowId) request.finish(false)
})

async function answerLinkRequest(msg, origin) {
  if (msg.t === 'link.begin') {
    if (!(await confirmInWindow({ kind: 'link', origin }))) return { ok: false, error: 'declined' }
    return askRemote({ t: 'link.begin', origin })
  }
  if (msg.t === 'link.finish') return askRemote({ t: 'link.finish', origin, device: msg.device, url: msg.url })
  if (msg.t === 'link.status') return askRemote({ t: 'link.status', origin })
  if (msg.t === 'link.forget') return askRemote({ t: 'link.forget', origin })
  return { ok: false, error: 'unknown request' }
}

chrome.runtime.onMessageExternal?.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.t !== 'string' || !msg.t.startsWith('link.')) return
  trustedOrigin(sender.origin)
    .then(trusted => (trusted ? answerLinkRequest(msg, sender.origin) : { ok: false, error: 'this page cannot link the extension' }))
    .then(sendResponse, err => sendResponse({ ok: false, error: String(err && err.message || err) }))
  return true
})

const extensionOrigin = `chrome-extension://${chrome.runtime.id}`

async function serverStatus() {
  const origin = await currentServer()
  return { origin, standard: defaultServer(), access: await meetingAccess(), meetButton: await meetButtonOn() }
}

function answerPage(msg, sender, sendResponse) {
  if (sender.frameId !== 0 || typeof msg.t !== 'string') return
  if (sender.origin === MEET_ORIGIN && msg.t.startsWith('meet.')) {
    answerMeet(msg).then(sendResponse, () => sendResponse({ show: false }))
    return true
  }
  if (msg.t !== 'page.ask') return
  currentServer()
    .then(server => (sender.origin === server ? answerLinkRequest(msg.message || {}, server) : { ok: false, error: 'this page cannot link the extension' }))
    .then(sendResponse, err => sendResponse({ ok: false, error: String(err && err.message || err) }))
  return true
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || sender.id !== chrome.runtime.id) return
  if (sender.tab && sender.origin !== extensionOrigin) return answerPage(msg, sender, sendResponse)
  if (msg.t === 'link.request') {
    const request = confirmations.get(msg.request)
    sendResponse(request ? { ok: true, kind: request.kind, origin: request.origin, unlinks: request.unlinks } : { ok: false })
    return
  }
  if (msg.t === 'server.use') {
    proposeServer(msg.address).then(sendResponse, () => sendResponse({ ok: false, error: 'failed' }))
    return true
  }
  if (msg.t === 'server.reset') {
    useServer(defaultServer()).then(sendResponse, () => sendResponse({ ok: false, error: 'failed' }))
    return true
  }
  if (msg.t === 'server.status') {
    serverStatus().then(sendResponse)
    return true
  }
  if (msg.t === 'link.decide') {
    confirmations.get(msg.request)?.finish(msg.allow === true)
    sendResponse({ ok: true })
    return
  }
  if (msg.t === 'link.forget' && typeof msg.origin === 'string') {
    askRemote({ t: 'link.forget', origin: msg.origin }).then(sendResponse)
    return true
  }
})

async function keepRemoteAlive() {
  if ((await remoteOrigins()).length) await ensureOffscreen()
}

async function localOff() {
  if ((await remoteOrigins()).length) return toBridge({ t: 'local-off' })
  return closeOffscreen()
}

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'canopy-remote') return
  remote = port
  try {
    port.postMessage({ t: 'init', version: chrome.runtime.getManifest().version, browser: chromeVersion() })
  } catch {}
  while (remoteOutbox.length) {
    try { port.postMessage(remoteOutbox.shift()) } catch { break }
  }
  port.onDisconnect.addListener(() => { if (remote === port) remote = null })
  port.onMessage.addListener(async msg => {
    if (msg.t === 'answer') {
      const settle = remoteWaiting.get(msg.id)
      if (settle) {
        remoteWaiting.delete(msg.id)
        settle(msg.answer)
      }
      return
    }
    if (msg.t === 'links') {
      await chrome.storage.local.set({ remoteOrigins: Array.isArray(msg.origins) ? msg.origins : [] })
      return
    }
    if (msg.t !== 'op' || typeof msg.owner !== 'string' || !msg.owner.startsWith('remote:')) return
    let res
    try {
      res = await runOp(msg.op, msg.args || {}, msg.owner)
    } catch (err) {
      res = { ok: false, error: String(err && err.message || err) }
    }
    try { port.postMessage({ t: 'result', id: msg.id, ...res }) } catch {}
  })
})

// Watchdog only. The offscreen document holds the socket and reconnects on its
// own; this is here for the case where the document itself is gone (browser
// startup, a crash, an extension reload).
chrome.alarms.create('canopy-keepalive', { periodInMinutes: 1 })
chrome.alarms.onAlarm.addListener(() => {
  ensureBridge()
  keepRemoteAlive()
})
chrome.runtime.onStartup.addListener(() => {
  ensureBridge()
  keepRemoteAlive()
})
chrome.runtime.onInstalled.addListener(() => {
  ensureBridge()
  keepRemoteAlive()
})
chrome.action.onClicked.addListener(() => {
  chrome.runtime.openOptionsPage()
  if (!native) ensureBridge()
})
// Pasting a new code in the options page re-pairs without a browser restart.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.canopySecret && !native) toBridge({ t: 'repair' })
})
ensureBridge()
keepRemoteAlive()
