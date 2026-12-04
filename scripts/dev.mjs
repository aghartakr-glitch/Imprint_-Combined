// 랜딩 + 3개 앱(프론트/백엔드)을 한 번에 실행한다. 의존성 없이 child_process만 사용.
// 포트는 기존 개별 Imprint 개발 서버(5173/5174/5175)와 겹치지 않게 52xx / 88xx 를 쓴다.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'

export const PORTS = { landing: 5170, cover: 5274, text: 5273, imageText: 5275, coverApi: 8887, textApi: 8889, imageTextApi: 8888 }
const P = PORTS

const jobs = [
  { name: 'landing', cwd: '.', args: ['run', 'dev:landing'], env: { PORT: P.landing } },
  { name: 'cover', cwd: 'apps/cover', args: ['run', 'dev'], env: { PORT: P.cover, SERVER_PORT: P.coverApi } },
  { name: 'cover-api', cwd: 'apps/cover', args: ['run', 'server'], env: { SERVER_PORT: P.coverApi } },
  { name: 'text', cwd: 'apps/text', args: ['run', 'dev'], env: { PORT: P.text, COMPILE_PORT: P.textApi } },
  { name: 'text-api', cwd: 'apps/text', args: ['run', 'server'], env: { PORT: P.textApi } },
  { name: 'img', cwd: 'apps/image-text', args: ['run', 'dev'], env: { PORT: P.imageText, API_PORT: P.imageTextApi } },
  { name: 'img-api', cwd: 'apps/image-text', args: ['run', 'server'], env: { PORT: P.imageTextApi } },
]

const only = process.argv.slice(2) // 예: node scripts/dev.mjs landing cover
const children = jobs
  .filter((j) => !only.length || only.some((o) => j.name.startsWith(o)))
  .map((j) => {
    const p = spawn(npm, j.args, { cwd: path.resolve(root, j.cwd), shell: process.platform === 'win32', env: { ...process.env, ...j.env } })
    const tag = `[${j.name}] `
    const pipe = (s) => (d) => String(d).split('\n').filter(Boolean).forEach((l) => s.write(tag + l + '\n'))
    p.stdout.on('data', pipe(process.stdout))
    p.stderr.on('data', pipe(process.stderr))
    p.on('exit', (c) => console.log(tag + `exited (${c})`))
    return p
  })

const stop = () => children.forEach((c) => c.kill())
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
