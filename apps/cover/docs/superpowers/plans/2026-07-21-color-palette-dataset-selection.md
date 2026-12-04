# Color Palette Dataset Selection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reverse the 2026-07-02 hardcoded black-on-white decision using the user's uploaded `book_genre_ab_color_pairs.xlsx` (20 genres × 20 A/B color pairs = 400 rows, verified real data) as the *only* source of background/text hex values. AI outputs qualitative signals only (genre, themes, emotions, moods, brightness direction); a new pure `pickBestColorSet()` deterministically scores the 20 in-genre sets and picks one, optionally swapping which color is background vs text for brightness fit. Colors can never be invented.

**Architecture:** `scripts/build-color-palette-data.mjs` converts the already-extracted xlsx XML (the xlsx was manually unzipped during brainstorming to `outputs/_xlsx_extract/`) into `src/core/colorPaletteData.json` (400 objects). `src/core/colorPaletteRegistry.js` exposes `GENRES` (20 genre strings derived from the data), `getSetsForGenre(genre)`, and `pickBestColorSet(genre, analysis)` — a pure, keyword-overlap scoring function with no AI calls. `server/llm.mjs` gets a rewritten `selectCoverColors({ info, titleFont })` with a small schema (`primary_genre` restricted to the real 20 genres via enum, plus themes/emotions/moods/brightness_direction/reason — no hex fields at all). `server/index.mjs`'s `buildAiDesign` sets `design.color_analysis` from that call. `resolveParams.js`'s `resolveBlocksLayout` reads `aiDesign.color_analysis` and calls `pickBestColorSet()`; if `color_analysis` is missing or the genre isn't recognized, it falls back to `#FFFFFF`/`#000000` exactly as before 2026-07-21.

This plan **replaces uncommitted, in-progress work**: `src/core/resolveParams.js` currently has an uncommitted edit (a prior, now-superseded design) that added `hexToRgb`/`relativeLuminance`/`contrastRatio`/`ensureContrast` functions and a `color_selection`-based wiring that let AI invent arbitrary hex values. This plan removes that code and replaces it with the dataset-driven approach. `tests/colorContrast.test.mjs` (untracked, testing the old `ensureContrast`) will be deleted and replaced with tests for the new registry.

**Tech Stack:** Plain ESM JS (Node 24, supports `import ... with { type: 'json' }`), `@anthropic-ai/sdk`, this repo's plain-node test convention. No real Anthropic API calls in tests.

---

## File Structure

- **Create:** `scripts/build-color-palette-data.mjs` — one-time conversion script (xlsx XML → JSON), reads from an already-extracted xlsx directory (Node has no built-in zip reader, so extraction is a separate manual step, same as done during brainstorming).
- **Create:** `src/core/colorPaletteData.json` — generated 400-entry array (committed, not regenerated at runtime).
- **Create:** `src/core/colorPaletteRegistry.js` — `GENRES`, `getSetsForGenre`, `pickBestColorSet`.
- **Modify:** `src/core/resolveParams.js` — remove the old `hexToRgb`/`relativeLuminance`/`contrastRatio`/`ensureContrast`/`HEX_COLOR_RE` block and the `color_selection`-based wiring in `resolveBlocksLayout`; add `pickBestColorSet` import and `color_analysis`-based wiring.
- **Delete:** `tests/colorContrast.test.mjs` (tests the removed `ensureContrast`, replaced by Task 3's registry tests).
- **Modify:** `server/llm.mjs` — rewrite `selectCoverColors`/`COLOR_SELECTION_SCHEMA` (or add if not already present — check current file state first, since prior in-progress work may have touched it) to the new small, hex-free schema.
- **Modify:** `server/llm-mock.mjs` — mock `selectCoverColors` returning the new (hex-free) shape.
- **Modify:** `server/index.mjs` — `buildAiDesign` sets `design.color_analysis` instead of `design.color_selection`.
- **Create:** `tests/colorPaletteData.test.mjs`, `tests/colorPaletteRegistry.test.mjs`, `tests/colorAnalysisResolve.test.mjs`, `tests/colorAnalysisSchema.test.mjs`.
- **Modify:** `package.json:13` — wire in the new test files (and make sure any old `colorContrast`/`colorSelectionResolve`/`colorSelectionSchema` entries from the superseded plan are NOT present — check current state first).

---

## Task 1: Convert the xlsx data to `colorPaletteData.json`

**Files:**
- Create: `C:\Users\mjungpk\Desktop\Imprint(Cover)\scripts\build-color-palette-data.mjs`
- Create (generated): `C:\Users\mjungpk\Desktop\Imprint(Cover)\src\core\colorPaletteData.json`
- Test: `C:\Users\mjungpk\Desktop\Imprint(Cover)\tests\colorPaletteData.test.mjs`

- [ ] **Step 1: Confirm the extracted xlsx directory exists**

The xlsx was already unzipped during brainstorming to `C:\Users\mjungpk\Desktop\Imprint(Cover)\outputs\_xlsx_extract\`. Confirm it's still there:
```powershell
Test-Path 'C:\Users\mjungpk\Desktop\Imprint(Cover)\outputs\_xlsx_extract\xl\worksheets\sheet1.xml'
```
Expected: `True`. If `False` (folder was cleaned up), re-extract from the original upload:
```powershell
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::ExtractToDirectory(
  'C:\Users\mjungpk\Desktop\Imprint(Cover)\outputs\run_20260720_180708\book_genre_ab_color_pairs.xlsx',
  'C:\Users\mjungpk\Desktop\Imprint(Cover)\outputs\_xlsx_extract'
)
```

- [ ] **Step 2: Write the conversion script**

```js
// =====================================================================
// Imprint(Cover) — 색상 팔레트 데이터셋 변환 (2026-07-21, 1회성 스크립트)
// book_genre_ab_color_pairs.xlsx(20장르×20배색=400행)를 압축 해제한 폴더에서
// xl/worksheets/sheet1.xml("AB 배색 400" 시트)을 읽어 src/core/colorPaletteData.json으로
// 변환한다. Node에 내장 zip 리더가 없어 xlsx 자체는 미리 압축 해제해야 한다
// (System.IO.Compression.ZipFile 등으로).
//
// 사용: node scripts/build-color-palette-data.mjs <압축해제된 폴더 경로>
// =====================================================================
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function parseSharedStrings(xml) {
  const strings = []
  const siRe = /<x:si>([\s\S]*?)<\/x:si>/g
  let m
  while ((m = siRe.exec(xml))) {
    const texts = [...m[1].matchAll(/<x:t[^>]*>([\s\S]*?)<\/x:t>/g)].map((x) => x[1])
    strings.push(texts.join(''))
  }
  return strings
}

function decodeXmlEntities(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
}

function colLetterToIndex(letter) {
  let idx = 0
  for (const ch of letter) idx = idx * 26 + (ch.charCodeAt(0) - 64)
  return idx - 1
}

function parseSheet(xml, sharedStrings) {
  const rows = []
  const rowRe = /<x:row[^>]*r="(\d+)"[^>]*>([\s\S]*?)<\/x:row>/g
  let rm
  while ((rm = rowRe.exec(xml))) {
    const rowXml = rm[2]
    const cellRe = /<x:c[^>]*r="([A-Z]+)\d+"[^>]*?(?:\st="([^"]+)")?[^>]*>(?:<x:v>([\s\S]*?)<\/x:v>|<x:is>([\s\S]*?)<\/x:is>)?<\/x:c>/g
    let cm
    const cells = {}
    while ((cm = cellRe.exec(rowXml))) {
      const colLetter = cm[1]
      const type = cm[2]
      const v = cm[3]
      const isBlock = cm[4]
      let val = null
      if (isBlock) val = [...isBlock.matchAll(/<x:t[^>]*>([\s\S]*?)<\/x:t>/g)].map((x) => x[1]).join('')
      else if (v !== undefined) val = type === 's' ? sharedStrings[parseInt(v, 10)] : v
      if (val != null) cells[colLetterToIndex(colLetter)] = decodeXmlEntities(val)
    }
    rows.push(cells)
  }
  return rows
}

