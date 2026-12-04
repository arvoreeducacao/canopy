export const OVERLAY_WORLD = '__canopy'

export const OVERLAY_SETUP = `(() => {
  if (window.__canopyCursor && window.__canopyCursor.el && window.__canopyCursor.el.isConnected) return
  delete window.__canopyCursor
  for (const id of ['__canopy_veil', '__canopy_glow', '__canopy_cursor', '__canopy_pill', '__canopy_keys']) {
    const stale = document.getElementById(id)
    if (stale) stale.remove()
  }
  const cursor = document.createElement('div')
  cursor.id = '__canopy_cursor'
  cursor.style.cssText = 'position:fixed;z-index:2147483647;width:26px;height:32px;pointer-events:none;left:50%;top:40%;transition:left 0.55s cubic-bezier(0.22,0.68,0.26,1),top 0.55s cubic-bezier(0.22,0.68,0.26,1),opacity 0.35s;opacity:0'
  const halo = document.createElement('div')
  halo.style.cssText = 'position:absolute;left:-14px;top:-12px;width:44px;height:44px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,0.5),rgba(255,207,107,0.18) 55%,transparent 72%);filter:blur(9px);animation:__canopy_halo 3.4s ease-in-out infinite'
  const arrow = document.createElement('div')
  arrow.style.cssText = 'position:absolute;left:0;top:0;width:26px;height:32px;filter:drop-shadow(0 2px 5px rgba(0,0,0,0.35))'
  const svgNs = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(svgNs, 'svg')
  svg.setAttribute('viewBox', '0 0 19 24')
  svg.setAttribute('width', '26')
  svg.setAttribute('height', '32')
  const arrowPath = document.createElementNS(svgNs, 'path')
  arrowPath.setAttribute('d', 'M1 1v17.5l4.6-4.2 3 7.2 3.4-1.4-3-7.1h6.5z')
  arrowPath.setAttribute('fill', '#FFFFFF')
  arrowPath.setAttribute('stroke', '#1B1B22')
  arrowPath.setAttribute('stroke-width', '1.4')
  arrowPath.setAttribute('stroke-linejoin', 'round')
  svg.appendChild(arrowPath)
  arrow.appendChild(svg)
  cursor.appendChild(halo)
  cursor.appendChild(arrow)
  const veil = document.createElement('div')
  veil.id = '__canopy_veil'
  veil.style.cssText = 'position:fixed;inset:0;z-index:2147483645;pointer-events:none;opacity:0;transition:opacity 0.6s;overflow:hidden;' +
    'background:radial-gradient(115% 115% at 50% 45%,rgba(250,248,255,0.05) 55%,rgba(250,248,255,0.10) 100%)'
  const lattice = document.createElement('div')
  lattice.style.cssText = 'position:absolute;inset:-56px;animation:__canopy_drift 80s linear infinite;' +
    'background-image:radial-gradient(rgba(255,255,255,0.13) 1px,transparent 1.4px),radial-gradient(rgba(60,50,90,0.10) 1px,transparent 1.4px);' +
    'background-size:28px 28px,28px 28px;background-position:0 0,14px 14px'
  veil.appendChild(lattice)
  const glow = document.createElement('div')
  glow.id = '__canopy_glow'
  glow.style.cssText = 'position:fixed;inset:0;z-index:2147483646;pointer-events:none;opacity:0;transition:opacity 0.8s;overflow:hidden;padding:13px;' +
    'mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);' +
    '-webkit-mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0)'
  const swirl = document.createElement('div')
  swirl.style.cssText = 'position:absolute;left:50%;top:50%;width:230vmax;height:230vmax;margin:-115vmax 0 0 -115vmax;border-radius:50%;filter:blur(28px);' +
    'background:conic-gradient(from 0deg,rgba(255,196,84,0.5),rgba(255,236,190,0.22) 14%,transparent 32%,rgba(122,228,172,0.34) 46%,rgba(210,240,255,0.16) 58%,transparent 70%,rgba(255,196,84,0.42) 84%,rgba(255,196,84,0.5));' +
    'animation:__canopy_swirl 16s linear infinite,__canopy_breathe 5.2s ease-in-out infinite'
  glow.appendChild(swirl)
  const KEYFRAMES = '@keyframes __canopy_swirl{to{transform:rotate(360deg)}}' +
    '@keyframes __canopy_breathe{0%,100%{opacity:0.6}50%{opacity:1}}' +
    '@keyframes __canopy_halo{0%,100%{transform:scale(1);opacity:0.6}50%{transform:scale(1.18);opacity:0.9}}' +
    '@keyframes __canopy_drift{to{transform:translate(28px,28px)}}' +
    '@keyframes __canopy_keypop{0%{transform:translateY(8px) scale(.9);opacity:0}12%{transform:translateY(0) scale(1);opacity:1}82%{opacity:1}100%{opacity:0}}' +
    '@keyframes __canopy_pillpulse{0%,100%{transform:translateX(-50%) translateY(0) scale(1)}50%{transform:translateX(-50%) translateY(0) scale(1.05)}}'
  const PILL_CSS = '*{box-sizing:border-box}' +
    '@keyframes __canopy_spin{to{transform:rotate(360deg)}}' +
    '.bar{display:flex;align-items:center;gap:12px;padding:10px 12px 10px 16px;border-radius:15px;border:1px solid rgba(255,255,255,0.16);background:rgba(22,20,32,0.96);box-shadow:0 12px 40px rgba(0,0,0,0.45);font-family:-apple-system,BlinkMacSystemFont,system-ui,sans-serif;user-select:none;transition:border-color 0.25s}' +
    '.bar[data-mode="takeover"]{border-color:rgba(255,178,36,0.4)}' +
    '.bar[data-mode="stop"]{border-color:rgba(248,113,113,0.4)}' +
    '.spin{width:14px;height:14px;flex:none;border-radius:50%;border:2px solid rgba(255,255,255,0.85);border-top-color:transparent;animation:__canopy_spin 0.9s linear infinite}' +
    '.dot{width:10px;height:10px;flex:none;border-radius:50%;display:none}' +
    '.bar[data-mode="takeover"] .spin,.bar[data-mode="stop"] .spin{display:none}' +
    '.bar[data-mode="takeover"] .dot{display:block;background:#FFB224;box-shadow:0 0 10px rgba(255,178,36,0.55)}' +
    '.bar[data-mode="stop"] .dot{display:block;background:#F87171;box-shadow:0 0 10px rgba(248,113,113,0.45)}' +
    '.text{min-width:0}' +
    '.label{font-size:13px;font-weight:600;line-height:1.3;color:rgba(250,248,255,0.95);max-width:260px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.sub{font-size:11px;line-height:1.3;color:rgba(250,248,255,0.62);white-space:nowrap}' +
    '.actions{display:flex;align-items:center;gap:8px;flex:none}' +
    '.btn{border:none;border-radius:9px;padding:7px 12px;font-size:12px;font-weight:600;line-height:1.2;font-family:inherit;white-space:nowrap;cursor:pointer;background:rgba(255,255,255,0.12);color:rgba(250,248,255,0.95);transition:background 0.15s}' +
    '.btn:hover{background:rgba(255,255,255,0.2)}' +
    '.btn:focus-visible{outline:2px solid #FFB224;outline-offset:2px}' +
    '.btn-stop{color:#F87171}' +
    '.btn-resume{background:#FFB224;color:#14100A}' +
    '.btn-resume:hover{background:#FFCF6B}' +
    '.btn-dismiss{padding:7px 10px;color:rgba(250,248,255,0.72)}'
  const attachCss = (target, css) => {
    try {
      const sheet = new CSSStyleSheet()
      sheet.replaceSync(css)
      target.adoptedStyleSheets = [...target.adoptedStyleSheets, sheet]
      return null
    } catch {
      const el = document.createElement('style')
      el.textContent = css
      return el
    }
  }
  const styleEl = attachCss(document, KEYFRAMES)
  const pill = document.createElement('div')
  pill.id = '__canopy_pill'
  pill.style.cssText = 'position:fixed;z-index:2147483647;left:50%;bottom:26px;transform:translateX(-50%) translateY(8px);opacity:0;pointer-events:none;transition:opacity 0.4s,transform 0.4s'
  const pillRoot = pill.attachShadow ? pill.attachShadow({ mode: 'closed' }) : pill
  const pillStyleEl = attachCss(pillRoot, PILL_CSS)
  if (pillStyleEl) pillRoot.appendChild(pillStyleEl)
  const bar = document.createElement('div')
  bar.className = 'bar'
  bar.setAttribute('data-mode', 'agent')
  const spinner = document.createElement('div')
  spinner.className = 'spin'
  const dot = document.createElement('div')
  dot.className = 'dot'
  const textWrap = document.createElement('div')
  textWrap.className = 'text'
  const labelEl = document.createElement('div')
  labelEl.className = 'label'
  labelEl.textContent = 'Agent'
  const subEl = document.createElement('div')
  subEl.className = 'sub'
  subEl.textContent = 'Agent in control'
  textWrap.appendChild(labelEl)
  textWrap.appendChild(subEl)
  const actions = document.createElement('div')
  actions.className = 'actions'
  const notify = action => {
    try { window.__canopyControl && window.__canopyControl(JSON.stringify({ action })) } catch {}
  }
  const makeBtn = (label, cls, action, attrs) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = cls
    b.textContent = label
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v)
    }
    b.addEventListener('click', e => {
      if (!e || !e.isTrusted) return
      e.stopPropagation()
      notify(action)
      if (action === 'takeover') window.__canopyCursor.paused(labelEl.textContent, 'takeover')
      else if (action === 'stop') window.__canopyCursor.paused(labelEl.textContent, 'stop')
      else if (action === 'dismiss') window.__canopyCursor.hide()
    })
    return b
  }
  const takeoverBtn = makeBtn('Take over', 'btn', 'takeover')
  const resumeBtn = makeBtn('Hand back', 'btn btn-resume', 'resume')
  const stopBtn = makeBtn('Stop', 'btn btn-stop', 'stop')
  const dismissBtn = makeBtn('\\u00D7', 'btn btn-dismiss', 'dismiss', { 'aria-label': 'Dismiss', title: 'Dismiss' })
  actions.appendChild(takeoverBtn)
  actions.appendChild(resumeBtn)
  actions.appendChild(stopBtn)
  actions.appendChild(dismissBtn)
  bar.appendChild(spinner)
  bar.appendChild(dot)
  bar.appendChild(textWrap)
  bar.appendChild(actions)
  for (const type of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'click']) {
    bar.addEventListener(type, e => e.stopPropagation())
  }
  pillRoot.appendChild(bar)
  const setVis = (el, on) => {
    el.hidden = !on
    el.style.display = on ? '' : 'none'
  }
  const setMode = (mode, label) => {
    if (label) labelEl.textContent = label
    bar.setAttribute('data-mode', mode)
    if (mode === 'agent') {
      subEl.textContent = 'Agent in control'
      setVis(takeoverBtn, true)
      setVis(resumeBtn, false)
      setVis(stopBtn, true)
      setVis(dismissBtn, false)
    } else if (mode === 'stop') {
      subEl.textContent = 'Agent stopped'
      setVis(takeoverBtn, false)
      setVis(resumeBtn, true)
      setVis(stopBtn, false)
      setVis(dismissBtn, true)
    } else {
      subEl.textContent = "You're in control"
      setVis(takeoverBtn, false)
      setVis(resumeBtn, true)
      setVis(stopBtn, true)
      setVis(dismissBtn, false)
    }
  }
  setMode('agent')
  const keys = document.createElement('div')
  keys.id = '__canopy_keys'
  keys.style.cssText = 'position:fixed;z-index:2147483647;right:22px;bottom:26px;display:flex;flex-direction:column-reverse;gap:8px;pointer-events:none;font-family:ui-monospace,SF Mono,Menlo,monospace'
  if (document.documentElement) {
    if (styleEl) document.documentElement.appendChild(styleEl)
    document.documentElement.appendChild(veil)
    document.documentElement.appendChild(glow)
    document.documentElement.appendChild(cursor)
    document.documentElement.appendChild(pill)
    document.documentElement.appendChild(keys)
  }
  if (!window.__canopyGuard) {
    const guardHandler = e => {
      const cur = window.__canopyCursor
      if (!cur || !cur.guarding) return
      if (window.__canopyAllow) return
      const activePill = cur.pill
      if (activePill && (e.target === activePill || activePill.contains(e.target))) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (activePill) {
        activePill.style.animation = 'none'
        void activePill.offsetWidth
        activePill.style.animation = '__canopy_pillpulse 0.45s ease'
      }
    }
    for (const type of ['mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel', 'keydown', 'keypress', 'keyup', 'touchstart']) {
      window.addEventListener(type, guardHandler, { capture: true, passive: false })
    }
    window.__canopyGuard = guardHandler
  }
  window.__canopyCursor = {
    el: cursor,
    glow,
    veil,
    pill,
    labelEl,
    keys,
    guarding: false,
    mode: 'agent',
    key(txt) {
      const cap = document.createElement('div')
      cap.textContent = txt
      cap.style.cssText = 'padding:8px 14px;border-radius:10px;background:rgba(22,20,32,0.96);border:1px solid rgba(255,255,255,0.2);color:rgba(250,248,255,0.95);font-size:13px;font-weight:600;box-shadow:0 8px 30px rgba(0,0,0,0.5),inset 0 -2px 0 rgba(255,255,255,0.08);animation:__canopy_keypop 1.4s ease forwards;max-width:280px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;align-self:flex-end'
      keys.appendChild(cap)
      while (keys.children.length > 3) keys.firstChild.remove()
      setTimeout(() => cap.remove(), 1450)
    },
    presence(label) {
      this.mode = 'agent'
      setMode('agent', label)
      this.guarding = true
      veil.style.opacity = '1'
      glow.style.opacity = '1'
      cursor.style.opacity = '1'
      pill.style.opacity = '1'
      pill.style.pointerEvents = 'auto'
      pill.style.transform = 'translateX(-50%) translateY(0)'
    },
    paused(label, reason) {
      const next = reason === 'stop' ? 'stop' : 'takeover'
      this.mode = next
      setMode(next, label)
      this.guarding = false
      cursor.style.opacity = '0'
      glow.style.opacity = '0'
      veil.style.opacity = '0'
      pill.style.opacity = '1'
      pill.style.pointerEvents = 'auto'
      pill.style.transform = 'translateX(-50%) translateY(0)'
    },
    show(label) {
      this.presence(label)
    },
    hide() {
      this.guarding = false
      cursor.style.opacity = '0'
      glow.style.opacity = '0'
      veil.style.opacity = '0'
      pill.style.opacity = '0'
      pill.style.pointerEvents = 'none'
      pill.style.transform = 'translateX(-50%) translateY(8px)'
    },
    move(x, y, label) {
      this.show(label)
      cursor.style.left = x + 'px'
      cursor.style.top = y + 'px'
    },
    ripple(x, y) {
      const r = document.createElement('div')
      r.style.cssText = 'position:fixed;z-index:2147483647;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;pointer-events:none;border:2.5px solid rgba(255,255,255,0.85);left:' + x + 'px;top:' + y + 'px;transform:scale(1);opacity:1;transition:transform 0.45s ease-out,opacity 0.45s ease-out'
      document.documentElement.appendChild(r)
      requestAnimationFrame(() => {
        r.style.transform = 'scale(3.2)'
        r.style.opacity = '0'
      })
      setTimeout(() => r.remove(), 500)
    }
  }
})()`

