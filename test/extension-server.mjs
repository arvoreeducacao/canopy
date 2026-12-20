import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { decide, defaultServer, fakeChrome, fakePort, loadBackground, say, settle } from './fake-chrome.mjs'

const OTHER = 'https://polen.example.com'
const page = (origin, frameId = 0) => ({ id: 'canopy-test-extension', origin, frameId, tab: { id: 7 } })

function answerLinks(chrome) {
  const port = fakePort('canopy-remote')
  const asked = []
  port.postMessage = msg => {
    if (!String(msg.t).startsWith('link.')) return
    asked.push([msg.t, msg.origin])
    queueMicrotask(() => port.onMessage.fire({ t: 'answer', id: msg.id, answer: { ok: true, linked: false } }))
  }
  chrome.runtime.onConnect.fire(port)
  return asked
}

async function choose(chrome, origin, { allow = true, grant = true } = {}) {
  const changing = say(chrome, { t: 'server.use', address: origin })
  if (grant) chrome._granted.add(`${new URL(origin).origin}/*`)
  const shown = await decide(chrome, allow)
  return { answer: await changing, shown }
}

test('the server address is https, or http on this computer, and nothing else', () => {
  const { serverOrigin } = loadBackground(fakeChrome())
  assert.equal(serverOrigin('polen.example.com'), OTHER)
  assert.equal(serverOrigin('  https://POLEN.example.com/home?x=1 '), OTHER)
  assert.equal(serverOrigin('https://polen.example.com:8443'), `${OTHER}:8443`)
  assert.equal(serverOrigin('http://localhost:3000/'), 'http://localhost:3000')
  assert.equal(serverOrigin('http://127.0.0.1:3000'), 'http://127.0.0.1:3000')
  for (const refused of ['http://polen.example.com', 'http://localhost.example.com', 'http://[::1]:3000', 'https://user:pass@example.com', '*.example.com', 'not a host', 'ftp://example.com', 'javascript:alert(1)', 'chrome://settings', '', null, 7]) {
    assert.equal(serverOrigin(refused), null, String(refused))
  }
})

test('a new server counts only after the person confirms it in the extension', async () => {
  const chrome = fakeChrome()
  const { currentServer } = loadBackground(chrome)
  assert.equal(await currentServer(), defaultServer)
  const declined = await choose(chrome, OTHER, { allow: false, grant: false })
  assert.deepEqual(declined.answer, { ok: false, error: 'declined' })
  assert.deepEqual(declined.shown, { ok: true, kind: 'server', origin: OTHER, unlinks: null })
  assert.equal(await currentServer(), defaultServer)
  const { answer } = await choose(chrome, OTHER)
  assert.deepEqual(answer, { ok: true, origin: OTHER })
  assert.equal(await currentServer(), OTHER)
})

test('confirming without the browser permission changes nothing', async () => {
  const chrome = fakeChrome()
  const { currentServer } = loadBackground(chrome)
  const { answer } = await choose(chrome, OTHER, { grant: false })
  assert.deepEqual(answer, { ok: false, error: 'no_permission' })
  assert.equal(await currentServer(), defaultServer)
  assert.equal(chrome._scripts.size, 0)
})

test('the page bridge runs only on the chosen server', async () => {
  const chrome = fakeChrome()
  loadBackground(chrome)
  await choose(chrome, OTHER)
  assert.deepEqual([...chrome._scripts.values()].map(script => [...script.matches]), [[`${OTHER}/*`]])
  await say(chrome, { t: 'server.reset' })
  assert.equal(chrome._scripts.size, 0)
  assert.equal(chrome._granted.has(`${OTHER}/*`), false)
  assert.equal(chrome._granted.has(`${defaultServer}/*`), true)
})

test('changing the server unlinks the previous one, and the window says so', async () => {
  const chrome = fakeChrome()
  chrome._localStore.remoteOrigins = [defaultServer]
  loadBackground(chrome)
  const asked = answerLinks(chrome)
  const { shown } = await choose(chrome, OTHER)
  assert.equal(shown.unlinks, defaultServer)
  assert.deepEqual(asked, [['link.forget', defaultServer]])
})