const COLUMN_MAP = {
  0: 'genre', 1: 'set_number', 2: 'set_name', 3: 'genre_mood', 4: 'set_mood',
  5: 'a_color_name', 6: 'a_pantone_ref', 7: 'a_hex',
  10: 'b_color_name', 11: 'b_pantone_ref', 12: 'b_hex',
  15: 'contrast_ratio', 16: 'readability', 17: 'description', 18: 'recommended_use', 19: 'caution_note',
}

function main() {
  const extractedDir = process.argv[2]
  if (!extractedDir) {
    console.error('사용법: node scripts/build-color-palette-data.mjs <xlsx를 압축 해제한 폴더 경로>')
    process.exit(1)
  }
  const sharedStrings = parseSharedStrings(readFileSync(resolve(extractedDir, 'xl/sharedStrings.xml'), 'utf8'))
  const sheetXml = readFileSync(resolve(extractedDir, 'xl/worksheets/sheet1.xml'), 'utf8')
  const rows = parseSheet(sheetXml, sharedStrings)

  const data = rows.slice(1)
    .map((cells) => {
      const entry = {}
      for (const [col, key] of Object.entries(COLUMN_MAP)) entry[key] = cells[col] ?? ''
      entry.set_number = parseInt(entry.set_number, 10)
      entry.contrast_ratio = parseFloat(entry.contrast_ratio)
      return entry
    })
    .filter((e) => e.genre)

  writeFileSync(resolve(ROOT, 'src', 'core', 'colorPaletteData.json'), `${JSON.stringify(data, null, 2)}\n`, 'utf8')
  console.log(`${data.length}개 배색 세트 → src/core/colorPaletteData.json`)
}

main()
```

- [ ] **Step 3: Run the conversion**

```powershell
node scripts/build-color-palette-data.mjs 'C:\Users\mjungpk\Desktop\Imprint(Cover)\outputs\_xlsx_extract'
```
Expected: `400개 배색 세트 → src/core/colorPaletteData.json`

- [ ] **Step 4: Write and run the data integrity test**

Create `C:\Users\mjungpk\Desktop\Imprint(Cover)\tests\colorPaletteData.test.mjs`:

```js
// colorPaletteData.json 무결성 검증 (node tests/colorPaletteData.test.mjs)
import assert from 'node:assert'
import COLOR_PALETTE_DATA from '../src/core/colorPaletteData.json' with { type: 'json' }

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

const HEX_RE = /^#[0-9A-Fa-f]{6}$/

t('정확히 400개 항목이 있다', () => {
  assert.equal(COLOR_PALETTE_DATA.length, 400)
})

