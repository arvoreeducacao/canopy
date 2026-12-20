const MEET_ORIGIN = 'https://meet.google.com'
const MEETINGS_PATH = '/gateway/meetings'
const meetingCode = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/
const meetingStates = new Set(['starting', 'waiting', 'inside', 'left', 'failed'])
const quietEndings = new Set(['ended', 'removed'])
const meetingReasons = new Set(['not_admitted', 'denied', 'removed', 'ended', 'limit', 'busy', 'not_allowed', 'invalid_code', 'no_permission', 'unavailable'])

const knownReason = reason => (meetingReasons.has(reason) ? reason : 'unavailable')

async function meetingAccess() {
  const origin = await currentServer()
  if (!origin) return 'unreachable'
  const { status, body } = await askServer(MEETINGS_PATH)
  if (status === 0) return body?.error === 'no_permission' ? 'no_permission' : 'unreachable'
  const access = status === 401 ? 'signed_out' : status === 200 && body?.allowed === true ? 'allowed' : status === 404 ? 'not_offered' : status >= 500 ? 'unreachable' : 'not_allowed'
  if (access !== 'unreachable') await chrome.storage.local.set({ meetingAccess: { origin, access } })
  return access
}

async function lastMeetingAccess() {
  const { meetingAccess: last } = await chrome.storage.local.get('meetingAccess')
  return last && last.origin === await currentServer() ? last.access : null
}

async function calledMeetings() {
  const { calledMeetings: called } = await chrome.storage.session.get('calledMeetings')
  return called || {}
}

async function rememberMeeting(code, called) {
  const { [code]: dropped, ...others } = await calledMeetings()
  await chrome.storage.session.set({ calledMeetings: called ? { ...others, [code]: true } : others })
}

async function meetingView(code, { status, body }) {
  if (status === 401) {
    await rememberMeeting(code, false)
    return { state: 'signed_out' }
  }
  if (status === 0) return { state: 'failed', reason: body?.error === 'no_permission' ? 'no_permission' : 'unreachable' }
  if (status < 300 && meetingStates.has(body?.state)) {
    const over = body.state === 'left' || body.state === 'failed'
    await rememberMeeting(code, !over)
    if (!over) return { state: body.state }
    return quietEndings.has(body.reason) ? { state: 'idle' } : { state: 'failed', reason: knownReason(body.reason) }
  }
  await rememberMeeting(code, false)
  return { state: 'failed', reason: knownReason(body?.error) }
}

async function meetButtonOn() {
  const { meetButton = true } = await chrome.storage.local.get('meetButton')
  return meetButton !== false
}

async function openMeeting(code) {
  if (!(await meetButtonOn())) return { show: false }
  if ((await calledMeetings())[code]) return { show: true, ...await meetingState(code) }
  const access = await meetingAccess()
  if (access === 'allowed') return { show: true, state: 'idle' }
  if (access === 'signed_out') return { show: true, state: 'signed_out' }
  if (access === 'unreachable' || access === 'no_permission') return { show: await lastMeetingAccess() === 'allowed', state: 'idle' }
  return { show: false }
}

async function callToMeeting(code) {
  return meetingView(code, await askServer(MEETINGS_PATH, { method: 'POST', body: { code } }))
}

async function meetingState(code) {
  return meetingView(code, await askServer(`${MEETINGS_PATH}/${code}`))
}

async function answerMeet(msg) {
  const host = new URL(await currentServer() || 'https://localhost').host
  if (msg.t === 'meet.signIn') {
    await chrome.tabs.create({ url: `${await currentServer()}/` })
    return { ok: true }
  }
  if (msg.t === 'meet.options') {
    await chrome.runtime.openOptionsPage()
    return { ok: true }
  }
  if (!meetingCode.test(msg.code)) return { show: false }
  if (msg.t === 'meet.open') return { host, ...await openMeeting(msg.code) }
  if (!(await meetButtonOn())) return { show: false }
  if (msg.t === 'meet.call') return { show: true, host, ...await callToMeeting(msg.code) }
  if (msg.t === 'meet.state') return { show: true, host, ...await meetingState(msg.code) }
  return { show: false }
}
