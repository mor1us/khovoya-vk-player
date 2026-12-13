import { execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { scDomains, type ZapretAction, type ZapretStatus } from '../../shared/scConnection'
import { cleanZapret, prepareZapret, systemTool, verifyZapret, zapretVersion, type FetchPackage } from './zapretPackage'

export function zapretArgs(alternate: boolean) {
  const hosts = '--hostlist-domains=' + scDomains.join(',')
  return [
    '--wf-tcp-out=443', '--wf-udp-out=443',
    '--lua-init=@zapret-lib.lua', '--lua-init=@zapret-antidpi.lua',
    '--blob=tls_sc:@tls_clienthello_4pda_to.bin', '--blob=quic_sc:@quic_initial_www_google_com.bin',
    '--filter-tcp=443', hosts, '--payload=tls_client_hello',
    alternate ? '--lua-desync=multidisorder:pos=1,midsld' : '--lua-desync=multisplit:pos=1:seqovl=568:seqovl_pattern=tls_sc',
    '--new', '--filter-udp=443', hosts, '--payload=quic_initial', '--lua-desync=fake:blob=quic_sc:repeats=2'
  ]
}

export function runningZapret(csv: string) {
  return /^"winws2?\.exe",/im.test(csv)
}

async function running() {
  try {
    const { stdout } = await promisify(execFile)(systemTool('tasklist.exe'), ['/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 5000 })
    return /^".+?","\d+",/m.test(stdout) ? runningZapret(stdout) : null
  } catch { return null }
}

async function launch(dir: string, alternate: boolean) {
  const koffi = createRequire(__filename)('koffi') as typeof import('koffi')
  const execute = koffi.load('shell32.dll').func('intptr_t __stdcall ShellExecuteW(void *, const char16_t *, const char16_t *, const char16_t *, const char16_t *, int)')
  await verifyZapret(dir)
  // Запрашиваем согласие Windows для winws2, Хвоя продолжает работать с обычными правами.
  // Отдельное окно позволяет закрыть фильтр без вмешательства в чужие процессы.
  const result = await new Promise<number>((resolve, reject) => {
    execute.async(null, 'runas', join(dir, 'winws2.exe'), zapretArgs(alternate).join(' '), dir, 2,
      (err: Error | null, code: number) => err ? reject(err) : resolve(Number(code)))
  })
  if (result <= 32) throw new Error('Запуск Zapret отменён или запрещён Windows')
  await delay(1200)
}

export function zapretController(probe: () => Promise<boolean | null>, prepare: () => Promise<string>, run: typeof launch) {
  let job: Promise<ZapretStatus> | undefined
  async function check(): Promise<ZapretStatus> {
    return { running: await probe(), version: zapretVersion }
  }
  async function start(alternate: boolean) {
    const existing = await check()
    if (existing.running !== false) return existing
    const dir = await prepare()
    const before = await check()
    if (before.running !== false) {
      await cleanZapret(dir)
      return before
    }
    await run(dir, alternate)
    const status = await check()
    if (!status.running) throw new Error('Не удалось подтвердить запуск Zapret. Проверь окно Zapret и журнал защиты Windows.')
    return { ...status, started: true }
  }
  return (action: ZapretAction) => {
    if (action === 'status') return job ?? check()
    if (action !== 'start' && action !== 'alternate') throw new Error('Неизвестное действие Zapret')
    return job ??= start(action === 'alternate').finally(() => { job = undefined })
  }
}

export function createZapret(cache: string, fetchFile: FetchPackage) {
  return zapretController(running, async () => {
    const old = await readdir(cache).catch(() => [] as string[])
    for (const name of old.filter(name => /^session-[a-zA-Z0-9]{6}$/.test(name))) await cleanZapret(join(cache, name))
    return prepareZapret(cache, fetchFile)
  }, launch)
}