t('장르는 정확히 20개, 장르당 20개씩이다', () => {
  const byGenre = {}
  for (const e of COLOR_PALETTE_DATA) byGenre[e.genre] = (byGenre[e.genre] || 0) + 1
  const genres = Object.keys(byGenre)
  assert.equal(genres.length, 20)
  for (const g of genres) assert.equal(byGenre[g], 20, `${g}는 ${byGenre[g]}개`)
})

t('모든 항목에 유효한 hex 2개, 대비율, 세트명이 있다', () => {
  for (const e of COLOR_PALETTE_DATA) {
    assert.ok(HEX_RE.test(e.a_hex), `${e.set_name}의 a_hex 형식 오류: ${e.a_hex}`)
    assert.ok(HEX_RE.test(e.b_hex), `${e.set_name}의 b_hex 형식 오류: ${e.b_hex}`)
    assert.ok(Number.isFinite(e.contrast_ratio) && e.contrast_ratio > 0, `${e.set_name}의 대비율 이상: ${e.contrast_ratio}`)
    assert.ok(e.set_name && e.set_name.length > 0)
  }
})

console.log(`\n${pass} passed`)
```

Run: `node tests/colorPaletteData.test.mjs`
Expected: `3 passed`.

- [ ] **Step 5: Commit**

```bash
git add scripts/build-color-palette-data.mjs src/core/colorPaletteData.json tests/colorPaletteData.test.mjs
git commit -m "Add color palette dataset: 400 genre-matched A/B color pairs from uploaded xlsx"
```

---

## Task 2: Write failing tests, then implement `colorPaletteRegistry.js`

**Files:**
- Test: `C:\Users\mjungpk\Desktop\Imprint(Cover)\tests\colorPaletteRegistry.test.mjs` (create)
- Create: `C:\Users\mjungpk\Desktop\Imprint(Cover)\src\core\colorPaletteRegistry.js`

- [ ] **Step 1: Write the failing test file**

```js
// colorPaletteRegistry의 GENRES/getSetsForGenre/pickBestColorSet 검증
// (node tests/colorPaletteRegistry.test.mjs)
import assert from 'node:assert'
import { GENRES, getSetsForGenre, pickBestColorSet } from '../src/core/colorPaletteRegistry.js'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

t('GENRES는 정확히 20개다', () => {
  assert.equal(GENRES.length, 20)
  assert.ok(GENRES.includes('문학소설'))
  assert.ok(GENRES.includes('시집'))
})

t('getSetsForGenre는 해당 장르의 20개 세트만 반환한다', () => {
  const sets = getSetsForGenre('시집')
  assert.equal(sets.length, 20)
  assert.ok(sets.every((s) => s.genre === '시집'))
})

t('인식하지 못하는 장르는 null을 반환한다', () => {
  const result = pickBestColorSet('없는장르', { core_themes: ['x'] })
  assert.equal(result, null)
})

t('분위기 단어가 겹치는 세트를 고른다(무작위 아님, 결정론적)', () => {
  const analysis = { core_themes: ['상실'], core_emotions: [], desired_moods: ['저채도', '몰입'], avoid_moods: [] }
  const result = pickBestColorSet('문학소설', analysis)
  assert.equal(result.genre, '문학소설')
  assert.equal(result.set_name, '문학소설 02 - 저채도 몰입')
})

t('결과의 background/text hex는 항상 그 세트의 A/B hex 중 하나다(새 색 없음)', () => {
  const result = pickBestColorSet('시집', { desired_moods: ['서정적'] })
  const sets = getSetsForGenre('시집')
  const matched = sets.find((s) => s.set_number === result.set_number)
  assert.ok([matched.a_hex, matched.b_hex].includes(result.background.hex))
  assert.ok([matched.a_hex, matched.b_hex].includes(result.text.hex))
  assert.notEqual(result.background.hex, result.text.hex)
})

t('brightness_direction이 dark면 두 색 중 더 어두운 쪽이 배경이 된다', () => {
  const result = pickBestColorSet('문학소설', { desired_moods: ['차가운', '긴장'], brightness_direction: 'dark' })
  // #34383C(차콜) vs #F8F7F2(페이퍼 화이트) 조합(문학소설 04)이 뽑힐 가능성이 높음 —
  // 어느 세트가 뽑히든 dark 방향이면 background가 text보다 항상 어두워야 한다.
  const hexToLum = (hex) => {
    const m = /^#([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})$/.exec(hex)
    const [r, g, b] = [m[1], m[2], m[3]].map((x) => parseInt(x, 16))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b // 근사치 비교면 충분(정확한 WCAG 공식 아니어도 대소 비교엔 무방)
  }
  assert.ok(hexToLum(result.background.hex) <= hexToLum(result.text.hex))
})

t('avoid_moods와 겹치는 세트는 점수가 깎여 덜 선택된다', () => {
  // '실험적인'을 원하면서 그 단어를 피하고 싶다고 하면 자기모순적 입력이지만,
  // 최소한 오류 없이 결정론적으로 하나를 반환하는지만 확인한다(회귀 방지용 스모크 테스트).
  const result = pickBestColorSet('예술/디자인', { desired_moods: ['실험적인'], avoid_moods: ['실험적인'] })
  assert.ok(result.set_name)
})

