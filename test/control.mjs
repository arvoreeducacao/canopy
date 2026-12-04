import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { test, after } from 'node:test'
import { Controller } from '../src/core.js'
import { Recorder } from '../src/recorder.js'
import { OVERLAY_WORLD, OVERLAY_SETUP, BADGE_OFF } from '../src/overlay.js'

const dataDir = mkdtempSync(path.join(os.tmpdir(), 'canopy-control-'))
after(() => rmSync(dataDir, { recursive: true, force: true }))

const flush = () => new Promise(r => setTimeout(r, 30))

function harness() {
  const transport = new EventEmitter()
  transport.kind = 'extension'
  transport.ready = true
  transport.sent = []
  transport.failNextOverlay = false
  let worldSeq = 10
  transport.createTab = async () => ({ extTabId: 1 })
  transport.closeTab = async () => {}
  transport.activateTab = async () => {}
  transport.attach = async () => {}
  transport.send = async (ref, method, params = {}) => {
    transport.sent.push({ method, params })
    if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'MAIN' } } }
    if (method === 'Page.createIsolatedWorld') return { executionContextId: ++worldSeq }
    if (method === 'Runtime.evaluate' && transport.failNextOverlay && params.contextId) {
      transport.failNextOverlay = false
      throw new Error('Cannot find context with specified id')
    }
    return {}
  }
  transport.matches = () => true
  transport.refKey = () => 'ext:1'
  const controller = new Controller(new Recorder(path.join(dataDir, 'sessions')))
  controller.addTransport(transport)
  return { controller, transport }
}

function stubOverlayDom() {
  const byId = new Map()
  const winListeners = new Map()
  const makeEl = tag => {
    const listeners = new Map()
    const attrs = new Map()
    const el = {
      tagName: tag.toUpperCase(),
      _id: '',
      get id() { return this._id },
      set id(v) {
        if (this._id) byId.delete(this._id)
        this._id = v
        if (v) byId.set(v, this)
      },
      type: '',
      className: '',
      textContent: '',
      hidden: false,
      style: {},
      children: [],
      parentNode: null,
      isConnected: false,
      offsetWidth: 100,
      setAttribute(k, v) { attrs.set(k, String(v)) },
      getAttribute(k) { return attrs.get(k) ?? null },
      appendChild(child) {
        child.parentNode = this
        child.isConnected = true
        this.children.push(child)
        return child
      },
      remove() {
        this.isConnected = false
        if (this._id && byId.get(this._id) === this) byId.delete(this._id)
        if (this.parentNode) {
          this.parentNode.children = this.parentNode.children.filter(c => c !== this)
        }
      },
      contains(target) {
        if (target === this) return true
        return this.children.some(c => c.contains(target))
      },
      addEventListener(type, fn) {
        const list = listeners.get(type) || []
        list.push(fn)
        listeners.set(type, list)
      },
      dispatch(type, evt = {}) {
        const event = {
          target: this,
          isTrusted: true,
          stopPropagation() {},
          stopImmediatePropagation() {},
          preventDefault() {},
          ...evt
        }
        for (const fn of listeners.get(type) || []) fn(event)
      }
    }
    return el
  }
  const root = makeEl('html')
  root.isConnected = true
  const document = {
    title: 'AI \u00B7 Example',
    documentElement: root,
    adoptedStyleSheets: [],
    createElement: tag => makeEl(tag),
    createElementNS: (_ns, tag) => makeEl(tag),
    getElementById: id => byId.get(id) || null,
    querySelector: () => null,
    querySelectorAll: () => []
  }
  const controls = []
  const window = {
    document,
    __canopyControl: payload => controls.push(JSON.parse(payload)),
    addEventListener(type, fn) {
      const list = winListeners.get(type) || []
      list.push(fn)
      winListeners.set(type, list)
    }
  }
  const findButtons = node => {
    const out = []
    if (node.tagName === 'BUTTON') out.push(node)
    for (const child of node.children || []) out.push(...findButtons(child))
    return out
  }
  new Function('window', 'document', 'requestAnimationFrame', 'setTimeout', OVERLAY_SETUP)(
    window, document, fn => fn(), () => {}
  )
  return { window, document, controls, buttons: () => findButtons(byId.get('__canopy_pill')) }
}

