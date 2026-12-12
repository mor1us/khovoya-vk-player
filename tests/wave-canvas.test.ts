import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountWaveCanvas } from '../src/renderer/ui/waveCanvas'

function setup() {
  let resize!: () => void
  const disconnect = vi.fn()
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resize = callback }
    observe() {}
    disconnect = disconnect
  })
  const frames = new Map<number, FrameRequestCallback>()
  let id = 0
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(++id, callback); return id })
  vi.stubGlobal('cancelAnimationFrame', (frame: number) => frames.delete(frame))
  vi.stubGlobal('window', { devicePixelRatio: 1 })
  const tick = (t: number) => {
    const batch = [...frames.values()]
    frames.clear()
    batch.forEach((frame) => frame(t))
  }
  const ctx = { clearRect: vi.fn(), setTransform: vi.fn(), beginPath: vi.fn(), lineTo: vi.fn(), moveTo: vi.fn(), stroke: vi.fn() }
  let sizeWrites = 0
  let width = 300, height = 150
  const canvas = {
    clientWidth: 180, clientHeight: 120, getContext: () => ctx,
    get width() { return width },
    get height() { return height },
    set width(value: number) { width = value; sizeWrites++ },
    set height(value: number) { height = value; sizeWrites++ }
  }
  return { canvas, ctx, tick, frames, disconnect, resize: () => resize(), sizeWrites: () => sizeWrites }
}

afterEach(() => vi.unstubAllGlobals())

describe('отрисовка карточки Волны', () => {
  it('рисует около 30 кадров в секунду и не пересоздаёт буфер между кадрами', () => {
    const scene = setup()
    const stop = mountWaveCanvas(scene.canvas as unknown as HTMLCanvasElement, ['#39FF14'], true)!
    for (let frame = 0; frame < 60; frame++) scene.tick(frame * 1000 / 60)
    expect(scene.ctx.clearRect.mock.calls.length).toBeGreaterThanOrEqual(29)
    expect(scene.ctx.clearRect.mock.calls.length).toBeLessThanOrEqual(32)
    expect(scene.sizeWrites()).toBe(2)
    stop()
    expect(scene.frames.size).toBe(0)
    expect(scene.disconnect).toHaveBeenCalledOnce()
  })

  it('без анимации перерисовывает только изменившийся размер карточки', () => {
    const scene = setup()
    const stop = mountWaveCanvas(scene.canvas as unknown as HTMLCanvasElement, ['#FF5500'], false)!
    scene.resize()
    expect(scene.ctx.clearRect).toHaveBeenCalledTimes(1)
    expect(scene.frames.size).toBe(0)
    scene.canvas.clientWidth = 240
    scene.resize()
    expect(scene.ctx.clearRect).toHaveBeenCalledTimes(2)
    expect(scene.sizeWrites()).toBe(3)
    stop()
  })
})