console.log(`\n${pass} passed`)
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tests/colorPaletteRegistry.test.mjs`
Expected: FAIL — `src/core/colorPaletteRegistry.js` doesn't exist yet.

- [ ] **Step 3: Implement `colorPaletteRegistry.js`**

```js
// =====================================================================
// Imprint(Cover) — 색상 팔레트 레지스트리(2026-07-21~)
// book_genre_ab_color_pairs.xlsx에서 변환한 colorPaletteData.json(400개 배색)을
// 읽어, AI의 정성적 판단(장르/주제/감정/분위기)을 받아 코드가 결정론적으로
// 배색 하나를 고른다(pickBestColorSet). 새 색을 만들지 않는다 — 항상 데이터셋의
// A/B hex 중 하나(또는 역할만 반전)를 그대로 반환한다.
// =====================================================================
import COLOR_PALETTE_DATA from './colorPaletteData.json' with { type: 'json' }

export { COLOR_PALETTE_DATA }

export const GENRES = [...new Set(COLOR_PALETTE_DATA.map((s) => s.genre))]

export function getSetsForGenre(genre) {
  return COLOR_PALETTE_DATA.filter((s) => s.genre === genre)
}

function hexToRgb(hex) {
  const m = /^#([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})$/.exec(hex)
  if (!m) return null
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) }
}

function srgbToLinear(c) {
  const cs = c / 255
  return cs <= 0.03928 ? cs / 12.92 : Math.pow((cs + 0.055) / 1.055, 2.4)
}

function relativeLuminance({ r, g, b }) {
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b)
}

function normalizeTokens(strOrArr) {
  const text = Array.isArray(strOrArr) ? strOrArr.join(' ') : String(strOrArr || '')
  return text.toLowerCase().split(/[\s,·・/]+/).filter(Boolean)
}

// 장르 분위기+세트 분위기+배색 설명 텍스트를 토큰화해 AI가 준 주제/감정/원하는 분위기와
// 겹치면 가점, 피하고 싶은 분위기와 겹치면 감점한다. 대비율이 높을수록 소폭 가점(상한을
// 둬 대비율만으로 항상 1등이 되지 않게 함). 무작위 요소 없음 — 항상 결정론적.
function scoreSet(set, analysis) {
  const wanted = new Set([
    ...normalizeTokens(analysis.core_themes),
    ...normalizeTokens(analysis.core_emotions),
    ...normalizeTokens(analysis.desired_moods),
  ])
  const avoid = new Set(normalizeTokens(analysis.avoid_moods))
  const setTokens = normalizeTokens(`${set.genre_mood} ${set.set_mood} ${set.description}`)
  let score = 0
  for (const tok of setTokens) {
    if (wanted.has(tok)) score += 3
    if (avoid.has(tok)) score -= 5
  }
  score += Math.min(3, (Number(set.contrast_ratio) || 0) / 3)
  return score
}

export function pickBestColorSet(genre, analysis = {}) {
  const sets = getSetsForGenre(genre)
  if (!sets.length) return null

  let best = sets[0]
  let bestScore = -Infinity
  for (const set of sets) {
    const score = scoreSet(set, analysis)
    if (score > bestScore) { bestScore = score; best = set }
  }

  const aRgb = hexToRgb(best.a_hex)
  const bRgb = hexToRgb(best.b_hex)
  const aLum = aRgb ? relativeLuminance(aRgb) : 0
  const bLum = bRgb ? relativeLuminance(bRgb) : 0
  const aEntry = { source_role: 'A', hex: best.a_hex, color_name: best.a_color_name, pantone_reference: best.a_pantone_ref }
  const bEntry = { source_role: 'B', hex: best.b_hex, color_name: best.b_color_name, pantone_reference: best.b_pantone_ref }

  let background = aEntry
  let text = bEntry
  if (analysis.brightness_direction === 'dark') {
    background = aLum <= bLum ? aEntry : bEntry
    text = aLum <= bLum ? bEntry : aEntry
  } else if (analysis.brightness_direction === 'light') {
    background = aLum >= bLum ? aEntry : bEntry
    text = aLum >= bLum ? bEntry : aEntry
  }

  return {
    genre: best.genre,
    set_number: best.set_number,
    set_name: best.set_name,
    set_mood: best.set_mood,
    background,
    text,
    contrast_ratio: Number(best.contrast_ratio) || 0,
    readability: best.readability,
    score: bestScore,
  }
}
```

- [ ] **Step 4: Run the test**

Run: `node tests/colorPaletteRegistry.test.mjs`
Expected: `7 passed`. If the "저채도 몰입" test (or any specific-set assertion) fails because the real data scores a different set highest, read the actual `getSetsForGenre('문학소설')` entries and their `description`/`set_mood` text to understand why, and adjust the test's expected `set_name` to match reality — do not change the scoring algorithm to force a specific answer; verify against real data first (this project's established convention — see the font work's insistence on verifying against real generated output before trusting design assumptions).

- [ ] **Step 5: Commit**

```bash
git add src/core/colorPaletteRegistry.js tests/colorPaletteRegistry.test.mjs
git commit -m "Add colorPaletteRegistry: deterministic pickBestColorSet() over the 400-set dataset"
```

---

## Task 3: Replace the old free-hex color code in `resolveParams.js`

**Files:**
- Modify: `src/core/resolveParams.js`
- Delete: `tests/colorContrast.test.mjs`
- Create: `tests/colorAnalysisResolve.test.mjs`

- [ ] **Step 1: Read the current (uncommitted) state of `resolveParams.js`**

Read the file and locate two things:
1. The top-level block (added by prior in-progress work, currently uncommitted) that exports `hexToRgb`, `relativeLuminance`, `contrastRatio`, `ensureContrast`, and defines `const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/` — this whole block should be REMOVED (not needed anymore; `colorPaletteRegistry.js` from Task 2 has its own private copies of the luminance math).
2. Inside `resolveBlocksLayout`, the color block that currently reads:
```js
  // 배경색/글자색(2026-07-20~) — 2026-07-02엔 항상 흰/검정으로 고정했으나(사용자 요청),
  // 이번에 그 결정을 되돌린다(사용자 재확인 완료). aiDesign.color_selection(AI가 책 내용
  // 분석 기반으로 고른 배경/글자 hex)이 유효하면 그걸 쓰고, 명도 대비가 부족하면
  // ensureContrast()가 글자색 밝기만 조정해 살린다. 값이 없거나 형식이 어긋나면
  // 기존처럼 흰/검정으로 안전하게 폴백한다.
  const colorSelection = aiDesign.color_selection
  const requestedBg = colorSelection?.background_hex
  const requestedText = colorSelection?.text_hex
  let paper_color_hex = '#FFFFFF'
  let text_color_hex = '#000000'
  if (HEX_COLOR_RE.test(requestedBg) && HEX_COLOR_RE.test(requestedText)) {
    const fixed = ensureContrast(requestedBg, requestedText)
    paper_color_hex = fixed.background_hex
    text_color_hex = fixed.text_hex
  }
  // 모든 텍스트가 동일한 글자색을 쓴다(제목/부제/저자/출판사 구분 없음) — 저자 전용 색 없음.
  const author_color_hex = text_color_hex
