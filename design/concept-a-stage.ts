import { canvas, element, fitMockup, renderCrates, renderPlayerProgress } from './mockup'

fitMockup()
renderPlayerProgress()
renderCrates([
  ['c1c5c1', 'Для качалки', '84 · 4 Ч'],
  ['c4c2c4', 'Фонк', '212 · 10 Ч'],
  ['c2c7c2', 'Ночь', '47 · 2 Ч'],
  ['c3c8c3', 'В дорогу', '63 · 3 Ч'],
  ['c6c1c6', 'Катки с пацанами', '120 · 6 Ч'],
  ['c8c3c8', 'Новое за неделю', '31 · ВК']
])

const tracks = [
  ['c5', 'Неон над городом', 'Ночной трамвай', 'Из Волны', '3:12'],
  ['c3', 'Тихий шум', 'Лес и бетон', 'Похоже на «Холодный свет»', '2:58'],
  ['c2', 'Космос в окне', 'Мира Лин', 'Новое', '3:47'],
  ['c8', 'Кислота', 'Дворы', 'Из «Для качалки»', '2:21']
]
element('list').innerHTML = tracks.map(([cover, title, artist, reason, time], i) => `
  <div class="row"><span class="n">0${i + 1}</span><b class="${cover}"></b><div><div class="tt">${title}</div><div class="ar">${artist}</div></div><span class="al">${reason}</span><span class="d">${time}</span><span class="ic">↓</span></div>
`).join('')

const { canvas: wave, ctx } = canvas('wv')
function draw(time: number) {
  const width = wave.width = wave.clientWidth * 2
  const height = wave.height = wave.clientHeight * 2
  ctx.clearRect(0, 0, width, height)
  for (let line = 0; line < 6; line++) {
    ctx.beginPath()
    for (let x = 0; x <= width; x += 8) {
      const y = height * 0.5 + Math.sin(x / (170 + line * 30) + time / 1500 + line) * (26 + line * 8) + Math.sin(x / 60 + time / 800) * 5
      if (x === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.strokeStyle = `rgba(134,232,176,${0.08 + line * 0.03})`
    ctx.lineWidth = 2 + line * 0.5
    ctx.stroke()
  }
  requestAnimationFrame(draw)
}
draw(0)
