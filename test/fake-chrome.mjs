import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const extensionDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'extension')

function event() {
  const listeners = []
  return {
    listeners,
    addListener: fn => listeners.push(fn),
    removeListener: fn => {
      const i = listeners.indexOf(fn)
      if (i >= 0) listeners.splice(i, 1)
    },
    fire: (...args) => listeners.map(fn => fn(...args))
  }
}

export function fakePort(name) {
  const sent = []
  const port = {
    name,
    sent,
    onMessage: event(),
    onDisconnect: event(),
    postMessage: msg => sent.push(msg),
    disconnect: () => {}
  }
  return port
}

const manifest = JSON.parse(readFileSync(path.join(extensionDir, 'manifest.json'), 'utf8'))
export const defaultServer = manifest.externally_connectable.matches[0].replace(/\/\*$/, '')

const read = (store, key) => {
  const keys = Array.isArray(key) ? key : [key]
  return Object.fromEntries(keys.filter(k => k in store).map(k => [k, store[k]]))
}

export function fakeChrome({ nativeHost = null, installType = 'normal' } = {}) {
  let nextTabId = 100
  const tabs = new Map()
  const sessionStore = {}
  const localStore = {}
  const debuggee = new Set()
  const calls = { attach: [], sendCommand: [], offscreen: 0, closedOffscreen: 0, connectNative: [], lastErrorChecked: [], optionsOpened: 0, windows: [], removedWindows: [], messages: [], tabs: [] }
  const faults = { sessionGet: 0 }
  let offscreenOpen = false
  const granted = new Set(manifest.host_permissions)
  const scripts = new Map()

  const chrome = {
    calls,
    faults,
    tabs: {
      create: async ({ url }) => {
        calls.tabs.push(url)
        const tab = { id: nextTabId++, url, title: '', active: false, windowId: 1, groupId: -1 }
        tabs.set(tab.id, tab)
        return tab
      },
      get: async id => {
        if (!tabs.has(id)) throw new Error(`No tab with id: ${id}.`)
        return tabs.get(id)
      },
      remove: async id => { tabs.delete(id) },
      update: async () => ({}),
      query: async () => [...tabs.values()],
      group: async () => 1,
      onActivated: event(),
      onRemoved: event()
    },
    tabGroups: { query: async () => [], update: async () => ({}) },
    windows: {
      update: async () => ({}),
      create: async options => {
        calls.windows.push(options)
        return { id: 900 + calls.windows.length }
      },
      remove: async id => { calls.removedWindows.push(id) },
      onRemoved: event()
    },
    debugger: {
      attach: async ({ tabId }) => {
        calls.attach.push(tabId)
        debuggee.add(tabId)
      },
      sendCommand: async ({ tabId }, method) => {
        calls.sendCommand.push({ tabId, method })
        if (!debuggee.has(tabId)) throw new Error('Debugger is not attached to the tab with id: ' + tabId + '.')
        return {}
      },
      onEvent: event(),
      onDetach: event()
    },
    storage: {
      session: {
        get: async key => {
          if (faults.sessionGet > 0) {
            faults.sessionGet--
            throw new Error('storage unavailable')
          }
          return read(sessionStore, key)
        },
        set: async obj => { Object.assign(sessionStore, obj) }
      },
      local: {
        get: async key => read(localStore, key),
        set: async obj => { Object.assign(localStore, obj) }
      },
      onChanged: event()
    },
    action: {
      badge: { text: '', title: '' },
      setBadgeText: ({ text }) => { chrome.action.badge.text = text },
      setBadgeBackgroundColor: () => {},
      setTitle: ({ title }) => { chrome.action.badge.title = title },
      onClicked: event()
    },
    offscreen: {
      hasDocument: async () => offscreenOpen,
      createDocument: async () => {
        calls.offscreen++
        offscreenOpen = true
      },
      closeDocument: async () => {
        calls.closedOffscreen++
        offscreenOpen = false
      }
    },
    i18n: { getMessage: key => `message:${key}` },
    management: { getSelf: async () => ({ installType }) },
    permissions: {
      contains: async ({ origins }) => origins.every(origin => granted.has(origin)),
      remove: async ({ origins }) => origins.forEach(origin => granted.delete(origin))
    },
    scripting: {
      registerContentScripts: async list => list.forEach(script => scripts.set(script.id, script)),
      unregisterContentScripts: async ({ ids }) => {
        for (const id of ids) if (!scripts.delete(id)) throw new Error(`Nonexistent script ID '${id}'`)
      }
    },
    alarms: { create: () => {}, onAlarm: event() },
    runtime: {
      lastError: undefined,
      onConnect: event(),
      onMessage: event(),
      onMessageExternal: event(),
      onStartup: event(),
      onInstalled: event(),
      id: 'canopy-test-extension',
      getManifest: () => manifest,
      sendMessage: async message => { calls.messages.push(message) },
      openOptionsPage: () => { calls.optionsOpened++ },
      getContexts: async () => (offscreenOpen ? [{}] : []),
      connectNative: name => {
        calls.connectNative.push(name)
        const port = fakePort(name)
        queueMicrotask(() => {
          if (nativeHost && nativeHost(port, chrome) !== false) return
          let checked = false
          Object.defineProperty(chrome.runtime, 'lastError', {
            configurable: true,
            get: () => {
              checked = true
              return { message: 'Specified native messaging host not found.' }
            }
          })
          port.onDisconnect.fire(port)
          Object.defineProperty(chrome.runtime, 'lastError', { configurable: true, writable: true, value: undefined })
          calls.lastErrorChecked.push(checked)
        })
        return port
      }
    },
    _tabs: tabs,
    _sessionStore: sessionStore,
    _localStore: localStore,
    _granted: granted,
    _scripts: scripts
  }
  return chrome
}

