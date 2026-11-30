import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { checkArguments, runTool, toolDefinitions, tools } from '../src/tools.js'
import { extensionLibFiles, staleExtensionLibFiles } from '../scripts/sync-extension-lib.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

test('every tool describes its arguments as a closed JSON schema', () => {
  const definitions = toolDefinitions()
  assert.equal(definitions.length, tools.length)
  for (const tool of definitions) {
    assert.equal(tool.inputSchema.type, 'object', tool.name)
    assert.equal(tool.inputSchema.additionalProperties, false, tool.name)
    for (const key of tool.inputSchema.required) assert.ok(tool.inputSchema.properties[key], `${tool.name}.${key}`)
  }
  assert.ok(definitions.every(tool => !('run' in tool)))
})

test('arguments are checked before a tool runs', () => {
  const act = tools.find(tool => tool.name === 'browser_act')
  assert.throws(() => checkArguments(act, { action: 'click' }), /tab is required/)
  assert.throws(() => checkArguments(act, { tab: 't1', action: 'hover' }), /action must be one of/)
  assert.throws(() => checkArguments(act, { tab: 't1', action: 'click', ref: '4' }), /ref must be a number/)
  assert.throws(() => checkArguments(act, 'click'), /expected an object/)
  assert.deepEqual(checkArguments(act, { tab: 't1', action: 'click', ref: 4, sneaky: true }), { tab: 't1', action: 'click', ref: 4 })
})

test('a tool call reaches the controller with the default session of the caller', async () => {
  const seen = []
  const controller = { listTabs: session => { seen.push(session); return [] } }
  const result = await runTool(controller, 'browser_tabs', {}, { defaultSession: 'chat-1' })
  assert.deepEqual(seen, ['chat-1'])
  assert.equal(result.content[0].type, 'text')
  await assert.rejects(runTool(controller, 'browser_launch_rockets', {}), /unknown tool/)
})

test('the extension carries the same browser modules as the daemon', () => {
  assert.deepEqual(staleExtensionLibFiles(), [], 'run pnpm sync:extension')
})

test('the modules the extension carries use nothing that exists only in Node', () => {
  for (const name of extensionLibFiles) {
    const source = readFileSync(path.join(root, 'src', name), 'utf8')
    assert.doesNotMatch(source, /from 'node:|require\(|\bBuffer\b/, name)
    assert.doesNotMatch(source.replace(/globalThis\.process/g, ''), /\bprocess\./, name)
  }
})
