import http from 'node:http'

const port = Number(process.argv[2] || 4680)
const steps = [['starting', 6000], ['waiting', 6000], ['inside', Infinity]]
const called = new Map()

function stateOf(code) {
  let elapsed = Date.now() - called.get(code)
  for (const [state, lasts] of steps) {
    if (elapsed < lasts) return { state, reason: null }
    elapsed -= lasts
  }
}

function answer(response, status, body) {
  response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
}

async function bodyOf(request) {
  let text = ''
  for await (const chunk of request) text += chunk
  try {
    return JSON.parse(text)
  } catch {
    return {}
  }
}

http.createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost')
  if (!pathname.startsWith('/gateway/meetings')) {
    return response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<!doctype html><title>Pólen demo</title><h1>Pólen demo server</h1>')
  }
  if (request.headers['x-moss'] !== '1') return answer(response, 403, { error: 'not_allowed' })
  if (request.method === 'GET' && pathname === '/gateway/meetings') return answer(response, 200, { allowed: true })
  const code = request.method === 'POST' ? (await bodyOf(request)).code : pathname.split('/').pop()
  if (!/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(code || '')) return answer(response, 400, { error: 'invalid_code' })
  if (request.method === 'POST' && !called.has(code)) called.set(code, Date.now())
  if (!called.has(code)) return answer(response, 200, { state: 'left', reason: 'ended' })
  answer(response, request.method === 'POST' ? 202 : 200, stateOf(code))
}).listen(port, '127.0.0.1', () => console.log(`demo server on http://127.0.0.1:${port}, nobody joins the call`))
