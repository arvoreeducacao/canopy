import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const storePublicKey = 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA1fGC67uDpmU5htSuraqF8GlC0qqoMyZfkYyeEAMmx6xYh8u2R1mlZTw5lCbV7MuWSyAVsBCwn2vAs6VBLb5sI7pMstbyOnVzpjNpOurnLRHD/U/uo/3KYEdMzK5HbCj7T+UyQWn+uklZm8mApTo/n1RZp3zMXW2UWdNP3nGZlvDbhGfANkcWW8N+hA0V1Trjmz6qinwCngWWAj8zJ+zrXYLokalBnSkWqA7eU3FPOV5tsjNukv2wcDMpK5U4UhfEBOsCX/h0CTooRBV/JxvO+8hmsSiF945Oyf9MgZZwdDnku0Eip9T+BX19kF9gushTaD414tU6uXo5clbEUvuqtQIDAQAB'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

export function writeUnpackedExtension(out = path.join(root, 'dist', 'polen-extension')) {
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  cpSync(path.join(root, 'extension'), out, { recursive: true, filter: file => !/(icon\.svg|\.DS_Store)$/.test(file) })
  const file = path.join(out, 'manifest.json')
  writeFileSync(file, JSON.stringify({ key: storePublicKey, ...JSON.parse(readFileSync(file, 'utf8')) }, null, 2) + '\n')
  return out
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`wrote ${writeUnpackedExtension()}`)
