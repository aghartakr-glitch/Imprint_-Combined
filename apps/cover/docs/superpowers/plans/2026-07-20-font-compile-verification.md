# Font Compile Verification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `scripts/verify-fonts.mjs`, a standalone script (no AI calls) that generates a minimal one-title cover for each of the 35 fonts in `FONT_REGISTRY`, compiles it with the already-installed local XeLaTeX, and writes `docs/font-verification-report.md` summarizing compile success and any missing-glyph warnings.

**Architecture:** For each `FONT_REGISTRY` entry, build a minimal `blocks[]` design (one title block) with `font_overrides.title` forcing that exact font, run it through the existing `resolveBlocksLayout` → `buildRun` → `compile()` pipeline (all already built/tested in prior phases), then scan the XeLaTeX log for `Missing character: There is no X in font Y!` lines via a pure, unit-testable function `findMissingGlyphs(log)`. The script loops over all 35 fonts sequentially, continuing past individual failures, and writes one Markdown report at the end.

**Tech Stack:** Plain ESM JS, local XeLaTeX (already confirmed installed at `C:\texlive\2026\bin\windows\xelatex.exe`), existing `resolveBlocksLayout`/`buildRun`/`compile` functions, this repo's plain-node test convention for the log-parsing unit test.

---

## File Structure

- **Create:** `scripts/verify-fonts.mjs` — the verification script (exports `findMissingGlyphs` for testing; runs `main()` only when executed directly, not when imported).
- **Create:** `tests/fontVerifyLogParsing.test.mjs` — unit tests for `findMissingGlyphs` (pure string parsing, no XeLaTeX call).
- **Create (generated, not hand-written):** `docs/font-verification-report.md` — produced by actually running the script in Task 3.
- **Modify:** `package.json:13` — add the new log-parsing test to `"test"`.

---

## Task 1: Write the failing test for `findMissingGlyphs`

**Files:**
- Test: `C:\Users\mjungpk\Desktop\Imprint(Cover)\tests\fontVerifyLogParsing.test.mjs` (create)

- [ ] **Step 1: Write the test file**

```js
// scripts/verify-fonts.mjs의 로그 파싱 함수 검증 (node tests/fontVerifyLogParsing.test.mjs)
// XeLaTeX를 실제로 호출하지 않는다 — 순수 문자열 파싱만 검증.
import assert from 'node:assert'
import { findMissingGlyphs } from '../scripts/verify-fonts.mjs'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

t('글자 누락 경고가 없으면 빈 배열을 반환한다', () => {
  const log = 'This is XeTeX, Version 3.14\nOutput written on cover.pdf (1 page).'
  assert.deepEqual(findMissingGlyphs(log), [])
})

t('Missing character 경고를 파싱한다', () => {
  const log = 'Missing character: There is no 갍 in font SongMyung-Regular!'
  const result = findMissingGlyphs(log)
  assert.equal(result.length, 1)
  assert.equal(result[0].char, '갍')
  assert.equal(result[0].font, 'SongMyung-Regular')
})

t('여러 건의 경고를 모두 파싱한다', () => {
  const log = [
    'Missing character: There is no A in font Test1!',
    'Missing character: There is no B in font Test2!',
  ].join('\n')
  assert.equal(findMissingGlyphs(log).length, 2)
})

t('undefined/null 로그도 에러 없이 빈 배열을 반환한다', () => {
  assert.deepEqual(findMissingGlyphs(undefined), [])
  assert.deepEqual(findMissingGlyphs(null), [])
})

console.log(`\n${pass} passed`)
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tests/fontVerifyLogParsing.test.mjs`
Expected: FAIL — `scripts/verify-fonts.mjs` doesn't exist yet, so the import throws a module-not-found error.

---

## Task 2: Implement `scripts/verify-fonts.mjs`

**Files:**
- Create: `C:\Users\mjungpk\Desktop\Imprint(Cover)\scripts\verify-fonts.mjs`

- [ ] **Step 1: Write the script**

```js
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
import { fileURLToPath } from 'node:url'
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
if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}`) {
  main().catch((e) => { console.error(e); process.exit(1) })
}
```

Note: the `import.meta.url === file://...` guard needs the `process.argv[1]` path normalized for Windows backslashes — the code above already does `.replace(/\\/g, '/')`. When running the test file (`tests/fontVerifyLogParsing.test.mjs` imports this module), `process.argv[1]` will point to the TEST file, not `verify-fonts.mjs`, so the comparison is false and `main()` is correctly skipped.

- [ ] **Step 2: Run the unit test**

Run: `node tests/fontVerifyLogParsing.test.mjs`
Expected: `4 passed`. This does NOT invoke XeLaTeX — confirm no `outputs/run_fontverify_*` folders were created by running this command (it should only exercise `findMissingGlyphs`, a pure function).

- [ ] **Step 3: Run the broader test suite for regressions**

