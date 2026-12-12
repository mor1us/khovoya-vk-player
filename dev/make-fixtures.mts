// Генерирует 6 тестовых треков (40 с) для VK_MOCK=1.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ffmpeg from 'ffmpeg-static'
if (!ffmpeg) throw new Error('Не найден FFmpeg для генерации тестовых треков')

const dir = fileURLToPath(new URL('./fixtures/', import.meta.url))
mkdirSync(dir, { recursive: true })
const chords = [[220, 277, 330], [247, 311, 370], [196, 247, 294], [262, 330, 392], [175, 220, 262], [233, 294, 349]]
for (const [i, c] of chords.entries()) {
  const out = join(dir, `tone${i}.mp3`)
  if (existsSync(out)) continue
  const expr = c.map((f, k) => `0.18*sin(2*PI*${f}*t)*(0.6+0.4*sin(2*PI*${0.5 + k * 0.25}*t))`).join('+') + `+0.12*sin(2*PI*${c[0] / 2}*t)*lt(mod(t,0.5),0.12)`
  execFileSync(ffmpeg, ['-y', '-f', 'lavfi', '-i', `aevalsrc='${expr}':s=44100:d=40`, '-af', 'afade=t=in:d=1,afade=t=out:st=38:d=2', '-b:a', '192k', out], { stdio: 'ignore' })
}
console.log('fixtures ok', dir)