test('control binding lives in the isolated overlay world and supports takeover, resume, stop and dismiss', async () => {
  const { controller, transport } = harness()
  const tab = await controller.openTab('https://example.test/', { label: 'Check invoice' })
  await flush()

  const binding = transport.sent.find(s => s.method === 'Runtime.addBinding')
  assert.deepEqual(binding.params, { name: '__canopyControl', executionContextName: OVERLAY_WORLD })

  transport.sent.length = 0
  transport.emit('cdpEvent', {
    method: 'Runtime.bindingCalled',
    params: { name: '__canopyControl', payload: JSON.stringify({ action: 'takeover' }) }
  })
  await flush()

  assert.equal(tab.takenOver, true)
  assert.equal(tab.stopRequested, false)
  assert.equal(tab.driving, false)
  assert.ok(transport.sent.some(s => s.method === 'Runtime.evaluate' && s.params.contextId && String(s.params.expression).includes('paused("Check invoice","takeover")')))
  await assert.rejects(() => controller.navigate(tab.id, 'https://example.test/next'), /TOOK OVER/)

  transport.sent.length = 0
  transport.emit('cdpEvent', {
    method: 'Runtime.bindingCalled',
    params: { name: '__canopyControl', payload: JSON.stringify({ action: 'dismiss' }) }
  })
  await flush()
  assert.equal(tab.pillDismissed, false)

  transport.sent.length = 0
  transport.emit('cdpEvent', {
    method: 'Runtime.bindingCalled',
    params: { name: '__canopyControl', payload: JSON.stringify({ action: 'resume' }) }
  })
  await flush()

  assert.equal(tab.takenOver, false)
  assert.equal(tab.stopRequested, false)
  assert.equal(tab.driving, true)
  assert.ok(transport.sent.some(s => s.method === 'Runtime.evaluate' && String(s.params.expression).includes('__canopyHumanDriving = false')))
  assert.ok(transport.sent.some(s => s.method === 'Runtime.evaluate' && s.params.contextId && String(s.params.expression).includes('presence("Check invoice")')))
  await controller.navigate(tab.id, 'https://example.test/next')

  transport.sent.length = 0
  transport.emit('cdpEvent', {
    method: 'Runtime.bindingCalled',
    params: { name: '__canopyControl', payload: JSON.stringify({ action: 'stop' }) }
  })
  await flush()

  assert.equal(tab.stopRequested, true)
  assert.equal(tab.driving, false)
  assert.ok(transport.sent.some(s => s.method === 'Runtime.evaluate' && s.params.contextId && String(s.params.expression).includes('paused("Check invoice","stop")')))

  transport.sent.length = 0
  transport.emit('cdpEvent', {
    method: 'Runtime.bindingCalled',
    params: { name: '__canopyControl', payload: JSON.stringify({ action: 'dismiss' }) }
  })
  await flush()
  assert.equal(tab.pillDismissed, true)
  assert.ok(transport.sent.some(s => s.method === 'Runtime.evaluate' && s.params.contextId && String(s.params.expression).includes('hide()')))

  transport.emit('cdpEvent', {
    method: 'Runtime.bindingCalled',
    params: { name: '__canopyControl', payload: JSON.stringify({ action: 'resume' }) }
  })
  await flush()
  assert.equal(tab.stopRequested, false)
  assert.equal(tab.driving, true)
  assert.equal(tab.pillDismissed, false)

  await controller.closeTab(tab.id)
})

