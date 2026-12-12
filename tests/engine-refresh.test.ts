import { afterEach, describe, it, expect, vi } from 'vitest'
import { withUrlRefresh } from '../src/renderer/player/crossfade'
import { PlayerEngine } from '../src/renderer/player/engine'

afterEach(() => vi.unstubAllGlobals())

it('suspends the audio graph on pause and resumes it on play', async () => {
  const resume = vi.fn().mockResolvedValue(undefined)
  const suspend = vi.fn().mockResolvedValue(undefined)
  const play = vi.fn().mockResolvedValue(undefined)
  const pause = vi.fn()
  vi.stubGlobal('AudioContext', class {
    destination = {}
    resume = resume
    suspend = suspend
    createGain() { return { gain: { value: 0 }, connect() {} } }
    createMediaElementSource() { return { connect() {} } }
  })
  vi.stubGlobal('Audio', class {
    play = play
    pause = pause
    addEventListener() {}
  })
  const engine = new PlayerEngine()
  await engine.play()
  engine.pause()
  expect(suspend).toHaveBeenCalledOnce()
  expect(pause).toHaveBeenCalledOnce()
  await engine.play()
  expect(resume).toHaveBeenCalledTimes(2)
  expect(play).toHaveBeenCalledTimes(2)
})

describe('withUrlRefresh', () => {
  it('first error → refresh → success', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('net')).mockResolvedValueOnce(undefined)
    const refresh = vi.fn(async () => 'https://new')
    expect(await withUrlRefresh('https://old', load, refresh)).toBe('ok')
    expect(load.mock.calls.map((c) => c[0])).toEqual(['https://old', 'https://new'])
  })
  it('two errors → skip', async () => {
    const load = vi.fn().mockRejectedValue(new Error('net'))
    expect(await withUrlRefresh('u', load, async () => 'v')).toBe('skip')
    expect(load).toHaveBeenCalledTimes(2)
  })
  it('refresh returns empty url → skip without second load', async () => {
    const load = vi.fn().mockRejectedValue(new Error('net'))
    expect(await withUrlRefresh('u', load, async () => '')).toBe('skip')
    expect(load).toHaveBeenCalledTimes(1)
  })
  it('empty initial url goes straight to refresh', async () => {
    const load = vi.fn().mockResolvedValue(undefined)
    expect(await withUrlRefresh('', load, async () => 'v')).toBe('ok')
    expect(load).toHaveBeenCalledWith('v')
  })
  it('tries another source after the refreshed link also fails to play', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('net')).mockRejectedValueOnce(new Error('net')).mockResolvedValueOnce(undefined)
    expect(await withUrlRefresh('old', load, async () => 'fresh', async () => 'fallback')).toBe('ok')
    expect(load.mock.calls.map(([url]) => url)).toEqual(['old', 'fresh', 'fallback'])
  })
})
