// =====================================================================
// Imprint(Cover) — 백엔드 공용 env 로더 + 경로 + 기능 가용성 판단
// 비밀값은 .env.local / OS 환경변수에서만 읽는다 (코드/깃에 두지 않음).
// =====================================================================
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// 의존성 없는 .env.local 로더 (setup-sheets.mjs 와 동일 규칙)
export function loadEnv() {
  try {
    const raw = readFileSync(resolve(ROOT, '.env.local'), 'utf8')
    for (const line of raw.split('\n')) {
      const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/)
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
    }
  } catch { /* 없으면 OS 환경변수 사용 */ }
}

// .env.local 에 KEY=VALUE 를 쓰거나 갱신 + process.env 즉시 반영(재시작 불필요).
export function saveEnvVar(key, value) {
  const path = resolve(ROOT, '.env.local')
  let lines = []
  try { lines = readFileSync(path, 'utf8').split('\n') } catch { /* 파일 없으면 새로 생성 */ }
  const re = new RegExp(`^\\s*${key}\\s*=`)
  let found = false
  lines = lines.map((l) => {
    if (re.test(l)) { found = true; return `${key}=${value}` }
    return l
  }).filter((l, i, arr) => !(l === '' && i === arr.length - 1))
  if (!found) lines.push(`${key}=${value}`)
  writeFileSync(path, lines.join('\n') + '\n', 'utf8')
  process.env[key] = value
}

// 각 기능이 지금 동작 가능한지(자격증명/도구 존재 여부)
export function capabilities() {
  const saPath = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
  const sheets = !!(process.env.GOOGLE_SHEET_ID && saPath && existsSync(resolve(ROOT, saPath)))
  const llm = !!process.env.ANTHROPIC_API_KEY
  return {
    sheets,
    llm,
    model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-6',
    // tex(xelatex)는 런타임에 실제 실행해봐야 알 수 있어 compile 시 확인
  }
}
