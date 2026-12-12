import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// GitHub Actions собирает версию из master после успешного push.
const npm = process.env.npm_execpath
if (!npm) throw new Error('Запусти выпуск командой npm run release:push')

const cwd = fileURLToPath(new URL('..', import.meta.url))
execFileSync(process.execPath, [npm, 'test'], { cwd, stdio: 'inherit' })
execFileSync('git', ['push', 'origin', 'master'], { cwd, stdio: 'inherit' })
console.log('Запушено. Сборка: https://github.com/mor1us/khovoya-vk-player/actions')