```
This also needs replacing.

(If the file does NOT currently contain this exact code — e.g. it was reverted somehow — skip removal and go straight to Step 3's addition; the important outcome is that the final file has no `ensureContrast`/`color_selection` and does have `color_analysis`/`pickBestColorSet`.)

- [ ] **Step 2: Remove the old utility function block**

Delete the entire block containing `hexToRgb`, `srgbToLinear`, `relativeLuminance`, `contrastRatio`, `rgbToHsl`, `hue2rgb`, `hslToHex`, `ensureContrast`, and `const HEX_COLOR_RE = ...` (these were all added together in the prior in-progress work — remove all of them as one unit, they have no other callers).

- [ ] **Step 3: Add the `pickBestColorSet` import**

Add near the top of the file, alongside other imports (e.g. near the `import { FONT_CHOICES_EN, ... } from './fontRegistry.js'` line):
```js
import { pickBestColorSet } from './colorPaletteRegistry.js'
```

- [ ] **Step 4: Replace the `resolveBlocksLayout` color block**

Replace the `color_selection`/`ensureContrast` block from Step 1 with:
```js
  // 배경색/글자색(2026-07-21~) — 2026-07-02엔 항상 흰/검정으로 고정했으나(사용자 요청),
  // 이번에 그 결정을 되돌린다(사용자 재확인 완료). 실제 색은 AI가 만들지 않고, 업로드된
  // 20장르×20배색 데이터셋(src/core/colorPaletteData.json)에서 pickBestColorSet()이
  // 코드로 결정론적으로 고른다 — aiDesign.color_analysis(AI의 장르/분위기 판단)가 없거나
  // 장르를 인식 못 하면 기존처럼 흰/검정으로 안전하게 폴백한다.
  const colorAnalysis = aiDesign.color_analysis
  let paper_color_hex = '#FFFFFF'
  let text_color_hex = '#000000'
  if (colorAnalysis?.primary_genre) {
    const picked = pickBestColorSet(colorAnalysis.primary_genre, colorAnalysis)
    if (picked) {
      paper_color_hex = picked.background.hex
      text_color_hex = picked.text.hex
    }
  }
  // 모든 텍스트가 동일한 글자색을 쓴다(제목/부제/저자/출판사 구분 없음) — 저자 전용 색 없음.
  const author_color_hex = text_color_hex
```

- [ ] **Step 5: Delete the obsolete test file**

```powershell
Remove-Item 'C:\Users\mjungpk\Desktop\Imprint(Cover)\tests\colorContrast.test.mjs'
```

- [ ] **Step 6: Write the `resolveBlocksLayout` integration test**

Create `C:\Users\mjungpk\Desktop\Imprint(Cover)\tests\colorAnalysisResolve.test.mjs`:

```js
// resolveBlocksLayout의 color_analysis 반영/폴백 검증 (node tests/colorAnalysisResolve.test.mjs)
import assert from 'node:assert'
import { resolveBlocksLayout } from '../src/core/resolveParams.js'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

const BASE = {
  width_mm: 148, height_mm: 210,
  margin_top: 16, margin_bottom: 18, margin_left: 16, margin_right: 16,
  grid_columns: 6, grid_rows: 8, baseline_grid: 13,
  font_class: 'sans', letter_spacing: 0,
  blocks: [
    { id: 'title_1', content_source: 'title', column_start: 1, column_span: 6, row_start: 1, row_span: 1, text_align: 'left', font_size_pt: 40, bold: true },
  ],
}

