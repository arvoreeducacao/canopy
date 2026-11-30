import { Controller } from './lib/core.js'
import { ExtensionTransport } from './lib/cdp/extension-transport.js'
import { RemoteLink, createLinkKeys, linkUrlAllowed } from './lib/remote-link.js'

const DB_NAME = 'canopy-links'
const STORE = 'links'
const PENDING_MS = 5 * 60 * 1000
const DEVICE = /^[A-Za-z0-9_-]{1,120}$/
const loopbackOrigin = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/

let workerPort = null
let seq = 0
let version = ''
let browser = navigator.userAgent.match(/(Chrome\/[\d.]+)/)?.[1] || 'chromium'
const waiting = new Map()
const links = new Map()
const pending = new Map()
let started = null

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'origin' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function inStore(mode, work) {
  const db = await openDb()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, mode)
      const request = work(transaction.objectStore(STORE))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    db.close()
  }
}

const readRecords = () => inStore('readonly', store => store.getAll())
const saveRecord = record => inStore('readwrite', store => store.put(record))
const dropRecord = origin => inStore('readwrite', store => store.delete(origin))

function port() {
  if (workerPort) return workerPort
  workerPort = chrome.runtime.connect({ name: 'canopy-remote' })
  workerPort.onMessage.addListener(onWorkerMessage)
  workerPort.onDisconnect.addListener(() => {
    workerPort = null
    for (const [, settle] of waiting) settle({ ok: false, error: 'extension worker restarted' })
    waiting.clear()
  })
  return workerPort
}

function post(message) {
  try {
    port().postMessage(message)
  } catch {
    workerPort = null
  }
}

function ask(message) {
  return new Promise(resolve => {
    const id = ++seq
    waiting.set(id, resolve)
    try {
      port().postMessage({ ...message, id })
    } catch {
      workerPort = null
      waiting.delete(id)
      resolve({ ok: false, error: 'extension worker unreachable' })
    }
  })
}

function workerSocket(owner) {
  const listeners = { message: [], close: [] }
  const deliver = message => {
    const raw = JSON.stringify(message)
    for (const fn of listeners.message) fn(raw)
  }
  return {
    readyState: 1,
    deliver,
    on(name, fn) {
      (listeners[name] ||= []).push(fn)
    },
    send(raw) {
      const message = JSON.parse(raw)
      if (message.event === 'ping') return deliver({ event: 'pong' })
      if (message.id === undefined) return
      const { id, op, ...args } = message
      ask({ t: 'op', op, args, owner }).then(answer => {
        deliver(answer.ok ? { id, ok: true, result: answer.result } : { id, ok: false, error: answer.error })
      })
    },
    close() {
      for (const fn of listeners.close) fn()
    }
  }
}

function announce() {
  post({ t: 'links', origins: [...links.keys()] })
}

async function startLink(record) {
  const owner = `remote:${record.origin}`
  const socket = workerSocket(owner)
  const controller = new Controller(null, { restrictUrls: !loopbackOrigin.test(record.origin) })
  const transport = new ExtensionTransport()
  controller.addTransport(transport)
  const orphans = await ask({ t: 'op', op: 'tabs.orphans', args: {}, owner })
  transport.attachSocket(socket, { browser, orphans: orphans.ok ? orphans.result : [] })
  const link = new RemoteLink({ url: record.url, device: record.device, privateKey: record.privateKey, controller, browser, version })
  link.on('revoked', () => forget(record.origin))
  links.set(record.origin, { record, owner, socket, controller, link })
  link.start()
}

async function stopLink(origin) {
  const entry = links.get(origin)
  if (!entry) return
  links.delete(origin)
  entry.link.stop()
  for (const tab of [...entry.controller.tabs.values()]) await entry.controller.closeTab(tab.id).catch(() => {})
}

async function forget(origin) {
  await stopLink(origin)
  await dropRecord(origin).catch(() => {})
  announce()
}

function pendingKeys(origin) {
  const entry = pending.get(origin)
  if (!entry || Date.now() - entry.at > PENDING_MS) {
    pending.delete(origin)
    return null
  }
  return entry.keys
}

async function answer(message) {
  await started
  const origin = message.origin
  if (message.t === 'link.status') {
    const entry = links.get(origin)
    return { ok: true, version, linked: !!entry, device: entry ? entry.record.device : null, state: entry ? entry.link.state : 'idle' }
  }
  if (message.t === 'link.begin') {
    const keys = await createLinkKeys()
    pending.set(origin, { keys, at: Date.now() })
    return { ok: true, publicKey: keys.publicKey, browser, version }
  }
  if (message.t === 'link.finish') {
    const keys = pendingKeys(origin)
    if (!keys) return { ok: false, error: 'start the link again' }
    if (typeof message.device !== 'string' || !DEVICE.test(message.device)) return { ok: false, error: 'invalid device' }
    if (!linkUrlAllowed(origin, message.url)) return { ok: false, error: 'the link address must be on the same site as the page' }
    pending.delete(origin)
    await stopLink(origin)
    const record = { origin, url: message.url, device: message.device, privateKey: keys.privateKey, publicKey: keys.publicKey, linkedAt: Date.now() }
    await saveRecord(record)
    await startLink(record)
    announce()
    return { ok: true }
  }
  if (message.t === 'link.forget') {
    await forget(origin)
    return { ok: true }
  }
  return { ok: false, error: 'unknown request' }
}

function onWorkerMessage(message) {
  if (message.t === 'init') {
    version = message.version || version
    browser = message.browser || browser
    for (const entry of links.values()) entry.link.version = version
    return
  }
  if (message.t === 'result') {
    const settle = waiting.get(message.id)
    if (settle) {
      waiting.delete(message.id)
      settle(message)
    }
    return
  }
  if (message.t === 'event') {
    links.get(String(message.owner).slice('remote:'.length))?.socket.deliver(message.payload)
    return
  }
  if (typeof message.t === 'string' && message.t.startsWith('link.')) {
    answer(message).catch(err => ({ ok: false, error: String(err && err.message || err) }))
      .then(result => post({ t: 'answer', id: message.id, answer: result }))
  }
}

chrome.runtime.onMessage.addListener(message => {
  if (message && message.t === 'wake-remote') port()
})

started = (async () => {
  port()
  const records = await readRecords().catch(() => [])
  for (const record of records) await startLink(record).catch(() => {})
  announce()
})()
