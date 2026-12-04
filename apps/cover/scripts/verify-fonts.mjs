// =====================================================================
// Imprint(Cover) — 서체 실측 컴파일 검증 (2026-07-20~)
// FONT_REGISTRY의 35개 서체 각각으로 짧은 제목 표지 하나를 만들어 실제 XeLaTeX로
// 컴파일하고, 컴파일 성공 여부와 글자 누락(Missing character) 경고를 확인한다.
// AI 호출 없음 — 순수 로컬 컴파일 검증. Anthropic API 크레딧을 전혀 쓰지 않는다.
//
// 사용: node scripts/verify-fonts.mjs
// 결과: docs/font-verification-report.md
// =====================================================================
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolveBlocksLayout } from '../src/core/resolveParams.js'
import { buildRun } from '../src/core/generate.js'
import { compile, hasXelatex } from '../server/compile.mjs'
import { FONT_REGISTRY } from '../src/core/fontRegistry.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// 서체의 스크립트(kr/en)에 맞는 실제 글리프를 실측하기 위한 짧은 제목.
const TEST_TITLES = { kr: '기록되지 않은 도시', en: 'The Unrecorded City' }

// 서체 하나만 강제 지정한 최소 표지 설계 — role_font_overrides/enforceFontFamilyLimit 같은
// 3단계 로직과 무관하게, "이 서체 파일 자체가 실제로 인쇄되는가"만 순수하게 검증한다.
function buildMinimalDesign(fontId, script) {
  return {
    width_mm: 148, height_mm: 210,
    margin_top: 16, margin_bottom: 18, margin_left: 16, margin_right: 16,
    grid_columns: 6, grid_rows: 8, baseline_grid: 13,
    font_class: script === 'kr' ? 'serif' : 'sans',
    letter_spacing: 0,
    font_overrides: { title: { [script]: fontId } },
    blocks: [
      { id: 'title_1', content_source: 'title', column_start: 1, column_span: 6, row_start: 1, row_span: 2, text_align: 'left', font_size_pt: 36, bold: false },
    ],
  }
}

// XeLaTeX는 폰트에 없는 글리프를 만나면 로그에 이 형태의 경고를 남긴다.
// 순수 문자열 파싱 함수 — 단위 테스트 대상(tests/fontVerifyLogParsing.test.mjs).
export function findMissingGlyphs(log) {
  const matches = [...String(log || '').matchAll(/Missing character: There is no (.+?) in font (.+?)[!.]/g)]
  return matches.map((m) => ({ char: m[1], font: m[2] }))
}

async function verifyOneFont(fontId, entry) {
  const script = entry.script
  const info = { title: TEST_TITLES[script] }
  const design = buildMinimalDesign(fontId, script)
  const params = resolveBlocksLayout(design, info)
  // xelatex가 outputs/run_*/ 폴더에서 실행되므로 assets/fonts까지 상대 경로 2단계 위.
  params.fonts_dir = '../../assets/fonts'

  const styTemplate = await readFile(join(ROOT, 'templates', 'cover_style_template.sty'), 'utf8')
  const texTemplate = await readFile(join(ROOT, 'templates', 'cover_template.tex'), 'utf8')
  // compile()의 runId 정규식(^run_[\w-]+$)을 만족해야 한다.
  const runId = `run_fontverify_${fontId}`
  const { files } = buildRun({ runId, info, nl: {}, params, styTemplate, texTemplate })

  const outDir = join(ROOT, 'outputs', runId)
  await mkdir(outDir, { recursive: true })
  for (const [name, content] of Object.entries(files)) {
    await writeFile(join(outDir, name), content, 'utf8')
  }

  const result = await compile(runId)
  const missingGlyphs = findMissingGlyphs(result.log)
  return {
    font_id: fontId, script, compile_ok: result.ok,
    missing_glyphs: missingGlyphs, reason: result.reason || null,
  }
}

async function main() {
  if (!(await hasXelatex())) {
    console.error('xelatex가 설치돼 있지 않습니다. TeX(XeLaTeX)를 설치한 뒤 다시 실행하세요.')
    process.exit(1)
  }

  const results = []
  for (const [fontId, entry] of Object.entries(FONT_REGISTRY)) {
    process.stdout.write(`${fontId} 컴파일 중... `)
    try {
      const r = await verifyOneFont(fontId, entry)
      results.push(r)
      console.log(r.compile_ok ? (r.missing_glyphs.length ? `⚠ 글자 누락 ${r.missing_glyphs.length}건` : '✓') : `✗ ${r.reason}`)
    } catch (e) {
      results.push({ font_id: fontId, script: entry.script, compile_ok: false, missing_glyphs: [], reason: String(e.message || e) })
      console.log(`✗ 예외: ${String(e.message || e)}`)
    }
  }

  const okCount = results.filter((r) => r.compile_ok && !r.missing_glyphs.length).length
  const lines = [
    '# 서체 실측 컴파일 검증 보고서',
    '',
    `- 검증 일시: ${new Date().toISOString()}`,
    `- 전체 ${results.length}개 중 정상(컴파일 성공 + 글자 누락 없음) ${okCount}개`,
    '',
    '| font_id | script | 컴파일 | 글자 누락 |',
    '|---|---|---|---|',
    ...results.map((r) => `| ${r.font_id} | ${r.script} | ${r.compile_ok ? '✓' : `✗ ${r.reason || ''}`} | ${r.missing_glyphs.length ? r.missing_glyphs.map((g) => `${g.char}(${g.font})`).join(', ') : '-'} |`),
  ]
  await writeFile(join(ROOT, 'docs', 'font-verification-report.md'), lines.join('\n') + '\n', 'utf8')
  console.log(`\n보고서: docs/font-verification-report.md`)
}

// 이 파일이 테스트에서 import될 때(findMissingGlyphs만 쓰려고) main()이 자동 실행되지
// 않도록 직접 실행된 경우에만 돈다.
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(e); process.exit(1) })
}