// "AI is driving this tab": title gets an "AI ·" prefix and the favicon becomes
// an animated amber spinner (canvas-drawn, ego-lite style). The interval
// re-asserts both every tick, so pages that swap their own favicon/title
// (SPAs, HN, GitHub) can't undo the badge while the agent owns the tab.
export const BADGE_ON = `(() => {
  // Same window-reuse caveat as the overlay: only skip if the badge is truly
  // alive in THIS document; otherwise rebuild from scratch.
  if (window.__canopyBadgeKeep && window.__canopyBadge && window.__canopyBadge.link && window.__canopyBadge.link.isConnected) return
  if (window.__canopyBadgeKeep) clearInterval(window.__canopyBadgeKeep)
  if (window.__canopyBadge && !(window.__canopyBadge.link && window.__canopyBadge.link.isConnected)) delete window.__canopyBadge
  if (!window.__canopyBadge) {
    window.__canopyBadge = { title: document.title }
    const link = document.createElement('link')
    link.rel = 'icon'
    link.id = '__canopy_favicon'
    document.head && document.head.appendChild(link)
    window.__canopyBadge.link = link
  }
  const PREFIX = 'AI \\u00B7 '
  // Assigning document.title (or removing the page's own <link rel=icon>
  // elements) replaces/detaches head nodes that React/Next manage; their next
  // route change then dies in removeChild-of-null and can leave the app frozen
  // mid-navigation. Badge the tab by MUTATING what is already there: write the
  // <title> text node's character data in place, and repoint icon hrefs.
  const setTitle = (next) => {
    const el = document.querySelector('title')
    const node = el && el.firstChild
    if (node && node.nodeType === 3) node.data = next
    else document.title = next
  }
  // Static AI sparkle favicon, drawn once. Chrome throttles rapid favicon
  // swaps (animated spinners were flaky per-site), so the favicon marks
  // OWNERSHIP with the universal AI symbol; motion lives in the page overlay.
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  const sparkle = (cx, cy, r, fill) => {
    ctx.beginPath()
    ctx.moveTo(cx, cy - r)
    ctx.quadraticCurveTo(cx + r * 0.16, cy - r * 0.16, cx + r, cy)
    ctx.quadraticCurveTo(cx + r * 0.16, cy + r * 0.16, cx, cy + r)
    ctx.quadraticCurveTo(cx - r * 0.16, cy + r * 0.16, cx - r, cy)
    ctx.quadraticCurveTo(cx - r * 0.16, cy - r * 0.16, cx, cy - r)
    ctx.closePath()
    ctx.fillStyle = fill
    ctx.fill()
  }
  ctx.shadowColor = 'rgba(245,158,11,0.55)'
  ctx.shadowBlur = 7
  sparkle(28, 36, 24, '#F59E0B')
  ctx.shadowBlur = 4
  sparkle(48, 15, 11, '#FCD34D')
  const ICON = canvas.toDataURL('image/png')
  const setIcon = () => {
    const cur = document.getElementById('__canopy_favicon')
    if (cur && cur.isConnected && cur.href === ICON) return
    if (cur) cur.remove()
    const l = document.createElement('link')
    l.id = '__canopy_favicon'
    l.rel = 'icon'
    l.type = 'image/png'
    l.href = ICON
    if (document.head) document.head.appendChild(l)
    window.__canopyBadge.link = l
  }
  const assert = () => {
    if (!window.__canopyBadge) return
    // pages re-adding or resetting their own icon links would win — keep
    // repointing the href (attribute mutation is framework-safe) instead of
    // detaching nodes the page's framework may still own
    document.querySelectorAll('link[rel*="icon"]:not(#__canopy_favicon)').forEach(l => {
      if (l.href === ICON) return
      l.__canopyHref = l.href
      l.href = ICON
    })
    setIcon()
    if (!document.title.startsWith(PREFIX)) {
      window.__canopyBadge.title = document.title
      setTitle(PREFIX + document.title)
    }
  }
  assert()
  window.__canopyBadgeKeep = setInterval(assert, 800)
})()`

export const BADGE_OFF = `(() => {
  if (window.__canopyBadgeKeep) clearInterval(window.__canopyBadgeKeep)
  if (window.__canopyBadge) {
    // Mirror of BADGE_ON: strip the prefix by mutating the existing <title>
    // text node and restore icon hrefs in place — never swap head nodes that
    // the page's framework may still reconcile against.
    const el = document.querySelector('title')
    const node = el && el.firstChild
    const clean = document.title.replace(/^AI \\u00B7 /, '')
    if (node && node.nodeType === 3) node.data = clean
    else document.title = clean
    if (window.__canopyBadge.link) window.__canopyBadge.link.remove()
    document.querySelectorAll('link[rel*="icon"]').forEach(l => {
      if (l.__canopyHref) {
        l.href = l.__canopyHref
        delete l.__canopyHref
      }
    })
    delete window.__canopyBadge
    delete window.__canopyBadgeKeep
  }
})()`

export function cursorCall(method, args = []) {
  return `window.__canopyCursor && window.__canopyCursor.${method}(${args.join(',')})`
}
