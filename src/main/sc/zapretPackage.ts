import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rmdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'

// Обновляем вместе с Хвоей. Никаких путей, хешей или команд от страницы и из latest.
export const zapretVersion = '2.0.0'
const root = 'zapret-discord-youtube-' + zapretVersion
const archiveSize = 1795254
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const archiveHash = 'd684dd566ff286a4c4fc5615e06455058859f01e98142e2853468a9509ac3d70'
const sources = [
  'https://github.com/Flowseal/zapret-discord-youtube/releases/download/' + zapretVersion + '/' + root + '.zip',
  'https://api.github.com/repos/Flowseal/zapret-discord-youtube/releases/assets/826909585'
]
const files = {
  'bin/winws2.exe': '9f25492575ff7c3f9e0d6211daac85704c309a0ca695423f0276d9ebde3156aa',
  'bin/cygwin1.dll': '103104a52e5293ce418944725df19e2bf81ad9269b9a120d71d39028e821499b',
  'bin/WinDivert.dll': '16abd6a029e65557c6a309bea7b13bf81fff4e193567582e1cddbf6719f323e0',
  'bin/WinDivert64.sys': '8da085332782708d8767bcace5327a6ec7283c17cfb85e40b03cd2323a90ddc2',
  'lua/zapret-lib.lua': '030c92f6b42d98348c4f7d2ffa1a27af6743baa0bb38fa45cc0a08d6b02ea150',
  'lua/zapret-antidpi.lua': 'e4e07321921e8f28d2e93844d51674eddff19901d04f8f659ae06d589edd7ce7',
  'bin/tls_clienthello_4pda_to.bin': 'eefeaf09dde8d69b1f176212541f63c68b314a33a335eced99a8a29f17254da8',
  'bin/quic_initial_www_google_com.bin': 'f4589c57749f956bb30538197a521d7005f8b0a8723b4707e72405e51ddac50a'
}

export type FetchPackage = (url: string, init: RequestInit) => Promise<Response>
export async function downloadZapret(fetchFile: FetchPackage) {
  for (const url of sources) {
    try {
      const response = await fetchFile(url, {
        credentials: 'omit', signal: AbortSignal.timeout(20000), headers: { Accept: 'application/octet-stream' }
      })
      if (!response.ok || !response.body) {
        await response.body?.cancel()
        continue
      }
      const reader = response.body.getReader()
      const data = Buffer.alloc(archiveSize)
      let at = 0
      try {
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          data.set(value, at)
          at += value.length
        }
      } finally { await reader.cancel().catch(() => {}) }
      if (at === archiveSize && sha(data) === archiveHash) return data
    } catch { /* Второй адрес ведёт на тот же файл через API GitHub. */ }
  }
  throw new Error('Не удалось получить проверенную версию Zapret с GitHub. Проверь соединение и повтори.')
}

export const systemTool = (name: string) => join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', name)
export async function prepareZapret(cache: string, fetchFile: FetchPackage) {
  await mkdir(cache, { recursive: true })
  const archive = join(cache, root + '.zip')
  const info = await lstat(archive).catch(() => null)
  const cached = info?.isFile() && info.size === archiveSize && sha(await readFile(archive)) === archiveHash
  if (!cached) {
    const data = await downloadZapret(fetchFile)
    const tmp = archive + '.' + randomUUID()
    await writeFile(tmp, data, { flag: 'wx' })
    try { await rename(tmp, archive) } finally { await unlink(tmp).catch(() => {}) }
  }
  // Новый каталог исключает оставшиеся от старого запуска библиотеки и сценарии.
  const dir = await mkdtemp(join(cache, 'session-'))
  try {
    await promisify(execFile)(systemTool('tar.exe'), [
      '-xf', archive, '-C', dir, '--strip-components', '2', ...Object.keys(files).map(path => root + '/' + path)
    ], { windowsHide: true, timeout: 10000 })
    await verifyZapret(dir)
    return dir
  } catch {
    await cleanZapret(dir)
    throw new Error('Не удалось подготовить Zapret. Проверь доступ к файлам и журнал защиты Windows.')
  }
}

export async function verifyZapret(dir: string) {
  const entries = await readdir(dir)
  if (entries.length !== Object.keys(files).length) throw new Error('Посторонние файлы в папке Zapret')
  for (const [path, hash] of Object.entries(files)) {
    const file = join(dir, path.split('/')[1])
    const stat = await lstat(file)
    if (!stat.isFile() || stat.size > 4_000_000 || sha(await readFile(file)) !== hash) throw new Error('Файлы Zapret не прошли проверку')
  }
}

export async function cleanZapret(dir: string) {
  if (!(await lstat(dir).catch(() => null))?.isDirectory()) return
  for (const path of Object.keys(files)) await unlink(join(dir, path.split('/')[1])).catch(() => {})
  await rmdir(dir).catch(() => {})
}
