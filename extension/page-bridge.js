(() => {
  const asks = new Set(['link.status', 'link.begin', 'link.finish', 'link.forget'])
  document.documentElement.setAttribute('data-polen-extension', '')
  addEventListener('message', async event => {
    if (event.source !== window || event.origin !== location.origin) return
    const { polenExtension, id, message } = event.data || {}
    if (polenExtension !== 'ask' || typeof id !== 'string' || !message || !asks.has(message.t)) return
    const { t, device, url } = message
    const answer = await chrome.runtime.sendMessage({ t: 'page.ask', message: { t, device, url } }).catch(() => null)
    postMessage({ polenExtension: 'answer', id, answer: answer ?? null }, location.origin)
  })
})()
