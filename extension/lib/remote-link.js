import { Emitter } from './emitter.js'
import { runTool, toolDefinitions } from './tools.js'

export const linkProtocol = 'canopy-link/v1'
export const linkSkewSeconds = 60
export const linkRevokedCodes = [4401, 4403]

const signing = { name: 'ECDSA', namedCurve: 'P-256' }
const hashing = { name: 'ECDSA', hash: 'SHA-256' }
const RETRY_MS = [1000, 2000, 5000, 10000, 30000]
const SILENCE_MS = 70000
const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]'])

function base64url(bytes) {
  let binary = ''
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64url(text) {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4)
  return Uint8Array.from(atob(padded), ch => ch.charCodeAt(0))
}

function parse(url) {
  try {
    return new URL(url)
  } catch {
    return null
  }
}

export function linkUrlAllowed(senderOrigin, url) {
  const sender = parse(senderOrigin)
  const target = parse(url)
  if (!sender || !target || target.host !== sender.host) return false
  if (target.username || target.password || target.search || target.hash) return false
  if (sender.protocol === 'https:') return target.protocol === 'wss:'
  return sender.protocol === 'http:' && loopbackHosts.has(sender.hostname) && target.protocol === 'ws:'
}

export function connectClaim({ url, device, ts, nonce }) {
  const target = new URL(url)
  return `${linkProtocol}\n${target.host}${target.pathname}\n${device}\n${ts}\n${nonce}`
}

export async function createLinkKeys() {
  const keys = await crypto.subtle.generateKey(signing, false, ['sign', 'verify'])
  const jwk = await crypto.subtle.exportKey('jwk', keys.publicKey)
  return { privateKey: keys.privateKey, publicKey: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y } }
}

export function importLinkPublicKey(publicKey) {
  return crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: publicKey.x, y: publicKey.y, ext: true }, signing, false, ['verify'])
}

export async function signedConnectUrl({ url, device, privateKey, now = Date.now(), nonce = base64url(crypto.getRandomValues(new Uint8Array(16))) }) {
  const ts = Math.floor(now / 1000)
  const claim = new TextEncoder().encode(connectClaim({ url, device, ts, nonce }))
  const sig = base64url(await crypto.subtle.sign(hashing, privateKey, claim))
  const target = new URL(url)
  target.search = new URLSearchParams({ device, ts: String(ts), nonce, sig }).toString()
  return target.toString()
}

export async function verifyConnectUrl({ url, publicKeyFor, firstUse, now = Date.now() }) {
  const target = parse(url)
  if (!target) return { ok: false, reason: 'malformed' }
  const device = target.searchParams.get('device') || ''
  const ts = Number(target.searchParams.get('ts'))
  const nonce = target.searchParams.get('nonce') || ''
  const sig = target.searchParams.get('sig') || ''
  if (!device || !nonce || !sig || !Number.isInteger(ts)) return { ok: false, reason: 'malformed' }
  if (Math.abs(Math.floor(now / 1000) - ts) > linkSkewSeconds) return { ok: false, reason: 'expired' }
  const publicKey = await publicKeyFor(device)
  if (!publicKey) return { ok: false, reason: 'unknown_device' }
  target.search = ''
  const claim = new TextEncoder().encode(connectClaim({ url: target.toString(), device, ts, nonce }))
  let valid = false
  try {
    const key = publicKey instanceof CryptoKey ? publicKey : await importLinkPublicKey(publicKey)
    valid = await crypto.subtle.verify(hashing, key, fromBase64url(sig), claim)
  } catch {
    valid = false
  }
  if (!valid) return { ok: false, reason: 'bad_signature' }
  if (!(await firstUse(`${device}:${nonce}`, ts + linkSkewSeconds))) return { ok: false, reason: 'replayed' }
  return { ok: true, device }
}

function failure(error) {
  return { content: [{ type: 'text', text: String((error && error.message) || error) }], isError: true }
}

export class RemoteLink extends Emitter {
  #socket = null
  #retry = 0
  #timer = null
  #watchdog = null
  #stopped = true
  #lastSeen = 0

  constructor({ url, device, privateKey, controller, browser = 'chromium', version = '', WebSocketImpl = globalThis.WebSocket }) {
    super()
    this.url = url
    this.device = device
    this.privateKey = privateKey
    this.controller = controller
    this.browser = browser
    this.version = version
    this.WebSocketImpl = WebSocketImpl
    this.state = 'idle'
  }

  start() {
    if (!this.#stopped) return
    this.#stopped = false
    this.#connect()
  }

  stop() {
    this.#stopped = true
    clearTimeout(this.#timer)
    clearInterval(this.#watchdog)
    const socket = this.#socket
    this.#socket = null
    if (socket) {
      socket.onclose = null
      try { socket.close() } catch {}
    }
    this.#setState('idle')
  }

  #setState(state) {
    if (this.state === state) return
    this.state = state
    this.emit('state', state)
  }

  #send(message) {
    const socket = this.#socket
    if (socket && socket.readyState === 1) socket.send(JSON.stringify(message))
  }

  #schedule() {
    if (this.#stopped) return
    clearTimeout(this.#timer)
    const wait = RETRY_MS[Math.min(this.#retry, RETRY_MS.length - 1)]
    this.#retry++
    this.#timer = setTimeout(() => this.#connect(), wait)
  }

  async #connect() {
    if (this.#stopped || this.#socket) return
    this.#setState('connecting')
    let socket
    try {
      socket = new this.WebSocketImpl(await signedConnectUrl({ url: this.url, device: this.device, privateKey: this.privateKey }))
    } catch {
      return this.#schedule()
    }
    if (this.#stopped) {
      try { socket.close() } catch {}
      return
    }
    this.#socket = socket
    socket.onopen = () => {
      this.#retry = 0
      this.#lastSeen = Date.now()
      this.#send({ t: 'hello', protocol: linkProtocol, browser: this.browser, version: this.version, tools: toolDefinitions() })
      this.#setState('connected')
      clearInterval(this.#watchdog)
      this.#watchdog = setInterval(() => {
        if (Date.now() - this.#lastSeen > SILENCE_MS) {
          try { socket.close() } catch {}
        }
      }, 10000)
    }
    socket.onerror = () => {}
    socket.onclose = event => {
      if (this.#socket !== socket) return
      this.#socket = null
      clearInterval(this.#watchdog)
      if (linkRevokedCodes.includes(event && event.code)) {
        this.#stopped = true
        this.#setState('revoked')
        this.emit('revoked', event.code)
        return
      }
      this.#setState('connecting')
      this.#schedule()
    }
    socket.onmessage = event => {
      this.#lastSeen = Date.now()
      let message
      try {
        message = JSON.parse(event.data)
      } catch {
        return
      }
      this.#handle(message)
    }
  }

  async #handle(message) {
    if (message.t === 'ping') return this.#send({ t: 'pong' })
    if (message.t !== 'call' || typeof message.id !== 'string' || typeof message.tool !== 'string') return
    let result
    try {
      result = await runTool(this.controller, message.tool, message.args, { defaultSession: typeof message.session === 'string' ? message.session : undefined, cockpit: null })
    } catch (error) {
      result = failure(error)
    }
    this.#send({ t: 'result', id: message.id, content: result.content, isError: !!result.isError })
  }
}
