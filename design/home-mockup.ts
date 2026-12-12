import { canvas, renderProgress, seededRandom } from './mockup'

const random = seededRandom(7)
renderProgress(90, 34, (i) => Math.min(22, 4 + Math.round((Math.sin(i / 6) * 0.35 + 0.55 + random() * 0.4) * 16)))

const { canvas: wave, ctx } = canvas('wv')
function draw(time: number) {
  const width = wave.width = wave.clientWidth * 2
  const height = wave.height = wave.clientHeight * 2
  const gradient = ctx.createLinearGradient(0, 0, width, height)
  gradient.addColorStop(0, '#0c2a1d')
  gradient.addColorStop(1, '#123d2a')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, width, height)
  for (let line = 0; line < 7; line++) {
    ctx.beginPath()
    for (let x = 0; x <= width; x += 8) {
      const y = height * 0.62 + Math.sin(x / (150 + line * 30) + time / 1400 + line) * (28 + line * 9) + Math.sin(x / 70 + time / 900) * 6 - line * 14
      if (x === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.strokeStyle = `rgba(126,224,168,${0.10 + line * 0.035})`
    ctx.lineWidth = 2 + line * 0.6
    ctx.stroke()
  }
  requestAnimationFrame(draw)
}
requestAnimationFrame(draw)