t('color_analysis가 없으면 흰 배경/검정 글자로 폴백한다', () => {
  const params = resolveBlocksLayout(BASE, { title: '제목' })
  assert.equal(params.paper_color_hex, '#FFFFFF')
  assert.equal(params.text_color_hex, '#000000')
  assert.equal(params.author_color_hex, '#000000')
})

t('color_analysis가 유효한 장르를 가리키면 데이터셋에서 실제 hex가 반영된다', () => {
  const design = { ...BASE, color_analysis: { primary_genre: '시집', desired_moods: ['서정적'] } }
  const params = resolveBlocksLayout(design, { title: '제목' })
  assert.notEqual(params.paper_color_hex, '#FFFFFF')
  assert.equal(params.author_color_hex, params.text_color_hex)
})

t('인식하지 못하는 장르면 흰/검정으로 폴백한다', () => {
  const design = { ...BASE, color_analysis: { primary_genre: '없는장르' } }
  const params = resolveBlocksLayout(design, { title: '제목' })
  assert.equal(params.paper_color_hex, '#FFFFFF')
  assert.equal(params.text_color_hex, '#000000')
})

console.log(`\n${pass} passed`)
```

Run: `node tests/colorAnalysisResolve.test.mjs`
Expected: `3 passed`.

- [ ] **Step 7: Run the broader suite for regressions**

Run individually: `node tests/resolveParams.test.mjs`, `node tests/generate.test.mjs`, `node tests/sheetRows.test.mjs`, `node tests/fontRegistry.test.mjs`, `node tests/roleFontOverrides.test.mjs`, `node tests/fontFamilyLimit.test.mjs`, `node tests/fontSelectionSchema.test.mjs`, `node tests/fontVerifyLogParsing.test.mjs`, `node tests/customBlockRoleReconciliation.test.mjs`, `node tests/colorPaletteData.test.mjs`, `node tests/colorPaletteRegistry.test.mjs`.
Expected: all pass except `generate.test.mjs`'s one known pre-existing failure (title-wrap assertion, line 70) — unrelated, do not fix.

- [ ] **Step 8: Commit**

```bash
git add src/core/resolveParams.js tests/colorAnalysisResolve.test.mjs
git rm tests/colorContrast.test.mjs
git commit -m "Wire color_analysis + pickBestColorSet into resolveBlocksLayout, remove old free-hex color code"
```

---

## Task 4: Rewrite `selectCoverColors` in `server/llm.mjs` with the new hex-free schema

**Files:**
- Test: `C:\Users\mjungpk\Desktop\Imprint(Cover)\tests\colorAnalysisSchema.test.mjs` (create)
- Modify: `server/llm.mjs`

- [ ] **Step 1: Write the failing schema test**

```js
// AI 색상 분석 스키마 검증 (node tests/colorAnalysisSchema.test.mjs) — 실제 API 호출 없음.
import assert from 'node:assert'
import { COLOR_ANALYSIS_SCHEMA } from '../server/llm.mjs'
import { GENRES } from '../src/core/colorPaletteRegistry.js'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

t('primary_genre enum은 실제 20개 장르와 정확히 일치한다(순서 무관)', () => {
  assert.deepEqual([...COLOR_ANALYSIS_SCHEMA.properties.primary_genre.enum].sort(), [...GENRES].sort())
})

t('필수 필드에 hex 관련 필드가 전혀 없다(AI가 색을 만들지 않음)', () => {
  const props = Object.keys(COLOR_ANALYSIS_SCHEMA.properties)
  assert.ok(!props.some((p) => /hex|rgb|cmyk|pantone/i.test(p)))
})

t('brightness_direction은 light/medium/dark만 허용한다', () => {
  assert.deepEqual(COLOR_ANALYSIS_SCHEMA.properties.brightness_direction.enum, ['light', 'medium', 'dark'])
})

t('primary_genre/core_themes/core_emotions/desired_moods/avoid_moods/brightness_direction/reason을 모두 요구한다', () => {
  assert.deepEqual(
    [...COLOR_ANALYSIS_SCHEMA.required].sort(),
    ['avoid_moods', 'brightness_direction', 'core_emotions', 'core_themes', 'desired_moods', 'primary_genre', 'reason'],
  )
})

console.log(`\n${pass} passed`)
```

Run: `node tests/colorAnalysisSchema.test.mjs`
Expected: FAIL — `COLOR_ANALYSIS_SCHEMA` doesn't exist yet in `server/llm.mjs` (or, if the prior in-progress work already added an old `COLOR_SELECTION_SCHEMA` with hex fields, this new schema simply doesn't exist under this name yet — either way, expect an import/assertion failure).

- [ ] **Step 2: Read the current state of `server/llm.mjs`**

Read the full file. If a prior `selectCoverColors`/`COLOR_SELECTION_SCHEMA` (with `background_hex`/`text_hex` fields) already exists from in-progress work, remove it entirely — it's being replaced. If it doesn't exist, just add the new code fresh, following the same pattern as the existing `selectCoverFonts`/`FONT_SELECTION_SCHEMA` (which should remain untouched — do not modify font selection code in this task).

- [ ] **Step 3: Add the new `COLOR_ANALYSIS_SCHEMA` and `selectCoverColors`**

Add this (replacing any prior hex-based version) right after the existing `selectCoverFonts` function:

```js
// =====================================================================
// selectCoverColors — 레이아웃/서체와도 별개인 3차 호출로 책의 장르·주제·감정·
// 분위기만 분석한다(2026-07-21~). hex는 AI가 절대 만들지 않는다 — 실제 배색은
// resolveBlocksLayout의 pickBestColorSet()이 업로드된 400개 실제 배색 데이터셋
// (src/core/colorPaletteData.json)에서 코드로 결정론적으로 고른다.
// =====================================================================
import { GENRES } from '../src/core/colorPaletteRegistry.js'

