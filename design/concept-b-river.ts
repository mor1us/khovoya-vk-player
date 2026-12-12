import { canvas, element, fitMockup } from './mockup'

fitMockup()

const width = 1400
const yAt = (x: number) => 170 + Math.sin(x / 230) * 34
const queue = [
  ['c4', 'Фонк-ночь', 'Дворы', -3],
  ['c1', 'Пламя', 'Северный ветер', -2],
  ['c6', 'Розовый дым', 'Мира Лин', -1],
  ['c3', '', '', 0],
  ['c5', 'Неон над городом', 'Ночной трамвай', 1],
  ['c2', 'Космос в окне', 'Мира Лин', 2],
  ['c8', 'Кислота', 'Дворы', 3]
] as const
const river = element('river')
for (const [cover, title, artist, offset] of queue) {
  const x = width / 2 + offset * 190 + Math.sign(offset) * 40
  const size = offset ? Math.max(70, 130 - Math.abs(offset) * 22) : 220
  const y = yAt(x) - (offset ? 0 : 20)
  const node = document.createElement('div')
  node.className = `node ${cover}${offset ? '' : ' cur'}`
  Object.assign(node.style, {
    left: `${x}px`, top: `${y}px`, width: `${size}px`, height: `${size}px`,
    opacity: offset ? 1 - Math.abs(offset) * 0.2 : 1
  })
  if (offset < 0) node.style.filter = 'saturate(.5) brightness(.7)'
  river.appendChild(node)
  if (!offset) continue

  const label = document.createElement('div')
  label.className = 'lbl'
  label.style.left = `${x}px`
  label.style.top = `${y + size / 2 + 10}px`
  label.style.opacity = String(1 - Math.abs(offset) * 0.22)
  label.innerHTML = `<div class="t">${title}</div><div class="a">${artist}</div>`
  river.appendChild(label)
}

const playlists = [
  ['c1', 'Для качалки', '84'], ['c4', 'Фонк', '212'], ['c2', 'Ночь', '47'],
  ['c3', 'В дорогу', '63'], ['c6', 'Катки', '120']
]
element('pls').innerHTML = playlists.map(([cover, title, count]) => `
  <div class="pl"><b class="${cover}"></b><div class="t">${title}</div><div class="s">${count} треков</div></div>
`).join('')

const tracks = [
  ['c5', 'Неон над городом', 'Ночной трамвай', '3:12'],
  ['c3', 'Тихий шум', 'Лес и бетон', '2:58'],
  ['c2', 'Космос в окне', 'Мира Лин', '3:47'],
  ['c8', 'Кислота', 'Дворы', '2:21']
]
element('mini').innerHTML = tracks.map(([cover, title, artist, time]) => `
  <div class="mi"><b class="${cover}"></b><div><div class="t">${title}</div><div class="a">${artist}</div></div><span class="d">${time}</span></div>
`).join('')

const { canvas: wave, ctx } = canvas('cv')
function draw(time: number) {
  wave.width = width * 2
  wave.height = 860
  ctx.clearRect(0, 0, wave.width, wave.height)
  for (let line = 0; line < 5; line++) {
    ctx.beginPath()
    for (let x = 0; x <= width; x += 6) {
      const y = yAt(x) + Math.sin(x / 90 + time / 700 + line) * (4 + line * 3) + (line - 2) * 7
      if (x === 0) ctx.moveTo(0, y * 2)
      else ctx.lineTo(x * 2, y * 2)
    }
    const gradient = ctx.createLinearGradient(0, 0, wave.width, 0)
    gradient.addColorStop(0, 'rgba(134,232,176,0)')
    gradient.addColorStop(0.5, `rgba(134,232,176,${0.25 - line * 0.03})`)
    gradient.addColorStop(1, 'rgba(134,232,176,.03)')
    ctx.strokeStyle = gradient
    ctx.lineWidth = 3
    ctx.stroke()
  }
  requestAnimationFrame(draw)
}
draw(0)
