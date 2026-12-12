import { spawnSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'

const output = process.env.GITHUB_OUTPUT
if (!output) throw new Error('Проверку выпуска нужно запускать шагом GitHub Actions')

const { version }: { version: string } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const release = spawnSync('gh', ['release', 'view', `v${version}`], { stdio: 'ignore' })
if (release.error) throw release.error
if (release.status === null) throw new Error('Не удалось проверить выпуск')

appendFileSync(output, `version=${version}\nexists=${release.status === 0}\n`)
