// =====================================================================
// Imprint(Cover) — 프론트(vite) + 백엔드(server) 동시 실행
// 새 의존성 없이 자식 프로세스 2개를 띄우고 로그에 [vite]/[server] 접두사.
// 사용: npm run dev:all
// =====================================================================
import { spawn } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'

function start(name, args) {
  const p = spawn(npm, args, { cwd: ROOT, shell: process.platform === 'win32' })
  const tag = `[${name}]`
  p.stdout.on('data', (d) => process.stdout.write(`${tag} ${d}`))
  p.stderr.on('data', (d) => process.stderr.write(`${tag} ${d}`))
  p.on('exit', (code) => { console.log(`${tag} 종료 (code ${code})`); shutdown() })
  return p
}

const procs = []
let stopping = false
function shutdown() {
  if (stopping) return
  stopping = true
  for (const p of procs) { try { p.kill() } catch { /* noop */ } }
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

console.log('Imprint(Cover) dev: 백엔드(:8787) + 프론트(:5174) 동시 실행. Ctrl+C 로 종료.')
procs.push(start('server', ['run', 'server']))
procs.push(start('vite', ['run', 'dev']))