test('navigation and debugger re-arm while taken over keep the hand-back pill and human driving mode', async () => {
  const { controller, transport } = harness()
  const tab = await controller.openTab('https://example.test/login', { label: 'Sign in' })
  await flush()
  const initialWorld = tab.overlayContextId

  controller.setControl(tab.id, { takenOver: true })
  await flush()
  transport.sent.length = 0

  transport.emit('cdpEvent', {
    method: 'Page.frameNavigated',
    params: { frame: { id: 'MAIN', url: 'https://sso.example.test/oauth' } }
  })
  transport.emit('cdpEvent', { method: 'Page.loadEventFired', params: {} })
  await flush()

  assert.notEqual(tab.overlayContextId, initialWorld)
  assert.ok(transport.sent.some(s => s.method === 'Runtime.evaluate' && String(s.params.expression).includes('__canopyHumanDriving = true')))
  assert.ok(transport.sent.some(s => s.method === 'Runtime.evaluate' && s.params.contextId === tab.overlayContextId && String(s.params.expression).includes('paused("Sign in","takeover")')))
  assert.equal(transport.sent.some(s => s.method === 'Runtime.evaluate' && String(s.params.expression).includes('__canopyCursor.presence(')), false)

  transport.sent.length = 0
  transport.emit('reattached', { extTabId: 1 })
  await flush()

  assert.ok(transport.sent.some(s => s.method === 'Runtime.addBinding' && s.params.executionContextName === OVERLAY_WORLD))
  assert.ok(transport.sent.some(s => s.method === 'Runtime.evaluate' && String(s.params.expression).includes('__canopyHumanDriving = true')))
  assert.ok(transport.sent.some(s => s.method === 'Runtime.evaluate' && s.params.contextId && String(s.params.expression).includes('paused("Sign in","takeover")')))
  assert.equal(transport.sent.some(s => s.method === 'Runtime.evaluate' && String(s.params.expression).includes('__canopyCursor.presence(')), false)

  await controller.closeTab(tab.id)
})

test('a stale overlay execution context is rebuilt and retried automatically', async () => {
  const { controller, transport } = harness()
  const tab = await controller.openTab('https://example.test/', { label: 'Retry' })
  await flush()
  const before = tab.overlayContextId

  transport.failNextOverlay = true
  controller.setControl(tab.id, { takenOver: true })
  await flush()

  assert.ok(tab.overlayContextId > before)
  assert.ok(transport.sent.some(s => s.method === 'Runtime.evaluate' && s.params.contextId === tab.overlayContextId && String(s.params.expression).includes('paused("Retry","takeover")')))
  await controller.closeTab(tab.id)
})

test('overlay pill switches between Take over, Hand back and Dismiss and ignores untrusted clicks', () => {
  const { window, document, controls, buttons } = stubOverlayDom()
  const byText = label => buttons().find(b => b.textContent === label)

  window.__canopyCursor.presence('Booking')
  assert.equal(window.__canopyCursor.guarding, true)
  assert.equal(byText('Take over').hidden, false)
  assert.equal(byText('Hand back').hidden, true)
  assert.equal(byText('Stop').hidden, false)

  byText('Take over').dispatch('click', { isTrusted: false })
  assert.deepEqual(controls, [])
  assert.equal(window.__canopyCursor.guarding, true)

  byText('Take over').dispatch('click', { isTrusted: true })
  assert.deepEqual(controls, [{ action: 'takeover' }])
  assert.equal(window.__canopyCursor.guarding, false)
  assert.equal(window.__canopyCursor.pill.style.opacity, '1')
  assert.equal(window.__canopyCursor.pill.style.pointerEvents, 'auto')
  assert.equal(byText('Take over').hidden, true)
  assert.equal(byText('Hand back').hidden, false)
  assert.equal(byText('Stop').hidden, false)

  window.__canopyBadge = { title: 'Example' }
  new Function('window', 'document', BADGE_OFF)(window, document)
  assert.equal(document.title, 'Example')
  assert.equal(window.__canopyCursor.pill.style.opacity, '1')

  byText('Hand back').dispatch('click', { isTrusted: false })
  assert.deepEqual(controls, [{ action: 'takeover' }])

  byText('Hand back').dispatch('click', { isTrusted: true })
  assert.deepEqual(controls, [{ action: 'takeover' }, { action: 'resume' }])

  byText('Stop').dispatch('click', { isTrusted: true })
  assert.deepEqual(controls, [{ action: 'takeover' }, { action: 'resume' }, { action: 'stop' }])
  assert.equal(byText('Hand back').hidden, false)
  assert.equal(byText('\u00D7').hidden, false)

  byText('\u00D7').dispatch('click', { isTrusted: true })
  assert.deepEqual(controls, [{ action: 'takeover' }, { action: 'resume' }, { action: 'stop' }, { action: 'dismiss' }])
  assert.equal(window.__canopyCursor.pill.style.opacity, '0')
  assert.equal(window.__canopyCursor.pill.style.pointerEvents, 'none')
})