Run each individually: `node tests/resolveParams.test.mjs`, `node tests/generate.test.mjs`, `node tests/sheetRows.test.mjs`, `node tests/fontRegistry.test.mjs`, `node tests/roleFontOverrides.test.mjs`, `node tests/fontFamilyLimit.test.mjs`, `node tests/fontSelectionSchema.test.mjs`.
Expected: all pass except `generate.test.mjs`'s one known pre-existing failure (title-wrap assertion, line 70) — unrelated, do not fix.

- [ ] **Step 4: Commit**

```bash
git add scripts/verify-fonts.mjs tests/fontVerifyLogParsing.test.mjs
git commit -m "Add scripts/verify-fonts.mjs: per-font XeLaTeX compile + missing-glyph check"
```

---

## Task 3: Wire the log-parsing test into the npm test script

**Files:**
- Modify: `package.json:13`

- [ ] **Step 1: Update the test script**

Current (after the previous three phases):
```json
"test": "node tests/resolveParams.test.mjs && node tests/generate.test.mjs && node tests/sheetRows.test.mjs && node tests/fontRegistry.test.mjs && node tests/roleFontOverrides.test.mjs && node tests/fontFamilyLimit.test.mjs && node tests/fontSelectionSchema.test.mjs",
```
Change to:
```json
"test": "node tests/resolveParams.test.mjs && node tests/generate.test.mjs && node tests/sheetRows.test.mjs && node tests/fontRegistry.test.mjs && node tests/roleFontOverrides.test.mjs && node tests/fontFamilyLimit.test.mjs && node tests/fontSelectionSchema.test.mjs && node tests/fontVerifyLogParsing.test.mjs",
```

Do NOT add `scripts/verify-fonts.mjs`'s actual `main()` run (the 35-font XeLaTeX compile loop) to the automated test suite — it's slow (dozens of real compiles) and depends on XeLaTeX being installed, which CI/other machines may not have. It's meant to be run manually, same as `scripts/generate.mjs`.

- [ ] **Step 2: Confirm standalone**

Run: `node tests/fontVerifyLogParsing.test.mjs` → expect `4 passed`.

- [ ] **Step 3: Commit**

```bash
git add package.json
git commit -m "Wire fontVerifyLogParsing.test.mjs into the npm test script"
```

---

## Task 4: Actually run the verification script and commit the report

**Files:**
- Generated: `docs/font-verification-report.md`

- [ ] **Step 1: Run the script for real**

Run: `node scripts/verify-fonts.mjs` from `C:\Users\mjungpk\Desktop\Imprint(Cover)` (PowerShell). This will take a while — 35 real XeLaTeX compiles. Let it run to completion; it prints progress per font (`✓`, `⚠ 글자 누락 N건`, or `✗ reason`) as it goes.

- [ ] **Step 2: Read the generated report**

Read `docs/font-verification-report.md`. Look specifically for:
- Any font with `✗` (compile failure) — note the `reason` column.
- Any font with a non-`-` entry in the "글자 누락" column — this means that font is missing glyphs needed for its test title and should NOT be trusted for that script without further investigation (report this to the user, don't silently accept it).

- [ ] **Step 3: Clean up the generated test output folders**

The script creates 35 folders under `outputs/run_fontverify_*/`. These are large (each has a compiled PDF) and not meant to be committed. Remove them:
```powershell
Get-ChildItem 'C:\Users\mjungpk\Desktop\Imprint(Cover)\outputs' -Directory -Filter 'run_fontverify_*' | Remove-Item -Recurse -Force
```
Confirm they're gone: `Get-ChildItem 'C:\Users\mjungpk\Desktop\Imprint(Cover)\outputs' -Directory -Filter 'run_fontverify_*'` should return nothing.

- [ ] **Step 4: Commit the report**

```bash
git add docs/font-verification-report.md
git commit -m "Add font verification report: 35-font XeLaTeX compile + glyph check results"
```

- [ ] **Step 5: Report findings to the user**

Summarize in plain language (per this project's established preference for simple, non-technical explanations): how many fonts compiled cleanly, list any that failed or had missing glyphs by name, and what that means in practice (e.g., "이 폰트는 표지에서 이 글자가 안 나올 수 있습니다").

---

## Self-Review Notes

- **Spec coverage:** One compile per font (Task 2's `buildMinimalDesign`, script-appropriate test title), compile success + missing-glyph detection (Task 2's `findMissingGlyphs` + `compile()` reuse), no AI calls anywhere in this feature, results written to `docs/font-verification-report.md` (Task 2's `main()`), the actual real run + report review (Task 4) — every requirement in the design doc is covered.
- **Scope boundary respected:** The 35-compile loop stays OUT of the automated `npm test` suite (too slow, environment-dependent) — only the pure `findMissingGlyphs` parsing logic is unit-tested and wired into `npm test`, exactly as the design doc specifies.
- **Cleanup considered:** Task 4 explicitly removes the 35 generated `outputs/run_fontverify_*/` folders after reading the report, so this verification run doesn't leave large generated artifacts sitting in the repo tree (consistent with how `.gitignore` already treats `outputs/` per this project's existing conventions).