export function loadBackground(chrome, { fetch = async () => { throw new TypeError('Failed to fetch') } } = {}) {
  const context = vm.createContext({
    chrome,
    fetch,
    URL,
    AbortSignal,
    console,
    setTimeout,
    clearTimeout,
    queueMicrotask,
    crypto,
    navigator: { userAgent: 'Mozilla/5.0 Chrome/140.0.0.0' }
  })
  const run = file => vm.runInContext(readFileSync(path.join(extensionDir, file), 'utf8'), context, { filename: file })
  context.importScripts = (...files) => files.forEach(run)
  run('background.js')
  return context
}

export function connectBridge(chrome) {
  const port = fakePort('canopy-bridge')
  chrome.runtime.onConnect.fire(port)
  let seq = 0
  const op = (name, args = {}) => new Promise(resolve => {
    const id = ++seq
    const before = port.sent.length
    port.onMessage.fire({ t: 'op', id, op: name, args })
    const poll = () => {
      const found = port.sent.slice(before).find(m => m.t === 'result' && m.id === id)
      if (found) return resolve(found)
      setTimeout(poll, 1)
    }
    poll()
  })
  return { port, op }
}

export function say(chrome, message, sender = { id: chrome.runtime.id }) {
  return new Promise(resolve => {
    const answers = chrome.runtime.onMessage.fire(message, { id: chrome.runtime.id, ...sender }, answer => resolve(JSON.parse(JSON.stringify(answer))))
    if (!answers.includes(true)) setTimeout(() => resolve(undefined), 5)
  })
}

export async function decide(chrome, allow) {
  await settle()
  const request = new URL(chrome.calls.windows.at(-1).url, 'chrome-extension://x/').searchParams.get('request')
  const shown = await say(chrome, { t: 'link.request', request })
  await say(chrome, { t: 'link.decide', request, allow })
  return shown
}

export const settle = () => new Promise(resolve => setTimeout(resolve, 5))
