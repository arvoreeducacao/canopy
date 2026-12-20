const find = id => document.getElementById(id)
const tell = message => chrome.runtime.sendMessage(message).catch(() => null)

const serverInput = find('server')
const serverUse = find('server-use')
const serverSaid = find('server-said')
const serverState = find('server-state')
const meetButton = find('meet-button')
const meetState = find('meet-state')

const serverStates = {
  allowed: ['ok', 'options_connected'],
  not_allowed: ['ok', 'options_connected'],
  not_offered: ['ok', 'options_connected'],
  signed_out: ['warning', 'options_signed_out'],
  no_permission: ['error', 'options_no_permission'],
  unreachable: ['error', 'options_unreachable']
}
const meetNotes = { not_allowed: 'options_meet_not_allowed', not_offered: 'options_meet_not_offered' }
const refusals = { invalid_address: 'options_invalid', declined: 'options_declined' }

let server = null

function setState(node, tone, key) {
  node.dataset.tone = tone
  node.textContent = text(key)
}

const typedAddress = () => serverInput.value.trim()
const isCurrent = address => server && (address === server.origin || address === hostOf(server.origin))

function showServerActions() {
  serverUse.disabled = !typedAddress() || isCurrent(typedAddress())
}

async function showServer({ keepTyped = false } = {}) {
  if (!server) setState(serverState, '', 'options_checking')
  const status = await tell({ t: 'server.status' })
  if (!status?.origin) return
  server = status
  if (!keepTyped) serverInput.value = server.origin.startsWith('https://') ? hostOf(server.origin) : server.origin
  setState(serverState, ...(serverStates[server.access] || serverStates.unreachable))
  find('server-sign-in').hidden = server.access !== 'signed_out'
  find('server-allow').hidden = server.access !== 'no_permission'
  const reset = find('server-reset')
  reset.hidden = !server.standard || server.origin === server.standard
  if (server.standard) reset.textContent = text('options_reset', hostOf(server.standard))
  meetButton.checked = server.meetButton
  const note = meetNotes[server.access]
  meetState.hidden = !note
  meetState.textContent = note ? text(note) : ''
  showServerActions()
}

async function changeServer(message) {
  serverUse.disabled = true
  serverSaid.textContent = ''
  const answer = await tell(message)
  const changed = answer?.ok === true
  await showServer({ keepTyped: !changed })
  serverSaid.textContent = changed ? text('options_changed', hostOf(answer.origin)) : text(refusals[answer?.error] || 'options_failed')
}

serverInput.addEventListener('input', () => {
  serverSaid.textContent = ''
  showServerActions()
})
find('server-form').addEventListener('submit', event => {
  event.preventDefault()
  if (!serverUse.disabled) changeServer({ t: 'server.use', address: typedAddress() })
})
find('server-reset').addEventListener('click', () => changeServer({ t: 'server.reset' }))
find('server-sign-in').addEventListener('click', () => chrome.tabs.create({ url: `${server.origin}/` }))
find('server-allow').addEventListener('click', async () => {
  await chrome.permissions.request({ origins: [`${server.origin}/*`] }).catch(() => false)
  showServer({ keepTyped: true })
})
meetButton.addEventListener('change', () => chrome.storage.local.set({ meetButton: meetButton.checked }))

const links = find('links')

function showLinks(origins) {
  find('links-empty').hidden = origins.length > 0
  links.replaceChildren(...origins.map(origin => {
    const item = document.createElement('li')
    item.className = 'row'
    const name = document.createElement('span')
    name.className = 'name'
    name.textContent = hostOf(origin)
    const unlink = document.createElement('button')
    unlink.className = 'button quiet'
    unlink.textContent = text('options_unlink')
    unlink.setAttribute('aria-label', text('options_unlink_name', hostOf(origin)))
    unlink.addEventListener('click', () => {
      unlink.disabled = true
      tell({ t: 'link.forget', origin })
    })
    item.append(name, unlink)
    return item
  }))
}

const canopyStates = { on: ['ok', 'options_canopy_on'], '!': ['error', 'options_canopy_refused'], '': ['', 'options_canopy_off'] }

async function showCanopy() {
  setState(find('canopy-state'), ...(canopyStates[await chrome.action.getBadgeText({})] || canopyStates['']))
}

const secret = find('secret')
find('ext-id').textContent = chrome.runtime.id
find('code-form').addEventListener('submit', async event => {
  event.preventDefault()
  const canopySecret = secret.value.trim()
  await chrome.storage.local.set({ canopySecret })
  find('code-said').textContent = text(canopySecret ? 'options_saved' : 'options_cleared')
})

chrome.storage.local.get(['canopySecret', 'remoteOrigins']).then(({ canopySecret = '', remoteOrigins = [] }) => {
  secret.value = canopySecret
  showLinks(remoteOrigins)
})
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.remoteOrigins) showLinks(changes.remoteOrigins.newValue || [])
})
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') showServer({ keepTyped: true })
})
showServer()
showCanopy()
setInterval(showCanopy, 2000)
