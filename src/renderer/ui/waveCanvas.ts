const FRAME_INTERVAL = 1000 / 30

/** У холста постоянный буфер между изменениями размера. Геометрия рассчитана на масштаб 2. */
export function mountWaveCanvas(canvas: HTMLCanvasElement, colors: readonly string[], animated: boolean) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  let width = 0, height = 0
  let scale = 0
  let phase = 0
  let lastFrame = -1
  let frame: number | undefined

  const draw = (t: number) => {
    ctx.clearRect(0, 0, width, height)
    for (let k = 0; k < 5; k++) {
      ctx.strokeStyle = colors[k % colors.length]
      ctx.beginPath()
      ctx.lineWidth = 2 + k * 0.5
      for (let i = 0; i <= width; i += 8) {
        const y = height * 0.62 + Math.sin(i / (120 + k * 26) + t / 1500 + k) * (16 + k * 7) + Math.sin(i / 50 + t / 900) * 3 - k * 10
        if (i) ctx.lineTo(i, y)
        else ctx.moveTo(i, y)
      }
      ctx.stroke()
    }
  }

  const tick = (t: number) => {
    const frameIndex = Math.floor((t + 0.001) / FRAME_INTERVAL)
    if (frameIndex !== lastFrame) {
      lastFrame = frameIndex
      phase = t
      draw(t)
    }
    frame = requestAnimationFrame(tick)
  }

  const resize = () => {
    const w = canvas.clientWidth * 2, h = canvas.clientHeight * 2
    const nextScale = Math.min(window.devicePixelRatio || 1, 2) / 2
    if (w === width && h === height && nextScale === scale) return
    width = w
    height = h
    scale = nextScale
    const backingWidth = Math.round(width * scale), backingHeight = Math.round(height * scale)
    if (canvas.width !== backingWidth) canvas.width = backingWidth
    if (canvas.height !== backingHeight) canvas.height = backingHeight
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    draw(phase)
  }
  const size = new ResizeObserver(resize)
  size.observe(canvas)
  resize()
  if (animated) frame = requestAnimationFrame(tick)
  return () => {
    size.disconnect()
    if (frame !== undefined) cancelAnimationFrame(frame)
  }
}
