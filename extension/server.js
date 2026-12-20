const SERVER_BRIDGE_ID = 'server-page-bridge'
const SERVER_TIMEOUT_MS = 10000
const plainHost = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/
const loopbackOrigin = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/

function defaultServer() {
  const { externally_connectable: connectable } = chrome.runtime.getManifest()
  const match = (connectable?.matches || []).find(pattern => pattern.startsWith('https://'))
  return match ? match.replace(/\/\*$/, '') : null
}

function serverOrigin(value) {
  if (typeof value !== 'string') return null
  const typed = value.trim()
  if (!typed) return null
  let url
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`)
  } catch {
    return null
  }
  if (url.username || url.password) return null
  if (url.protocol === 'https:') return plainHost.test(url.hostname) ? url.origin : null
  return loopbackOrigin.test(url.origin) ? url.origin : null
}

async function currentServer() {
  const { server } = await chrome.storage.local.get('server')
  return serverOrigin(server) || defaultServer()
}

const serverAccess = origin => ({ origins: [`${origin}/*`] })

async function canReachServer(origin) {
  return chrome.permissions.contains(serverAccess(origin)).catch(() => false)
}

async function registerServerBridge(origin) {
  await chrome.scripting.unregisterContentScripts({ ids: [SERVER_BRIDGE_ID] }).catch(() => {})
  if (origin === defaultServer()) return
  await chrome.scripting.registerContentScripts([{
    id: SERVER_BRIDGE_ID,
    matches: [`${origin}/*`],
    js: ['page-bridge.js'],
    runAt: 'document_start',
    allFrames: false,
    persistAcrossSessions: true
  }])
}

async function useServer(origin) {
  const previous = await currentServer()
  if (origin === previous) return { ok: true, origin }
  if (!(await canReachServer(origin))) return { ok: false, error: 'no_permission' }
  await registerServerBridge(origin)
  await chrome.storage.local.set({ server: origin === defaultServer() ? null : origin, meetingAccess: null })
  await chrome.storage.session.set({ calledMeetings: {} })
  if (!previous) return { ok: true, origin }
  if ((await remoteOrigins()).includes(previous)) await askRemote({ t: 'link.forget', origin: previous })
  if (previous !== defaultServer()) await chrome.permissions.remove(serverAccess(previous)).catch(() => {})
  return { ok: true, origin }
}

async function proposeServer(value) {
  const origin = serverOrigin(value)
  if (!origin) return { ok: false, error: 'invalid_address' }
  if (origin === await currentServer()) return { ok: true, origin }
  if (origin !== defaultServer()) {
    const previous = await currentServer()
    const unlinks = (await remoteOrigins()).includes(previous) ? previous : null
    if (!(await confirmInWindow({ kind: 'server', origin, unlinks }))) return { ok: false, error: 'declined' }
  }
  return useServer(origin)
}

async function askServer(path, { method = 'GET', body } = {}) {
  const origin = await currentServer()
  if (!origin) return { status: 0, body: null }
  if (!(await canReachServer(origin))) return { status: 0, body: { error: 'no_permission' } }
  try {
    const response = await fetch(origin + path, {
      method,
      credentials: 'include',
      redirect: 'manual',
      cache: 'no-store',
      headers: { 'x-moss': '1', ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(SERVER_TIMEOUT_MS)
    })
    if (response.status === 404) return { status: 404, body: null }
    if (!/^application\/json/i.test(response.headers.get('content-type') || '')) return { status: 0, body: null }
    const answer = await response.json()
    return { status: response.status, body: answer && typeof answer === 'object' ? answer : null }
  } catch {
    return { status: 0, body: null }
  }
}
