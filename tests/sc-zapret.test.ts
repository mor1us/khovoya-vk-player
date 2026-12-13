import { execFile } from 'node:child_process'
import { mkdtemp, readFile, readdir, rmdir, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { describe, expect, it, vi } from 'vitest'
import { runningZapret, zapretArgs, zapretController } from '../src/main/sc/zapret'
import { cleanZapret, downloadZapret, prepareZapret } from '../src/main/sc/zapretPackage'

describe('Zapret для SoundCloud', () => {
  it('отличает обе версии от похожих имён процессов', () => {
    expect(runningZapret('"winws.exe","42","Console"')).toBe(true)
    expect(runningZapret('"Хвоя.exe","34"\r\n"WinWS2.exe","42"')).toBe(true)
    expect(runningZapret('"mywinws.exe","42"\r\n"winws2.exe.old","45"')).toBe(false)
  })

  it('ограничивает оба профиля адресами SoundCloud и портом 443', () => {
    for (const alternate of [true, false]) {
      const args = zapretArgs(alternate)
      expect(args.filter(a => a.startsWith('--wf-'))).toEqual(['--wf-tcp-out=443', '--wf-udp-out=443'])
      for (const group of args.join(' ').split(' --new ')) {
        expect(group).toContain('--hostlist-domains=soundcloud.com,sndcdn.com,soundcloud.cloud ')
      }
    }
    expect(zapretArgs(true)).not.toEqual(zapretArgs(false))
  })

  it.each([null, true])('ничего не скачивает и не запускает при состоянии %s', async running => {
    const prepare = vi.fn()
    const launch = vi.fn()
    const controller = zapretController(async () => running, prepare, launch)
    expect(await controller('start')).toMatchObject({ running })
    expect(launch).not.toHaveBeenCalled()
    expect(prepare).not.toHaveBeenCalled()
  })

  it('объединяет двойной запуск и проверяет результат', async () => {
    let running = false
    const launch = vi.fn(async () => { running = true })
    const controller = zapretController(async () => running, async () => 'runtime', launch)
    const result = await Promise.all([controller('alternate'), controller('start')])
    expect(result[0].started).toBe(true)
    expect(launch).toHaveBeenCalledOnce()
    expect(launch).toHaveBeenCalledWith('runtime', true)
    expect(await controller('status')).toEqual({ version: '2.0.0', running: true })
  })

  it('не запускает второй экземпляр, если другой стартовал во время скачивания', async () => {
    const run = vi.fn()
    const probe = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true)
    const dir = await mkdtemp(join(tmpdir(), 'khvoya-test-'))
    const controller = zapretController(probe, async () => dir, run)
    expect((await controller('start')).started).toBeUndefined()
    expect(run).not.toHaveBeenCalled()
  })

  it('не сообщает об успехе, если Zapret сразу завершился', async () => {
    const controller = zapretController(async () => false, async () => 'runtime', async () => {})
    await expect(controller('start')).rejects.toThrow('подтвердить')
  })

  it('при отказе первого адреса пробует API и отклоняет подмену', async () => {
    const request = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValue(new Response(new Uint8Array(1795254)))
    await expect(downloadZapret(request)).rejects.toThrow('проверенную версию')
    expect(request).toHaveBeenCalledTimes(2)
    expect(new URL(request.mock.calls[1][0]).host).toBe('api.github.com')
  })

  // Проверка на Windows с локальным архивом релиза. Сеть и фильтрация Windows не включаются.
  it.skipIf(!process.env.KHVOYA_ZAPRET_TEST_ZIP)('проверяет распаковку, кэш и совместимость профилей с архивом', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'khvoya-zip-'))
    try {
      const request = vi.fn(async () => new Response(await readFile(process.env.KHVOYA_ZAPRET_TEST_ZIP!)))
      for (const alt of [false, true]) {
        const cwd = await prepareZapret(dir, request)
        try {
          const bin = join(cwd, 'winws2.exe')
          const help = (await readFile(bin)).toString('latin1')
          const lua = await readFile(join(cwd, 'zapret-antidpi.lua'), 'utf8')
          for (const arg of zapretArgs(alt)) {
            expect(help.includes(arg.split('=')[0]), arg).toBe(true)
            if (arg.startsWith('--lua-desync=')) expect(lua.includes('function ' + arg.split('=')[1].split(':')[0] + '('), arg).toBe(true)
          }
          // Манифест winws2 требует администратора даже без перехвата. Только для отдельного запуска на Windows.
          if (process.env.KHVOYA_ZAPRET_PREFLIGHT === '1') {
            await promisify(execFile)(bin, ['--intercept=0', ...zapretArgs(alt)], { cwd, windowsHide: true, timeout: 5000 })
          }
        } finally { await cleanZapret(cwd) }
      }
      expect(request).toHaveBeenCalledOnce()
    } finally {
      for (const file of await readdir(dir)) if (file.endsWith('.zip')) await unlink(join(dir, file))
      await rmdir(dir)
    }
  }, 20000)
})