test('only the current server can talk to the extension', async () => {
  const chrome = fakeChrome()
  loadBackground(chrome)
  answerLinks(chrome)
  const ask = origin => say(chrome, { t: 'page.ask', message: { t: 'link.status' } }, page(origin))
  const external = origin => new Promise(resolve => chrome.runtime.onMessageExternal.fire({ t: 'link.status' }, { origin }, answer => resolve(answer.ok)))
  assert.equal((await ask(OTHER)).ok, false)
  assert.equal(await external(defaultServer), true)
  await choose(chrome, OTHER)
  assert.equal((await ask(OTHER)).ok, true)
  assert.equal((await ask('https://evil.example.com')).ok, false)
  assert.equal(await external(defaultServer), false)
})

test('a page cannot reach what belongs to the options page', async () => {
  const chrome = fakeChrome()
  const { currentServer } = loadBackground(chrome)
  for (const message of [{ t: 'server.use', address: OTHER }, { t: 'server.reset' }, { t: 'server.status' }, { t: 'link.decide', request: 'x', allow: true }, { t: 'page.ask', message: { t: 'server.reset' } }]) {
    const answer = await say(chrome, message, page(defaultServer))
    assert.notEqual(answer?.ok, true, message.t)
  }
  assert.equal(await say(chrome, { t: 'page.ask', message: { t: 'link.status' } }, page(defaultServer, 3)), undefined)
  await settle()
  assert.equal(chrome.calls.windows.length, 0)
  assert.equal(await currentServer(), defaultServer)
})

test('a development install still links a page on this computer', async () => {
  const ask = chrome => new Promise(resolve => chrome.runtime.onMessageExternal.fire({ t: 'link.status' }, { origin: 'http://localhost:5173' }, answer => resolve(answer.ok)))
  for (const [installType, linked] of [['normal', false], ['development', true]]) {
    const chrome = fakeChrome({ installType })
    loadBackground(chrome)
    answerLinks(chrome)
    assert.equal(await ask(chrome), linked)
  }
})

function loadPageBridge(origin) {
  const listeners = []
  const posted = []
  const sent = []
  const marks = new Map()
  const window = {
    location: { origin },
    addEventListener: (type, listener) => { if (type === 'message') listeners.push(listener) },
    postMessage: (data, target) => posted.push({ data, target })
  }
  const context = {
    window,
    location: window.location,
    addEventListener: window.addEventListener,
    postMessage: window.postMessage,
    document: { documentElement: { setAttribute: (name, value) => marks.set(name, value) } },
    chrome: { runtime: { sendMessage: async message => { sent.push(message); return { ok: true, linked: false } } } }
  }
  vm.runInNewContext(readFileSync(new URL('../extension/page-bridge.js', import.meta.url), 'utf8'), context)
  const hear = data => Promise.all(listeners.map(listener => listener({ source: window, origin, data })))
  const hearFrom = (source, from, data) => Promise.all(listeners.map(listener => listener({ source, origin: from, data })))
  return { marks, posted, sent, hear, hearFrom }
}

test('the page bridge marks the page and passes on only link messages from the page itself', async () => {
  const bridge = loadPageBridge(OTHER)
  assert.equal(bridge.marks.get('data-polen-extension'), '')
  await bridge.hear({ polenExtension: 'ask', id: 'a', message: { t: 'link.status', extra: 'dropped' } })
  await bridge.hear({ polenExtension: 'ask', id: 'b', message: { t: 'server.use', address: 'https://evil.example' } })
  await bridge.hearFrom({}, OTHER, { polenExtension: 'ask', id: 'c', message: { t: 'link.status' } })
  await bridge.hearFrom(undefined, 'https://evil.example', { polenExtension: 'ask', id: 'd', message: { t: 'link.status' } })
  const plain = value => JSON.parse(JSON.stringify(value))
  assert.deepEqual(plain(bridge.sent), [{ t: 'page.ask', message: { t: 'link.status' } }])
  assert.deepEqual(plain(bridge.posted), [{ data: { polenExtension: 'answer', id: 'a', answer: { ok: true, linked: false } }, target: OTHER }])
})
