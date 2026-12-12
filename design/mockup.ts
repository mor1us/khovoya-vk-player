type Crate = readonly [covers: string, title: string, subtitle: string]
type Track = readonly [cover: string, title: string, artist: string, reason: string, time: string, highlighted?: boolean]

export function element(id: string): HTMLElement {
  const found = document.getElementById(id)
  if (!found) throw new Error(`В макете отсутствует элемент ${id}`)
  return found
}

export function canvas(id: string) {
  const found = element(id)
  if (!(found instanceof HTMLCanvasElement)) throw new Error(`Элемент ${id} должен быть холстом`)
  const ctx = found.getContext('2d')
  if (!ctx) throw new Error('В браузере недоступна отрисовка холста')
  return { canvas: found, ctx }
}

export function fitMockup() {
  const layout = element('fit')
  const fit = () => {
    const scale = Math.min(innerWidth / 1400, innerHeight / 860)
    layout.style.transform = `scale(${scale})`
    layout.style.left = `${(innerWidth - 1400 * scale) / 2}px`
    layout.style.top = `${(innerHeight - 860 * scale) / 2}px`
  }
  addEventListener('resize', fit)
  fit()
}

export function seededRandom(seed: number) {
  return () => {
    seed = (seed * 9301 + 49297) % 233280
    return seed / 233280
  }
}

export function renderProgress(count: number, played: number, height: (i: number) => number) {
  const wave = element('wf')
  for (let i = 0; i < count; i++) {
    const bar = document.createElement('i')
    bar.style.height = `${height(i)}px`
    if (i < played) bar.className = 'p'
    wave.appendChild(bar)
  }
}

export function renderPlayerProgress() {
  const random = seededRandom(11)
  renderProgress(70, 26, (i) => 8 + Math.round((Math.sin(i / 5) * 0.3 + 0.5 + random() * 0.45) * 34))
}

export function renderCrates(crates: readonly Crate[]) {
  element('crates').innerHTML = crates.map(([covers, title, subtitle]) => `
    <div class="crate"><div class="stack"><b class="${covers.slice(0, 2)}"></b><b class="${covers.slice(2, 4)}"></b><b class="${covers.slice(4, 6)}"></b></div><div class="t">${title}</div><div class="s">${subtitle}</div></div>
  `).join('')
}

export const commonCrates: readonly Crate[] = [
  ['c1c5c1', 'Для качалки', '84 · 4 Ч'],
  ['c4c2c4', 'Фонк', '212 · 10 Ч'],
  ['c6c3c6', 'Ночь', '47 · 2 Ч'],
  ['c3c7c3', 'В дорогу', '63 · 3 Ч'],
  ['c8c1c8', 'Катки с пацанами', '120 · 6 Ч']
]

const commonTracks: readonly Track[] = [
  ['c5', 'Неон над городом', 'Ночной трамвай', 'из Волны', '3:12', true],
  ['c3', 'Тихий шум', 'Лес и бетон', 'похоже на «Холодный свет»', '2:58'],
  ['c2', 'Космос в окне', 'Мира Лин', 'новое для тебя', '3:47'],
  ['c4', 'Кислота', 'Дворы', 'ты лайкнул 3 их трека', '2:21']
]

export function renderCommonTracks() {
  element('mini').innerHTML = commonTracks.map(([cover, title, artist, reason, time, highlighted]) => `
    <div class="mi${highlighted ? ' hl' : ''}"><b class="${cover}"></b><div><div class="t">${title}</div><div class="a">${artist}</div><div class="why">${reason}</div></div><span class="d">${time}</span><span class="ic">↓</span></div>
  `).join('')
}

export function animateCompactWave(lines: number, stroke: (line: number) => string) {
  const { canvas: wave, ctx } = canvas('wv')
  function draw(time: number) {
    const width = wave.width = wave.clientWidth * 2
    const height = wave.height = wave.clientHeight * 2
    ctx.clearRect(0, 0, width, height)
    for (let line = 0; line < lines; line++) {
      ctx.beginPath()
      for (let x = 0; x <= width; x += 8) {
        const y = height * 0.68 + Math.sin(x / (150 + line * 28) + time / 1400 + line) * (22 + line * 7) + Math.sin(x / 55 + time / 800) * 4 - line * 10
        if (x === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.strokeStyle = stroke(line)
      ctx.lineWidth = 2 + line * 0.5
      ctx.stroke()
    }
    requestAnimationFrame(draw)
  }
  draw(0)
}
