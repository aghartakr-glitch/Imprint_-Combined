// =====================================================================
// Imprint(Cover) — CLI 표지 산출물 생성기
// 자연어 입력 JSON → outputs/run_YYYYMMDD_HHMMSS/ 에 .sty/.tex/콘텐츠 등 기록.
//
// 사용:
//   node scripts/generate.mjs [input.json]
//   (input.json 없으면 config/sample_input.json 사용)
// =====================================================================
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveParams } from '../src/core/resolveParams.js'
import { buildRun } from '../src/core/generate.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')

const stamp = () => {
  const n = new Date(); const p = (x) => String(x).padStart(2, '0')
  return `${n.getFullYear()}${p(n.getMonth() + 1)}${p(n.getDate())}_${p(n.getHours())}${p(n.getMinutes())}${p(n.getSeconds())}`
}

async function main() {
  const inputArg = process.argv[2]
  const inputPath = inputArg ? resolve(inputArg) : join(ROOT, 'config', 'sample_input.json')
  if (!existsSync(inputPath)) {
    console.error(`입력 파일 없음: ${inputPath}`)
    process.exit(1)
  }
  const { info = {}, nl = {} } = JSON.parse(await readFile(inputPath, 'utf8'))
  const params = resolveParams(nl)
  params.fonts_dir = '../../assets/fonts'  // xelatex이 outputs/run_*/ 폴더에서 실행되므로 상대 경로

  const styTemplate = await readFile(join(ROOT, 'templates', 'cover_style_template.sty'), 'utf8')
  const texTemplate = await readFile(join(ROOT, 'templates', 'cover_template.tex'), 'utf8')

  const runId = `run_${stamp()}`
  const { files } = buildRun({ runId, info, nl, params, styTemplate, texTemplate })

  const outDir = join(ROOT, 'outputs', runId)
  await mkdir(outDir, { recursive: true })
  for (const [name, content] of Object.entries(files)) {
    await writeFile(join(outDir, name), content, 'utf8')
  }

  console.log(`✓ ${runId} 생성`)
  console.log(`  → ${outDir}`)
  console.log(`  판형 ${params.page_size} (${params.width_mm}×${params.height_mm}) · 제목 ${params.title_font_size}pt · 정렬 ${params.text_align}`)
  console.log(`  파일: ${Object.keys(files).join(', ')}`)
  console.log('\n  PDF 컴파일(설치 시): cd "' + outDir + '" && xelatex cover.tex')
}

main().catch((e) => { console.error(e); process.exit(1) })
