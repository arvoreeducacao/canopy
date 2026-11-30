const input = document.getElementById('secret')
const msg = document.getElementById('msg')
document.getElementById('ext-id').textContent = chrome.runtime.id

chrome.storage.local.get('canopySecret').then(({ canopySecret = '' }) => {
  input.value = canopySecret
})

document.getElementById('save').addEventListener('click', async () => {
  const canopySecret = input.value.trim()
  await chrome.storage.local.set({ canopySecret })
  // The service worker watches storage and reconnects on its own.
  msg.textContent = canopySecret ? 'saved — reconnecting' : 'cleared'
  setTimeout(() => { msg.textContent = '' }, 2500)
})

const list = document.getElementById('links')
const empty = document.getElementById('links-empty')

function showLinks(origins) {
  list.replaceChildren()
  empty.hidden = origins.length > 0
  for (const origin of origins) {
    const item = document.createElement('li')
    const name = document.createElement('span')
    name.textContent = new URL(origin).host
    const unlink = document.createElement('button')
    unlink.textContent = 'Unlink'
    unlink.addEventListener('click', async () => {
      unlink.disabled = true
      await chrome.runtime.sendMessage({ t: 'link.forget', origin }).catch(() => {})
    })
    item.append(name, unlink)
    list.append(item)
  }
}

chrome.storage.local.get('remoteOrigins').then(({ remoteOrigins = [] }) => showLinks(remoteOrigins))
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.remoteOrigins) showLinks(changes.remoteOrigins.newValue || [])
})