export const COLOR_ANALYSIS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    primary_genre: { type: 'string', enum: GENRES },
    core_themes: { type: 'array', items: { type: 'string' } },
    core_emotions: { type: 'array', items: { type: 'string' } },
    desired_moods: { type: 'array', items: { type: 'string' } },
    avoid_moods: { type: 'array', items: { type: 'string' } },
    brightness_direction: { type: 'string', enum: ['light', 'medium', 'dark'] },
    reason: { type: 'string', description: '이 장르/분위기로 판단한 이유 2~3문장' },
  },
  required: ['primary_genre', 'core_themes', 'core_emotions', 'desired_moods', 'avoid_moods', 'brightness_direction', 'reason'],
}

export async function selectCoverColors({ info = {} }) {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY 없음')
  const model = process.env.ANTHROPIC_MODEL_LITE || 'claude-haiku-4-5'
  const client = new Anthropic({ apiKey })

  const system = [
    '당신은 편집 디자이너로서 책 표지의 배경색·글자색을 고르기 위한 사전 분석을 합니다.',
    '실제 색상 값(hex)은 직접 고르지 않습니다 — 대신 이 책에 가장 잘 맞는 장르 하나와',
    '핵심 주제·감정·원하는 분위기·피하고 싶은 분위기·전체적인 밝기 방향만 분석하세요.',
    '장르 이름만 보고 상투적으로 판단하지 말고, 책의 구체적인 설명·요약·의도를 먼저 읽으세요.',
    `가능한 장르(반드시 이 중 하나): ${GENRES.join(', ')}`,
  ].join('\n')

  const userPrompt = [
    `제목: ${info.title || '-'}`,
    `부제: ${info.subtitle || '-'}`,
    `저자: ${info.author || '-'}`,
    `출판사: ${info.publisher || '-'}`,
    info.description ? `설명: ${info.description}` : '',
    info.summary ? `요약: ${info.summary}` : '',
    info.intent ? `원하는 분위기: ${info.intent}` : '',
    info.avoid ? `피하고 싶은 방향: ${info.avoid}` : '',
    info.reference_style ? `참고 스타일: ${info.reference_style}` : '',
  ].filter(Boolean).join('\n')

  const resp = await client.messages.create({
    model,
    max_tokens: 1000,
    system,
    output_config: { format: { type: 'json_schema', schema: COLOR_ANALYSIS_SCHEMA } },
    messages: [{ role: 'user', content: userPrompt }],
  })

  const text = resp.content.find((b) => b.type === 'text')?.text || ''
  if (!text) throw new Error(`selectCoverColors: LLM 응답 비어있음 (stop_reason: ${resp.stop_reason})`)
  return JSON.parse(text)
}
```

Note: add the `import { GENRES } from '../src/core/colorPaletteRegistry.js'` line near the top of `server/llm.mjs` alongside the existing imports (don't duplicate if some form of it already exists from prior work — just make sure exactly one correct import line is present).

- [ ] **Step 4: Run the schema test**

Run: `node tests/colorAnalysisSchema.test.mjs`
Expected: `4 passed`.

- [ ] **Step 5: Run the broader suite for regressions**

Same list as Task 3 Step 7, plus `node tests/colorAnalysisSchema.test.mjs`. All green except the one known pre-existing `generate.test.mjs` failure.

- [ ] **Step 6: Commit**

```bash
git add server/llm.mjs tests/colorAnalysisSchema.test.mjs
git commit -m "Rewrite selectCoverColors: AI outputs genre/mood analysis only, never hex values"
```

---

## Task 5: Add the mock counterpart and wire into the server pipeline

**Files:**
- Modify: `server/llm-mock.mjs`
- Modify: `server/index.mjs`

- [ ] **Step 1: Update (or add) mock `selectCoverColors` in `server/llm-mock.mjs`**

Read the file first. If a prior hex-based mock `selectCoverColors` exists, replace it; otherwise add fresh:

```js
export async function selectCoverColors({ info = {} }) {
  return {
    primary_genre: '에세이',
    core_themes: ['목 응답'],
    core_emotions: ['목 응답'],
    desired_moods: ['절제된'],
    avoid_moods: [],
    brightness_direction: 'light',
    reason: '목 응답 — 절제된 분위기',
  }
}
```

- [ ] **Step 2: Update the wiring in `buildAiDesign` (`server/index.mjs`)**

Read `server/index.mjs`'s `buildAiDesign` first. If a prior color-selection try/catch block already exists (from in-progress work), it currently sets `design.color_selection = { background_hex, text_hex }` — replace its body. Find:
```js
    try {
      const { selectCoverColors } = await import(module)
      const colorSelection = await selectCoverColors({ info, titleFont: design.font_overrides?.title || null })
      design.color_selection = { background_hex: colorSelection.background_hex, text_hex: colorSelection.text_hex }
    } catch (colorErr) {
      console.warn('[imprint-cover] selectCoverColors 실패, 기본 흑백으로 진행:', String(colorErr.message || colorErr))
    }
