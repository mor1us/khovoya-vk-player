import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setScConnection, useScConnection } from '../src/renderer/store/scConnection'

const toast = vi.hoisted(() => vi.fn())
vi.mock('../src/renderer/store/ui', () => ({ useUi: { getState: () => ({ toast }) } }))

describe('Настройки SoundCloud', () => {
  const invoke = vi.fn()
  const previous = { mode: 'system', proxy: '' } as const
  const config = { mode: 'auto', proxy: '' } as const
  beforeEach(() => {
    toast.mockReset()
    invoke.mockReset()
    vi.stubGlobal('window', { api: { invoke } })
    useScConnection.setState({ state: previous, revision: 0, busy: false }, true)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('при ошибке запуска оставляет прежнее подключение и позволяет повторить', async () => {
    invoke.mockRejectedValueOnce(new Error('Запуск отменён'))
    await setScConnection(config)
    expect(invoke).toHaveBeenCalledOnce()
    expect(useScConnection.getState()).toMatchObject({ state: previous, busy: false, error: 'Запуск отменён', revision: 0 })
  })

  it('отличает отсутствие связи от успешного запуска локального процесса', async () => {
    invoke.mockResolvedValueOnce(config).mockResolvedValueOnce({ site: false, catalog: false, audio: false })
    await setScConnection(config)
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('не ответил'), expect.anything())
    expect(useScConnection.getState().state).toEqual(config)
  })

  it('применяет маршрут один раз и показывает успех только после проверки аудио', async () => {
    invoke.mockResolvedValueOnce(config)
      .mockResolvedValueOnce({ site: true, catalog: true, audio: false, audioTested: false })
    await Promise.all([setScConnection(config), setScConnection(config)])
    expect(invoke.mock.calls).toEqual([['sc:connection', config], ['sc:checkConnection']])
    expect(useScConnection.getState()).toMatchObject({ state: config, busy: false, revision: 1 })
    expect(toast).not.toHaveBeenCalled()
  })
})
