import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaultServer, fakeChrome, loadBackground, say } from './fake-chrome.mjs'

const CODE = 'abc-defg-hij'
const meet = { origin: 'https://meet.google.com', frameId: 0, tab: { id: 7 } }

function setup(answers) {
  const chrome = fakeChrome()
  const requests = []
  const queue = Array.isArray(answers) ? [...answers] : null
  const fetch = async (url, options) => {
    requests.push({ path: url.replace(defaultServer, ''), method: options.method, body: options.body, headers: { ...options.headers }, credentials: options.credentials, redirect: options.redirect })
    const next = queue ? queue.shift() : answers
    if (!next) throw new TypeError('Failed to fetch')
    const { status = 200, body = {}, type = 'application/json' } = next
    return { status, headers: new Headers({ 'content-type': type }), json: async () => body }
  }
  loadBackground(chrome, { fetch })
  return { chrome, requests, ask: (t, code = CODE, sender = meet) => say(chrome, { t, code }, sender) }
}

const allowed = { body: { allowed: true } }

test('opening a call asks whether this person can call, without telling which call', async () => {
  const { ask, requests } = setup(allowed)
  assert.deepEqual(await ask('meet.open'), { host: new URL(defaultServer).host, show: true, state: 'idle' })
  assert.equal(requests.length, 1)
  assert.equal(requests[0].path, '/gateway/meetings')
  assert.equal(requests[0].method, 'GET')
  assert.equal(requests[0].headers['x-moss'], '1')
  assert.equal(JSON.stringify(requests).includes(CODE), false)
})

test('one press sends only the call code', async () => {
  const { ask, requests } = setup([allowed, { status: 202, body: { state: 'starting' } }, { body: { state: 'inside' } }])
  await ask('meet.open')
  assert.equal((await ask('meet.call')).state, 'starting')
  assert.deepEqual([requests[1].method, requests[1].path, requests[1].body], ['POST', '/gateway/meetings', JSON.stringify({ code: CODE })])
  assert.equal((await ask('meet.open')).state, 'inside')
  assert.equal(requests[2].path, `/gateway/meetings/${CODE}`)
})

test('who cannot call does not see the button', async () => {
  for (const answer of [{ body: { allowed: false } }, { status: 403, body: { error: 'not_allowed' } }, { status: 404, body: {} }]) {
    assert.equal((await setup(answer).ask('meet.open')).show, false)
  }
})

test('who is signed out gets the way in', async () => {
  const { ask, chrome } = setup({ status: 401, body: { error: 'signed_out' } })
  assert.equal((await ask('meet.open')).state, 'signed_out')
  await ask('meet.signIn')
  assert.deepEqual(chrome.calls.tabs, [`${defaultServer}/`])
})

test('a server that does not answer hides the button, except for who could call before', async () => {
  const page = { type: 'text/html' }
  const { ask } = setup([page, allowed, page, page])
  assert.equal((await ask('meet.open')).show, false)
  assert.equal((await ask('meet.open')).show, true)
  assert.equal((await ask('meet.open')).show, true)
  const { state, reason } = await ask('meet.call')
  assert.deepEqual([state, reason], ['failed', 'unreachable'])
})

test('a call that does not work out says why, and one that ended goes back to the start', async () => {
  const cases = [
    [{ status: 409, body: { error: 'busy' } }, 'failed', 'busy'],
    [{ status: 403, body: { error: 'not_allowed' } }, 'failed', 'not_allowed'],
    [{ body: { state: 'failed', reason: 'denied' } }, 'failed', 'denied'],
    [{ body: { state: 'failed', reason: 'something new' } }, 'failed', 'unavailable'],
    [{ status: 500, body: {} }, 'failed', 'unavailable'],
    [{ body: { state: 'left', reason: 'ended' } }, 'idle', undefined],
    [{ body: { state: 'left', reason: 'removed' } }, 'idle', undefined],
    [{ status: 401, body: {} }, 'signed_out', undefined]
  ]
  for (const [answer, state, reason] of cases) {
    const shown = await setup(answer).ask('meet.call')
    assert.deepEqual([shown.state, shown.reason], [state, reason])
  }
})

test('turned off in the options, the button neither shows nor asks', async () => {
  const { ask, chrome, requests } = setup(allowed)
  chrome._localStore.meetButton = false
  for (const t of ['meet.open', 'meet.call', 'meet.state']) assert.equal((await ask(t)).show, false)
  assert.equal(requests.length, 0)
})

test('only the top frame of Google Meet can press the button, with a real call code', async () => {
  const { ask, requests } = setup(allowed)
  assert.equal(await ask('meet.call', CODE, { ...meet, origin: 'https://evil.example.com' }), undefined)
  assert.equal(await ask('meet.call', CODE, { ...meet, frameId: 2 }), undefined)
  assert.equal((await ask('meet.call', '../../account')).show, false)
  assert.equal(requests.length, 0)
})

test('without the permission for the server nothing is sent', async () => {
  const { ask, chrome, requests } = setup(allowed)
  chrome._granted.clear()
  const { state, reason } = await ask('meet.call')
  assert.deepEqual([state, reason], ['failed', 'no_permission'])
  assert.equal(requests.length, 0)
})