```
(or, if this block doesn't exist yet, insert a new one in the same location — right after the `selectCoverFonts` try/catch block, before the final `return { aiDesign: design, ... }`)

Replace/insert with:
```js
    // 색상 분석(2026-07-21~)은 서체 선택과도 별개인 3차 호출이다 — 실패해도 표지 생성
    // 자체를 막지 않는다(color_analysis가 비면 resolveBlocksLayout이 이미 흰/검정으로
    // 안전하게 폴백하므로 자연히 동작).
    try {
      const { selectCoverColors } = await import(module)
      const colorAnalysis = await selectCoverColors({ info })
      design.color_analysis = colorAnalysis
    } catch (colorErr) {
      console.warn('[imprint-cover] selectCoverColors 실패, 기본 흑백으로 진행:', String(colorErr.message || colorErr))
    }
```

- [ ] **Step 3: Smoke-test the mock wiring**

```powershell
node -e "import('./server/llm-mock.mjs').then(async (m) => { const r = await m.selectCoverColors({ info: { title: 'test' } }); console.log(JSON.stringify(r)); })"
```
Expected output includes `"primary_genre":"에세이"` and no `hex` field anywhere.

```powershell
node -e "import('./server/index.mjs').then(() => console.log('server/index.mjs imported OK')).catch(e => { console.error('IMPORT FAILED:', e.message); process.exit(1) })"
```
Expected: `server/index.mjs imported OK`. (Importing starts the HTTP listener as a side effect — stop that process after confirming the OK output, it doesn't need to keep running.)

- [ ] **Step 4: Run the full non-network test suite once more**

Run every color-related test file individually plus the full pre-existing suite. All green except the one known pre-existing `generate.test.mjs` failure.

- [ ] **Step 5: Commit**

```bash
git add server/llm-mock.mjs server/index.mjs
git commit -m "Wire dataset-driven selectCoverColors into buildAiDesign with mock counterpart"
```

---

## Task 6: Wire the new tests into the npm test script

**Files:**
- Modify: `package.json:13`

- [ ] **Step 1: Read the current `"test"` script**

Read `package.json`. Note that any `colorContrast`/`colorSelectionResolve`/`colorSelectionSchema` entries from the superseded 2026-07-20 plan must NOT be present (those files were deleted/renamed in this plan) — if they are present, remove them from the script string.

- [ ] **Step 2: Update the test script**

Set the `"test"` script to (adjust only the color-related tail, keep everything before it exactly as currently written):
```json
"test": "node tests/resolveParams.test.mjs && node tests/generate.test.mjs && node tests/sheetRows.test.mjs && node tests/fontRegistry.test.mjs && node tests/roleFontOverrides.test.mjs && node tests/fontFamilyLimit.test.mjs && node tests/fontSelectionSchema.test.mjs && node tests/fontVerifyLogParsing.test.mjs && node tests/customBlockRoleReconciliation.test.mjs && node tests/colorPaletteData.test.mjs && node tests/colorPaletteRegistry.test.mjs && node tests/colorAnalysisResolve.test.mjs && node tests/colorAnalysisSchema.test.mjs",
```

- [ ] **Step 3: Confirm each new file standalone**

Run: `node tests/colorPaletteData.test.mjs` → `3 passed`.
Run: `node tests/colorPaletteRegistry.test.mjs` → `7 passed`.
Run: `node tests/colorAnalysisResolve.test.mjs` → `3 passed`.
Run: `node tests/colorAnalysisSchema.test.mjs` → `4 passed`.

- [ ] **Step 4: Commit**

```bash
git add package.json
git commit -m "Wire color palette dataset tests into the npm test script"
```

---

## Self-Review Notes

- **Spec coverage:** Real xlsx data converted and committed as JSON (Task 1), deterministic code-side scoring with no AI-invented colors (Task 2), old free-hex code fully removed (Task 3), AI schema contains zero hex/rgb/cmyk/pantone fields (Task 4's schema test explicitly checks this), background/text role swap for brightness fit (Task 2's `pickBestColorSet`), failure-safe server wiring (Task 5) — every requirement in the 2026-07-21 design doc maps to a task. Cross-genre/cross-row recombination is explicitly out of scope (user-confirmed) and not implemented anywhere in this plan.
- **Supersession handled explicitly:** Task 3 and Task 4 both include a "read current state first, remove prior in-progress code" step, since the 2026-07-20 plan's `ensureContrast`/`color_selection` code was partially applied to the working tree (uncommitted) before this pivot — the plan does not assume a clean starting point.
- **No real API calls in tests:** `colorAnalysisSchema.test.mjs` only inspects the exported schema object against `GENRES`; `colorPaletteRegistry.test.mjs` and `colorPaletteData.test.mjs` only exercise pure functions/data. Consistent with the project's rule against burning real Claude API credits in verification.
- **Type/name consistency checked:** `color_analysis` (not `color_selection`) is the field name used consistently from `server/llm.mjs`'s return value → `server/index.mjs`'s `design.color_analysis` → `resolveParams.js`'s `aiDesign.color_analysis` → `pickBestColorSet(colorAnalysis.primary_genre, colorAnalysis)`. `GENRES`/`getSetsForGenre`/`pickBestColorSet` names match between `colorPaletteRegistry.js` (Task 2) and every later consumer (Tasks 3, 4).
