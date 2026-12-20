import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const extension = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'extension')
const read = file => readFileSync(path.join(extension, file), 'utf8')
const manifest = JSON.parse(read('manifest.json'))
const locales = Object.fromEntries(readdirSync(path.join(extension, '_locales')).map(name => [name, JSON.parse(read(`_locales/${name}/messages.json`))]))
const ownScripts = readdirSync(extension).filter(file => file.endsWith('.js'))
const pages = readdirSync(extension).filter(file => file.endsWith('.html'))

test('every language has the same texts, with the same values', () => {
  const standard = locales[manifest.default_locale]
  for (const [name, messages] of Object.entries(locales)) {
    assert.deepEqual(Object.keys(messages).sort(), Object.keys(standard).sort(), name)
    for (const [key, { message, placeholders }] of Object.entries(messages)) {
      assert.ok(message.trim(), `${name} ${key}`)
      assert.deepEqual(Object.keys(placeholders || {}), Object.keys(standard[key].placeholders || {}), `${name} ${key}`)
    }
  }
})

test('every text a screen asks for exists', () => {
  const known = new Set(Object.keys(locales[manifest.default_locale]))
  const asked = new Set()
  for (const page of pages) for (const [, key] of read(page).matchAll(/data-(?:text|label)="(\w+)"/g)) asked.add(key)
  for (const script of ownScripts) for (const [, key] of read(script).matchAll(/'((?:meet|options|confirm|badge)_\w+)'/g)) asked.add(key)
  for (const [, key] of JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)) asked.add(key)
  const reasons = read('meetings.js').match(/meetingReasons = new Set\(\[([^\]]+)\]/)[1].match(/\w+/g).filter(reason => !['removed', 'ended'].includes(reason))
  for (const reason of [...reasons, 'unreachable']) asked.add(`meet_reason_${reason}`)
  assert.deepEqual([...asked].filter(key => !known.has(key)), [])
})

test('the store limits for name and description hold in every language', () => {
  for (const [name, messages] of Object.entries(locales)) {
    assert.ok(messages.name.message.length <= 75, name)
    assert.ok(messages.description.message.length <= 132, name)
  }
})

test('the files the manifest names are in the package', () => {
  const files = [manifest.background.service_worker, manifest.options_ui.page, ...Object.values(manifest.icons), ...manifest.content_scripts.flatMap(script => script.js), 'page-bridge.js', 'confirm.html', 'offscreen.html']
  for (const file of files) assert.ok(existsSync(path.join(extension, file)), file)
})

test('the extension reads no page beyond the default server and Google Meet until the person allows it', () => {
  const [server] = manifest.externally_connectable.matches
  assert.deepEqual(manifest.host_permissions, [server])
  assert.deepEqual(manifest.content_scripts.flatMap(script => script.matches), ['https://meet.google.com/*'])
  for (const script of ownScripts) assert.equal(read(script).includes(new URL(server.replace('*', '')).host), false, script)
})
