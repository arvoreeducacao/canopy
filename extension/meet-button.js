(() => {
  const pathPattern = /^\/([a-z]{3}-[a-z]{4}-[a-z]{3})(?:\/|$)/
  const BUTTON_HEIGHT = 40
  const EDGE = 16
  const GAP = 12
  const ABOVE_BAR = 20
  const WIDEST_LABEL = 216
  const NARROW = 360
  const JOINING_POLL_MS = 3000
  const RETRY_SPOT_MS = 3000
  const INSIDE_POLL_MS = 15000
  const svgNamespace = 'http://www.w3.org/2000/svg'
  const text = (key, ...values) => chrome.i18n.getMessage(key, values)

  const css = `
    :host{all:initial;position:fixed;z-index:10;color-scheme:light;
      --surface:#FEFEFC;--hover:#F4F4F2;--line:#D9D7D0;--ink:#1F1D18;--ink-2:#66635B;--focus:#805800;--ring:none;
      font-family:Figtree,"Google Sans Text","Google Sans",Roboto,system-ui,sans-serif}
    :host([data-theme="dark"]){color-scheme:dark;--surface:#2A2823;--hover:#3A3832;--line:rgb(255 255 255/.16);--ink:#F2F0E9;--ink-2:#A8A49A;--focus:#FFD15C;--ring:inset 0 0 0 1px rgb(255 255 255/.16)}
    :host([hidden]){display:none}
    *{box-sizing:border-box}
    [hidden]{display:none!important}
    .call{height:${BUTTON_HEIGHT}px;display:inline-flex;align-items:center;gap:8px;padding:0 16px 0 8px;margin:0;border:1px solid var(--line);border-radius:999px;background:var(--surface);color:var(--ink);font:600 14px/1 inherit;font-family:inherit;white-space:nowrap;cursor:pointer;transition:background-color 120ms cubic-bezier(.16,1,.3,1),transform 120ms cubic-bezier(.16,1,.3,1)}
    .call:hover{background:var(--hover)}
    .call:active{transform:scale(.98)}
    .call[aria-disabled="true"]{cursor:default;background:var(--surface);transform:none}
    .call:focus-visible,.close:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
    .seal{width:24px;height:24px;flex:none;border-radius:7px;box-shadow:var(--ring)}
    .hint{font-weight:400;font-size:13px;color:var(--ink-2)}
    .dot{width:8px;height:8px;border-radius:50%;flex:none}
    .dot.ok{background:#0E9384}.dot.warning{background:#C7861C}.dot.error{background:#C2372B}
    .icon{width:16px;height:16px;flex:none;fill:currentColor}
    .busy .grain{animation:grain 1.2s cubic-bezier(.65,0,.35,1) infinite;transform-origin:70.5px 30.2px}
    @keyframes grain{50%{transform:scale(1.5)}}
    .note{position:absolute;left:0;bottom:calc(100% + 8px);width:max-content;max-width:min(320px,calc(100vw - 32px));display:flex;align-items:flex-start;gap:8px;padding:12px 8px 12px 12px;border:1px solid var(--line);border-radius:12px;background:var(--surface);color:var(--ink);box-shadow:0 2px 6px rgb(0 0 0/.06),0 8px 20px rgb(0 0 0/.12);font-size:14px;line-height:1.4}
    .note p{margin:0;padding-top:2px}
    .note .dot{margin-top:8px}
    .close{width:24px;height:24px;flex:none;display:grid;place-items:center;border:0;border-radius:999px;padding:0;background:none;color:var(--ink-2);cursor:pointer}
    .close:hover{background:var(--hover);color:var(--ink)}
    .said{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
    .compact .hint,.short .label,.short .hint{display:none}
    .short .call{padding:0 7px}
    @media (prefers-reduced-motion:reduce){.busy .grain{animation:none}.call{transition:none}.call:active{transform:none}}
    @media (forced-colors:active){.dot{forced-color-adjust:none}}`

  const views = {
    idle: { label: 'meet_call', action: 'call' },
    starting: { label: 'meet_starting', hint: 'meet_starting_hint', busy: true },
    waiting: { label: 'meet_waiting', dot: 'warning' },
    inside: { label: 'meet_inside', dot: 'ok' },
    signed_out: { label: 'meet_sign_in', action: 'signIn', icon: 'M228,104a12,12,0,0,1-24,0V69l-59.51,59.51a12,12,0,0,1-17-17L187,52H152a12,12,0,0,1,0-24h64a12,12,0,0,1,12,12Zm-44,24a12,12,0,0,0-12,12v64H52V84h64a12,12,0,0,0,0-24H48A20,20,0,0,0,28,80V208a20,20,0,0,0,20,20H176a20,20,0,0,0,20-20V140A12,12,0,0,0,184,128Z' },
    failed: { label: 'meet_retry', action: 'call' },
    refused: { label: 'meet_call', action: 'call' },
    no_permission: { label: 'meet_open_options', action: 'options' }
  }

  let ui = null
  let code = null
  let view = { state: 'idle' }
  let opened = false
  let pollTimer = null
  let sequence = 0
  let placedFor = null
  let placedAt = 0
  let settled = false

  const refusals = { no_permission: 'no_permission', not_allowed: 'refused', limit: 'refused' }
  const viewKey = () => (view.state === 'failed' && refusals[view.reason]) || view.state

  const alive = () => Boolean(chrome.runtime?.id)
  const ask = message => chrome.runtime.sendMessage(message).catch(() => null)

  function element(name, attributes = {}, ...children) {
    const made = document.createElement(name)
    for (const [key, value] of Object.entries(attributes)) made.setAttribute(key, value)
    made.append(...children)
    return made
  }

  function drawing(attributes, ...shapes) {
    const svg = document.createElementNS(svgNamespace, 'svg')
    for (const [key, value] of Object.entries({ 'aria-hidden': 'true', ...attributes })) svg.setAttribute(key, value)
    for (const [name, shape] of shapes) {
      const made = document.createElementNS(svgNamespace, name)
      for (const [key, value] of Object.entries(shape)) made.setAttribute(key, value)
      svg.append(made)
    }
    return svg
  }

  const seal = () => drawing({ class: 'seal', viewBox: '0 0 100 100' },
    ['rect', { width: 100, height: 100, rx: 30, fill: '#1F1D18' }],
    ['path', { transform: 'translate(13.35 13.35) scale(.733)', d: 'M18 80C30 72 50 68 58 54C66 40 56 26 45 32C34 38 40 58 56 58C68 58 72 42 74 36', fill: 'none', stroke: '#FEFEFC', 'stroke-width': 9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }],
    ['circle', { class: 'grain', cx: 70.5, cy: 30.2, r: 6.6, fill: '#F2B533' }])

  const closeIcon = 'M208.49,191.51a12,12,0,0,1-17,17L128,145,64.49,208.49a12,12,0,0,1-17-17L111,128,47.51,64.49a12,12,0,0,1,17-17L128,111l63.51-63.52a12,12,0,0,1,17,17L145,128Z'

  function build() {
    const host = element('polen-meet-button')
    const root = host.attachShadow({ mode: 'closed' })
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(css)
    root.adoptedStyleSheets = [sheet]
    const button = element('button', { type: 'button', class: 'call' })
    const note = element('div', { class: 'note', role: 'alert' })
    const said = element('span', { class: 'said', role: 'status' })
    const frame = element('div', {}, note, button, said)
    note.hidden = true
    root.append(frame)
    button.addEventListener('click', event => { if (event.isTrusted) press() })
    for (const name of ['keydown', 'keyup', 'keypress', 'click', 'pointerdown']) host.addEventListener(name, event => event.stopPropagation())
    ui = { host, frame, button, note, said, drawn: '' }
    document.documentElement.append(host)
  }

  function reasonText() {
    return text(`meet_reason_${view.reason}`, view.host || '') || text('meet_reason_unavailable')
  }

  function draw() {
    const key = viewKey()
    const shown = views[key] || views.idle
    const drawn = JSON.stringify([key, view.reason, view.host])
    if (ui.drawn === drawn) return
    const announce = ui.drawn !== ''
    ui.drawn = drawn
    const label = text(shown.label)
    const spoken = shown.hint ? `${label}, ${text(shown.hint)}` : label
    const parts = [seal(), element('span', { class: 'label' }, label)]
    if (shown.hint) parts.push(element('span', { class: 'hint' }, text(shown.hint)))
    if (shown.icon) parts.push(drawing({ class: 'icon', viewBox: '0 0 256 256' }, ['path', { d: shown.icon }]))
    if (shown.dot) parts.splice(1, 0, element('span', { class: `dot ${shown.dot}` }))
    ui.button.replaceChildren(...parts)
    ui.button.setAttribute('aria-label', spoken)
    ui.button.setAttribute('aria-disabled', String(!shown.action))
    ui.button.setAttribute('aria-busy', String(Boolean(shown.busy)))
    ui.frame.classList.toggle('busy', Boolean(shown.busy))
    if (announce && view.state !== 'failed') ui.said.textContent = spoken
    ui.note.hidden = view.state !== 'failed'
    if (view.state !== 'failed') return
    const close = element('button', { type: 'button', class: 'close', 'aria-label': text('meet_close') },
      drawing({ class: 'icon', viewBox: '0 0 256 256' }, ['path', { d: closeIcon }]))
    close.addEventListener('click', () => {
      ui.note.hidden = true
      ui.button.focus()
    })
    ui.note.replaceChildren(element('span', { class: 'dot error' }), element('p', {}, reasonText()), close)
  }

  function leaveButton() {
    for (const icon of document.querySelectorAll('button i, [role="button"] i')) {
      if (icon.textContent === 'call_end') return icon.closest('button, [role="button"]')
    }
    return null
  }

  function isPageBackground(node) {
    if (node.matches('button, a, input, select, textarea, i, img, svg, video, canvas, [role="button"], [role="link"]') || node.closest('button, a, [role="button"]')) return false
    const range = document.createRange()
    for (const child of node.childNodes) {
      if (child.nodeType !== Node.TEXT_NODE) continue
      range.selectNodeContents(child)
      if (range.getBoundingClientRect().width > 0) return false
    }
    return true
  }

  function freeSpot(leave, width) {
    const rect = leave.getBoundingClientRect()
    const middle = rect.top + rect.height / 2
    let start = null
    for (let x = EDGE; x < rect.left; x += 8) {
      const taken = [middle - 12, middle, middle + 12].some(y => {
        const node = document.elementsFromPoint(x, y).find(found => found !== ui.host)
        return node && !isPageBackground(node)
      })
      if (taken) {
        start = null
        continue
      }
      start ??= x
      if (x - start >= width + GAP * 2) return { left: start + (start === EDGE ? 0 : GAP), top: middle - BUTTON_HEIGHT / 2 }
    }
    return null
  }

  function spotAboveBar(leave, width, climbs = 1) {
    const controls = leave.getBoundingClientRect()
    let top = controls.top - ABOVE_BAR - BUTTON_HEIGHT
    for (let tries = 0; tries < climbs; tries += 1, top -= BUTTON_HEIGHT + GAP) {
      const covers = [EDGE + 4, EDGE + width / 2, EDGE + width - 4].some(x => [top + 4, top + BUTTON_HEIGHT - 4].some(y => {
        const node = document.elementsFromPoint(x, y).find(found => found !== ui.host)
        return node?.closest('button, a, input, textarea, [role="button"], [role="dialog"]')
      }))
      if (!covers) return { left: EDGE, top }
    }
    return null
  }

  function findSpot(leave) {
    const fits = [
      ['', () => freeSpot(leave, Math.max(ui.button.offsetWidth, WIDEST_LABEL))],
      ['compact', () => freeSpot(leave, WIDEST_LABEL)],
      ['compact', () => innerWidth >= NARROW && spotAboveBar(leave, ui.button.offsetWidth)],
      ['short', () => freeSpot(leave, BUTTON_HEIGHT)],
      ['short', () => spotAboveBar(leave, BUTTON_HEIGHT, 8)]
    ]
    for (const [index, [size, look]] of fits.entries()) {
      ui.frame.classList.remove('compact', 'short')
      if (size) ui.frame.classList.add(size)
      const spot = look()
      if (spot) return { ...spot, best: index === 0 }
    }
    return null
  }

  function isDark(x, y) {
    const channels = document.createElement('canvas').getContext('2d')
    let node = document.elementsFromPoint(x, y).find(found => found !== ui.host)
    for (; node; node = node.parentElement) {
      const color = getComputedStyle(node).backgroundColor
      channels.clearRect(0, 0, 1, 1)
      channels.fillStyle = color
      channels.fillRect(0, 0, 1, 1)
      const [red, green, blue, alpha] = channels.getImageData(0, 0, 1, 1).data
      if (alpha > 200) return 0.2126 * red + 0.7152 * green + 0.0722 * blue < 128
    }
    return matchMedia('(prefers-color-scheme: dark)').matches
  }

  function placement(leave) {
    const rect = leave.getBoundingClientRect()
    return [rect.left, rect.top, rect.width, innerWidth, innerHeight, viewKey(), ui.button.offsetWidth].map(value => (typeof value === 'number' ? Math.round(value) : value)).join()
  }

  function spotStillFree() {
    const rect = ui.host.getBoundingClientRect()
    return [rect.left + 4, rect.left + rect.width / 2, rect.right - 4].every(x => [rect.top + 4, rect.bottom - 4].every(y => {
      const node = document.elementsFromPoint(x, y).find(found => found !== ui.host)
      return !node?.closest('button, a, input, textarea, [role="button"], [role="dialog"]')
    }))
  }

  function place(leave, force = false) {
    const rect = leave.getBoundingClientRect()
    if (!rect.width || rect.top >= innerHeight || rect.bottom <= 0 || !leave.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
      ui.host.hidden = true
      placedFor = null
      return
    }
    const wanted = placement(leave)
    if (!force && placedFor === wanted && !ui.host.hidden && (settled || Date.now() - placedAt < RETRY_SPOT_MS) && spotStillFree()) return
    ui.host.hidden = false
    const spot = findSpot(leave)
    if (!spot) {
      ui.host.hidden = true
      placedFor = null
      return
    }
    ui.button.title = ui.frame.matches('.compact, .short') ? ui.button.getAttribute('aria-label') : ''
    ui.host.style.left = `${Math.round(spot.left)}px`
    ui.host.style.top = `${Math.round(spot.top)}px`
    ui.host.dataset.theme = isDark(spot.left + 4, rect.top + rect.height / 2) ? 'dark' : 'light'
    placedFor = placement(leave)
    placedAt = Date.now()
    settled = spot.best
  }

  function remove() {
    clearTimeout(pollTimer)
    ui?.host.remove()
    ui = null
    placedFor = null
  }

  function schedule() {
    clearTimeout(pollTimer)
    const wait = view.state === 'starting' || view.state === 'waiting' ? JOINING_POLL_MS : view.state === 'inside' ? INSIDE_POLL_MS : 0
    if (wait) pollTimer = setTimeout(() => refresh('meet.state'), wait)
  }

  function show(answer) {
    view = answer
    if (!ui) build()
    draw()
    const leave = leaveButton()
    if (leave) place(leave, true)
    schedule()
  }

  async function refresh(t) {
    const turn = ++sequence
    const asked = code
    const answer = await ask({ t, code: asked })
    if (turn !== sequence || asked !== code) return
    if (!answer) {
      if (view.state === 'starting' && t === 'meet.call') show({ ...view, state: 'failed', reason: 'unavailable' })
      else schedule()
      return
    }
    if (!answer.show) return remove()
    if (t === 'meet.state' && answer.reason === 'unreachable') return schedule()
    show(answer)
  }

  function press() {
    const key = viewKey()
    const action = views[key]?.action
    if (action === 'signIn') return ask({ t: 'meet.signIn' })
    if (action === 'options') return ask({ t: 'meet.options' })
    if (action !== 'call') return
    show({ state: 'starting', host: view.host })
    refresh('meet.call')
  }

  function tick() {
    if (!alive()) {
      clearInterval(timer)
      return remove()
    }
    const current = pathPattern.exec(location.pathname)?.[1] || null
    const leave = current && leaveButton()
    if (current !== code || !leave) {
      if (opened) {
        sequence += 1
        remove()
      }
      opened = false
      code = current
      view = { state: 'idle' }
      if (!leave) return
    }
    if (!opened) {
      opened = true
      refresh('meet.open')
      return
    }
    if (ui) place(leave)
  }

  addEventListener('resize', () => { if (ui) tick() })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && opened && (!ui || view.state === 'signed_out')) refresh('meet.open')
  })
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !(changes.meetButton || changes.server)) return
    sequence += 1
    remove()
    opened = false
  })
  const timer = setInterval(tick, 1000)
})()
