const request = new URLSearchParams(location.search).get('request') || ''
const allow = document.getElementById('allow')
const deny = document.getElementById('deny')

const decide = async allowed => {
  allow.disabled = true
  deny.disabled = true
  await chrome.runtime.sendMessage({ t: 'link.decide', request, allow: allowed }).catch(() => {})
  window.close()
}

chrome.runtime.sendMessage({ t: 'link.request', request }).then(answer => {
  if (!answer || !answer.ok) return window.close()
  document.getElementById('origin').textContent = new URL(answer.origin).host
  setTimeout(() => { allow.disabled = false }, 800)
}, () => window.close())

allow.addEventListener('click', () => decide(true))
deny.addEventListener('click', () => decide(false))
