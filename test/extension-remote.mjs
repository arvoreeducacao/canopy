import assert from 'node:assert/strict'
import { test } from 'node:test'
import { connectBridge, fakeChrome, fakePort, loadBackground, settle } from './fake-chrome.mjs'

const OWNER = 'remote:https://polen.example.com'

function connectRemote(chrome) {
  const port = fakePort('canopy-remote')
  chrome.runtime.onConnect.fire(port)
  let seq = 0
  const op = (name, args = {}, owner = OWNER) => new Promise(resolve => {
    const id = ++seq
    const before = port.sent.length
    port.onMessage.fire({ t: 'op', id, op: name, args, owner })
    const poll = () => {
      const found = port.sent.slice(before).find(m => m.t === 'result' && m.id === id)
      if (found) return resolve(found)
      setTimeout(poll, 1)
    }
    poll()
  })
  return { port, op }
}

function external(chrome, message, origin) {
  return new Promise(resolve => {
    chrome.runtime.onMessageExternal.fire(message, { origin }, answer => resolve(JSON.parse(JSON.stringify(answer))))
  })
}

test('a linked site and the local daemon cannot touch each other tabs', async () => {
  const chrome = fakeChrome()
  loadBackground(chrome)
  const local = connectBridge(chrome)
  const remote = connectRemote(chrome)
  const mine = await remote.op('tabs.create', { url: 'https://crm.example.com/' })
  const theirs = await local.op('tabs.create', { url: 'https://example.com/' })
  assert.equal((await remote.op('attach', { tabId: mine.result.tabId })).ok, true)
  const crossed = await remote.op('attach', { tabId: theirs.result.tabId })
  assert.equal(crossed.ok, false)
  assert.match(crossed.error, /not opened by Canopy/)
  const back = await local.op('cdp', { tabId: mine.result.tabId, method: 'Runtime.evaluate', params: {} })
  assert.equal(back.ok, false)
  const other = await remote.op('attach', { tabId: mine.result.tabId }, 'remote:https://other.example.com')
  assert.equal(other.ok, false)
})

test('a linked site lists only the tabs it opened', async () => {
  const chrome = fakeChrome()
  loadBackground(chrome)
  await chrome.tabs.create({ url: 'https://mail.example.com/' })
  const remote = connectRemote(chrome)
  const mine = await remote.op('tabs.create', { url: 'https://crm.example.com/' })
  const listed = await remote.op('tabs.list')
  assert.deepEqual(listed.result.map(t => t.tabId), [mine.result.tabId])
  assert.deepEqual([...(await remote.op('tabs.orphans')).result], [mine.result.tabId])
  const local = connectBridge(chrome)
  assert.deepEqual([...(await local.op('tabs.orphans')).result], [])
})

test('the events of a linked tab go to the linked site, not to the daemon', async () => {
  const chrome = fakeChrome()
  loadBackground(chrome)
  const local = connectBridge(chrome)
  const remote = connectRemote(chrome)
  const mine = await remote.op('tabs.create', { url: 'https://crm.example.com/' })
  const theirs = await local.op('tabs.create', { url: 'https://example.com/' })
  const localBefore = local.port.sent.length
  const remoteBefore = remote.port.sent.length
  chrome.debugger.onEvent.fire({ tabId: mine.result.tabId }, 'Page.loadEventFired', {})
  chrome.debugger.onEvent.fire({ tabId: theirs.result.tabId }, 'Page.frameNavigated', {})
  chrome.tabs.onRemoved.fire(mine.result.tabId)
  await settle()
  const toRemote = remote.port.sent.slice(remoteBefore).filter(m => m.t === 'event')
  const toLocal = local.port.sent.slice(localBefore).filter(m => m.t === 'event')
  assert.deepEqual(toRemote.map(m => [m.owner, m.payload.event, m.payload.method]), [
    [OWNER, 'cdp', 'Page.loadEventFired'],
    [OWNER, 'tab.removed', undefined]
  ])
  assert.deepEqual(toLocal.map(m => [m.payload.event, m.payload.method]), [['cdp', 'Page.frameNavigated']])
})

