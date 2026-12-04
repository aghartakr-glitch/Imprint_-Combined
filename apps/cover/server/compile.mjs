// =====================================================================
// Imprint(Cover) — PDF 컴파일 (XeLaTeX)
// outputs/run_*/ 폴더의 cover.tex 를 xelatex 로 컴파일해 preview.pdf 생성.
// xelatex 미설치 시 명확한 안내로 떨어진다(graceful).
// =====================================================================
import { exec } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { ROOT } from './env.mjs'

const run = promisify(exec)

// xelatex 존재 여부 확인
export async function hasXelatex() {
  try {
    await run(process.platform === 'win32' ? 'where xelatex' : 'which xelatex')
    return true
  } catch { return false }
}

export async function compile(runId) {
  if (!runId || !/^run_[\w-]+$/.test(runId)) throw new Error('잘못된 runId')
  const dir = resolve(ROOT, 'outputs', runId)
  const tex = join(dir, 'cover.tex')
  if (!existsSync(tex)) throw new Error(`cover.tex 없음: ${dir}`)
  if (!(await hasXelatex())) {
    return { ok: false, reason: 'xelatex 미설치', hint: 'TeX(XeLaTeX)를 설치하면 PDF가 생성됩니다.' }
  }
  try {
    // nonstopmode: 오류 시에도 멈추지 않음. 같은 폴더에서 실행.
    const { stdout } = await run(
      `xelatex -interaction=nonstopmode -halt-on-error "cover.tex"`,
      { cwd: dir, timeout: 120000 },
    )
    const pdf = join(dir, 'cover.pdf')
    if (!existsSync(pdf)) return { ok: false, reason: '컴파일은 됐으나 PDF 없음', log: stdout.slice(-1500) }
    return { ok: true, pdf: `outputs/${runId}/cover.pdf`, log: stdout.slice(-800) }
  } catch (e) {
    return { ok: false, reason: '컴파일 오류', log: String(e.stdout || e.message).slice(-1500) }
  }
}
