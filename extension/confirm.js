const request = new URLSearchParams(location.search).get('request') || ''
const allow = document.getElementById('allow')
const deny = document.getElementById('deny')
const refused = document.getElementById('refused')
let asked = null

const questions = {
  link: ({ origin }) => ({
    title: text('confirm_link_title', hostOf(origin)),
    points: [text('confirm_link_tabs'), text('confirm_link_yours'), text('confirm_link_undo')],
    allow: text('confirm_allow')
  }),
  server: ({ origin, unlinks }) => ({
    title: text('confirm_server_title', hostOf(origin)),
    points: [text('confirm_server_meeting'), text('confirm_server_browser'), ...(unlinks ? [text('confirm_server_previous', hostOf(unlinks))] : [])],
    allow: text('confirm_use')
  })
}

async function decide(allowed) {
  allow.disabled = true
  deny.disabled = true
  await chrome.runtime.sendMessage({ t: 'link.decide', request, allow: allowed }).catch(() => {})
  window.close()
}

async function fitWindow() {
  await document.fonts.ready
  const { id } = await chrome.windows.getCurrent()
  chrome.windows.update(id, { height: outerHeight - innerHeight + document.body.offsetHeight }).catch(() => {})
}

function item(point) {
  const made = document.createElement('li')
  made.textContent = point
  return made
}

chrome.runtime.sendMessage({ t: 'link.request', request }).then(answer => {
  if (!answer?.ok || !questions[answer.kind]) return window.close()
  asked = answer
  const question = questions[answer.kind](answer)
  document.getElementById('title').textContent = question.title
  document.getElementById('points').replaceChildren(...question.points.map(item))
  allow.textContent = question.allow
  document.getElementById('title').focus()
  fitWindow()
  setTimeout(() => { allow.disabled = false }, 800)
}, () => window.close())

allow.addEventListener('click', async () => {
  if (asked.kind === 'server') {
    const granted = await chrome.permissions.request({ origins: [`${asked.origin}/*`] }).catch(() => false)
    if (!granted) {
      refused.textContent = text('confirm_refused')
      refused.hidden = false
      fitWindow()
      return
    }
  }
  decide(true)
})
deny.addEventListener('click', () => decide(false))