test('the remote channel refuses ops that do not name a linked site', async () => {
  const chrome = fakeChrome()
  loadBackground(chrome)
  const remote = connectRemote(chrome)
  remote.port.onMessage.fire({ t: 'op', id: 77, op: 'tabs.create', args: { url: 'https://example.com/' }, owner: 'local' })
  await settle()
  assert.equal(remote.port.sent.some(m => m.t === 'result' && m.id === 77), false)
  assert.equal(chrome._tabs.size, 0)
})

test('only a trusted site can ask to link, and the person confirms it in the extension', async () => {
  const chrome = fakeChrome()
  loadBackground(chrome)
  const refused = await external(chrome, { t: 'link.begin' }, 'http://evil.example.com')
  assert.deepEqual(refused, { ok: false, error: 'this page cannot link the extension' })
  const loopback = await external(chrome, { t: 'link.begin' }, 'http://localhost:5199')
  assert.equal(loopback.ok, false)
  assert.equal(chrome.calls.windows.length, 0)

  const asking = external(chrome, { t: 'link.begin' }, 'https://polen.example.com')
  await settle()
  assert.equal(chrome.calls.windows.length, 1)
  const request = new URL(chrome.calls.windows[0].url, 'chrome-extension://x/').searchParams.get('request')
  const shown = await new Promise(resolve => chrome.runtime.onMessage.fire({ t: 'link.request', request }, { id: chrome.runtime.id }, answer => resolve(JSON.parse(JSON.stringify(answer)))))
  assert.deepEqual(shown, { ok: true, origin: 'https://polen.example.com' })
  chrome.runtime.onMessage.fire({ t: 'link.decide', request, allow: false }, { id: chrome.runtime.id }, () => {})
  assert.deepEqual(await asking, { ok: false, error: 'declined' })
  assert.deepEqual(chrome.calls.removedWindows, [901])
})

test('closing the confirmation window declines the link', async () => {
  const chrome = fakeChrome()
  loadBackground(chrome)
  const asking = external(chrome, { t: 'link.begin' }, 'https://polen.example.com')
  await settle()
  chrome.windows.onRemoved.fire(901)
  assert.deepEqual(await asking, { ok: false, error: 'declined' })
})

test('an allowed link is handed to the offscreen document that keeps the keys', async () => {
  const chrome = fakeChrome()
  loadBackground(chrome)
  const remote = connectRemote(chrome)
  const asking = external(chrome, { t: 'link.begin' }, 'https://polen.example.com')
  await settle()
  const request = new URL(chrome.calls.windows[0].url, 'chrome-extension://x/').searchParams.get('request')
  chrome.runtime.onMessage.fire({ t: 'link.decide', request, allow: true }, { id: chrome.runtime.id }, () => {})
  await settle()
  const handed = remote.port.sent.find(m => m.t === 'link.begin')
  assert.equal(handed.origin, 'https://polen.example.com')
  remote.port.onMessage.fire({ t: 'answer', id: handed.id, answer: { ok: true, publicKey: { kty: 'EC' } } })
  assert.deepEqual(await asking, { ok: true, publicKey: { kty: 'EC' } })
})

test('with a linked site, the native host takes over the daemon without closing the offscreen document', async () => {
  const chrome = fakeChrome({
    nativeHost: port => {
      queueMicrotask(() => port.onMessage.fire({ host: 'ready' }))
    }
  })
  chrome._localStore.remoteOrigins = ['https://polen.example.com']
  loadBackground(chrome)
  await settle()
  await settle()
  assert.equal(chrome.calls.closedOffscreen, 0)
  assert.ok(chrome.calls.offscreen >= 1)
  const bridge = connectBridge(chrome)
  await settle()
  assert.ok(bridge.port.sent.some(m => m.t === 'local-off'))
})
