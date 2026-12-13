import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const name = 'byedpi-17.3-x86_64-w64.zip'
const archiveUrl = 'https://github.com/hufrea/byedpi/releases/download/v0.17.3/' + name
const archiveHash = '70d2c94147193cb915f9c6eb5144b8d404dacbcfa90bda2383b6b211afafa456'
const binHash = 'eb53ceeeb981cc6735ac24bb1e51e725280b86630e80fdf19ddc4ee4a5b54ef4'
const licenseHash = '18c854c6c25dffefe4b522cf1bdf5d15278a25ca785948258bddb94393f575eb'
const licenseUrl = 'https://raw.githubusercontent.com/hufrea/byedpi/7efde1b/LICENSE'

const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')

async function verifiedFile(path: string, url: string, expected: string) {
  const cached = await readFile(path).catch(() => undefined)
  if (cached && digest(cached) === expected) return
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) })
  if (!response.ok) throw new Error(`ByeDPI: загрузка завершилась с ошибкой ${response.status}`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (digest(bytes) !== expected) throw new Error('ByeDPI: контрольная сумма загрузки не совпала')
  await writeFile(path, bytes)
}

if (process.platform !== 'win32') throw new Error('Для подготовки ByeDPI нужна Windows')
const dist = 'dist'
const resources = join('build', 'byedpi')
await mkdir(dist, { recursive: true })
await mkdir(resources, { recursive: true })
const archive = join(dist, name)
await verifiedFile(archive, archiveUrl, archiveHash)
const executable = execFileSync('tar.exe', ['-xOf', archive, 'ciadpi.exe'], { maxBuffer: 1024 * 1024, windowsHide: true })
if (digest(executable) !== binHash) throw new Error('ByeDPI: контрольная сумма программы не совпала')
await verifiedFile(join(resources, 'LICENSE.txt'), licenseUrl, licenseHash)
await writeFile(join(resources, 'ciadpi.exe'), executable)
console.log('ByeDPI 0.17.3 для Windows подготовлен, контрольные суммы проверены')
