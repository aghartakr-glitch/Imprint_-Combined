// =====================================================================
// fontValidation.js — LaTeX 생성 전 폰트 파일 사전검증(pre-flight, 2026-07-21~).
// role_font_overrides/block_font_override에 실제로 선택된 폰트 파일이 assets/fonts/에
// 존재하는지 컴파일 전에 확인한다. FONT_REGISTRY 항목은 scripts/build-font-registry.mjs가
// 생성 시점에 이미 교차 검증하지만, 이 검사는 런타임 드리프트(파일 이동/수동 편집)에
// 대비한 마지막 방어선이다. 실패하면 즉시 구체적인 에러를 던진다 — 추가 LLM 재호출로
// 크레딧을 쓰지 않고, 깨진 서체 참조가 담긴 .tex/.sty를 디스크에 쓰지도 않는다.
// =====================================================================
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

function fileEntry(fontsDirAbs, file, ext) {
  if (!file || !ext) return null
  const path = join(fontsDirAbs, `${file}.${ext}`)
  return existsSync(path) ? null : path
}

// FONT_REGISTRY 항목 형태({font_id, files: {regular, bold}}) 검사.
function checkRegistryEntry(entry, role, script, fontsDirAbs, missing) {
  if (!entry || !entry.files) return
  const regularMissing = fileEntry(fontsDirAbs, entry.files.regular?.file, entry.files.regular?.ext)
  if (regularMissing) missing.push({ role, script, kind: 'regular', font_id: entry.font_id, expected_path: regularMissing })
  if (entry.files.bold) {
    const boldMissing = fileEntry(fontsDirAbs, entry.files.bold.file, entry.files.bold.ext)
    if (boldMissing) missing.push({ role, script, kind: 'bold', font_id: entry.font_id, expected_path: boldMissing })
  }
}

// FONT_CHOICES_EN/KR 항목 형태({file, ext, bold}) 검사 — block_font_override 전용.
function checkFlatEntry(entry, role, script, fontsDirAbs, missing) {
  if (!entry) return
  const regularMissing = fileEntry(fontsDirAbs, entry.file, entry.ext)
  if (regularMissing) missing.push({ role, script, kind: 'regular', font_id: entry.file, expected_path: regularMissing })
  if (entry.bold) {
    const boldMissing = fileEntry(fontsDirAbs, entry.bold, entry.ext)
    if (boldMissing) missing.push({ role, script, kind: 'bold', font_id: entry.file, expected_path: boldMissing })
  }
}

export function validateFontFilesExist(params, fontsDirAbs) {
  const missing = []

  for (const [role, spec] of Object.entries(params.role_font_overrides || {})) {
    checkRegistryEntry(spec.kr, role, 'kr', fontsDirAbs, missing)
    checkRegistryEntry(spec.en, role, 'en', fontsDirAbs, missing)
  }
  if (params.block_font_override) {
    checkFlatEntry(params.block_font_override.kr, 'block', 'kr', fontsDirAbs, missing)
    checkFlatEntry(params.block_font_override.en, 'block', 'en', fontsDirAbs, missing)
  }

  if (missing.length) {
    const report = missing.map((m) => (
      `FONT_FILE_NOT_FOUND\nfont_id: ${m.font_id}\nexpected_path: ${m.expected_path}\nrole: ${m.role}\nscript: ${m.script}\nkind: ${m.kind}`
    )).join('\n\n')
    throw new Error(report)
  }
}

// =====================================================================
// 글리프 커버리지 사전검증(pre-flight, 2026-07-23~) — 실측 사고: sharp-point.ttf처럼
// 한글 음절 11,172자 중 260자만 지원하는 극도로 제한적인 서체가 title_length_fit=
// "short" 태그가 있는데도 긴 제목("천천히 사라지는 것들의 목록", 10글자)에 선택돼,
// 지원 안 되는 글자는 전부 빈 칸으로 렌더링됐다("사", "라" 두 글자만 남음). 파일이
// "존재"하는지만 확인하는 validateFontFilesExist로는 이 사고를 못 잡는다 — 파일은
// 정상적으로 있고 컴파일도 에러 없이 성공하기 때문. 실제로 그 텍스트에 필요한 글자를
// 그 폰트가 지원하는지까지 확인해야 한다.
//
// TeX 배포판에 이미 포함된 otfinfo(-u: 유니코드 매핑 덤프)를 그대로 쓴다 — 별도
// 라이브러리 의존성을 늘리지 않으면서, xelatex와 마찬가지로 "이미 있는 게 확실한"
// 외부 도구에만 기댄다(compile.mjs의 xelatex 호출과 같은 패턴). otfinfo가 없는
// 환경에서도 생성 자체가 막히면 안 되므로, 실행 실패 시엔 조용히 검증을 건너뛴다
// (파일 존재 검증은 여전히 별도로 동작하므로 완전히 무방비는 아님).
const glyphCoverageCache = new Map()

function getGlyphCoverage(fontsDirAbs, file, ext) {
  if (!file || !ext) return null
  const path = join(fontsDirAbs, `${file}.${ext}`)
  if (glyphCoverageCache.has(path)) return glyphCoverageCache.get(path)
  let coverage = null
  try {
    const out = execFileSync('otfinfo', ['-u', path], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] })
    coverage = new Set()
    for (const line of out.split('\n')) {
      const m = /^uni([0-9A-Fa-f]{4,6})\b/.exec(line)
      if (m) coverage.add(parseInt(m[1], 16))
    }
  } catch {
    coverage = null // otfinfo 미설치/실행 실패 — 검증 불가, 통과시킨다(파일 존재 검증은 별도로 유효).
  }
  glyphCoverageCache.set(path, coverage)
  return coverage
}

// ASCII(코드포인트 0x7F 이하)는 사실상 모든 실제 서체가 지원하므로 검사하지 않는다 —
// 실측 사고가 나는 지점은 항상 제한된 글리프 세트를 가진 한글/특수 서체다.
function findUncoveredChars(text, coverage) {
  if (!coverage) return []
  const chars = [...new Set([...String(text || '')])]
  return chars.filter((ch) => {
    const cp = ch.codePointAt(0)
    return cp > 0x7f && !/\s/.test(ch) && !coverage.has(cp)
  })
}

export function validateGlyphCoverage(params, fontsDirAbs) {
  const missing = []
  for (const block of params.blocks || []) {
    if (!block.role_font_override_active) continue
    const spec = params.role_font_overrides?.[block.role]?.[block.script]
    if (!spec?.files?.regular) continue
    const coverage = getGlyphCoverage(fontsDirAbs, spec.files.regular.file, spec.files.regular.ext)
    const uncovered = findUncoveredChars(block.raw_text, coverage)
    if (uncovered.length) {
      missing.push({
        role: block.role, script: block.script, font_id: spec.font_id, block_id: block.id,
        chars: uncovered.join(' '), text: block.raw_text,
      })
    }
  }
  if (missing.length) {
    const report = missing.map((m) => (
      `GLYPH_NOT_COVERED\nfont_id: ${m.font_id}\nrole: ${m.role}\nscript: ${m.script}\nblock: ${m.block_id}\n` +
      `missing_chars: ${m.chars}\nfull_text: ${m.text}\n` +
      `(이 서체가 이 텍스트에 필요한 일부 글자를 지원하지 않아 빈 칸으로 렌더링됩니다 — 다른 서체를 선택하세요.)`
    )).join('\n\n')
    throw new Error(report)
  }
}
