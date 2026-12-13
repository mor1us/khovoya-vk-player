import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setScConnection, useScConnection } from '../src/renderer/store/scConnection'

const toast = vi.hoisted(() => vi.fn())
vi.mock('../src/renderer/store/ui', () => ({ useUi: { getState: () => ({ toast }) } }))

describe('Настройки SoundCloud', () => {
  const invoke = vi.fn()
  const previous = { mode: 'local', proxy: '' } as const
  const config = { mode: 'zapret', proxy: '', zapretAlternate: true } as const
  beforeEach(() => {
    toast.mockReset()
    invoke.mockReset()
    vi.stubGlobal('window', { api: { invoke } })
    useScConnection.setState({ state: previous, revision: 0, busy: false }, true)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('при отмене Windows оставляет прежнее подключение и позволяет повторить', async () => {
    invoke.mockRejectedValueOnce(new Error('Запуск отменён'))
    await setScConnection(config)
    expect(invoke).toHaveBeenCalledOnce()
    expect(useScConnection.getState()).toMatchObject({ state: previous, busy: false, error: 'Запуск отменён', revision: 0 })
  })

  it('не отключает ByeDPI, если статус процесса неизвестен', async () => {
    invoke.mockResolvedValueOnce({ running: null })
    await setScConnection(config)
    expect(invoke).toHaveBeenCalledOnce()
    expect(useScConnection.getState().state).toEqual(previous)
  })

  it('применяет маршрут один раз и показывает успех только после проверки аудио', async () => {
    invoke.mockResolvedValueOnce({ running: true }).mockResolvedValueOnce(config)
      .mockResolvedValueOnce({ site: true, catalog: true, audio: false, audioTested: false })
    await Promise.all([setScConnection(config), setScConnection(config)])
    expect(invoke.mock.calls).toEqual([['sc:zapret', 'alternate'], ['sc:connection', config], ['sc:checkConnection']])
    expect(useScConnection.getState()).toMatchObject({ state: config, busy: false, revision: 1 })
    expect(toast).not.toHaveBeenCalled()
  })
})
