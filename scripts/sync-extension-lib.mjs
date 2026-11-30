import { copyFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

export const extensionLibFiles = [
  'emitter.js',
  'core.js',
  'overlay.js',
  'snapshot.js',
  'frame-guard.js',
  'tools.js',
  'remote-link.js',
  'cdp/extension-transport.js'
]

export function staleExtensionLibFiles() {
  return extensionLibFiles.filter(name => {
    try {
      return readFileSync(path.join(root, 'src', name), 'utf8') !== readFileSync(path.join(root, 'extension', 'lib', name), 'utf8')
    } catch {
      return true
    }
  })
}

export function syncExtensionLib() {
  const lib = path.join(root, 'extension', 'lib')
  rmSync(lib, { recursive: true, force: true })
  for (const name of extensionLibFiles) {
    mkdirSync(path.dirname(path.join(lib, name)), { recursive: true })
    copyFileSync(path.join(root, 'src', name), path.join(lib, name))
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  syncExtensionLib()
  console.log(`copied ${extensionLibFiles.length} modules into extension/lib`)
}
