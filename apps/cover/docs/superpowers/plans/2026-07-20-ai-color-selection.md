# AI Background/Text Color Selection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reverse the 2026-07-02 hardcoded "always white background, black text" decision. Add a 3rd, separate LLM call (`selectCoverColors`) that picks one background hex and one text hex based on book content/mood/the already-selected title font, wire it into the server pipeline, and enforce WCAG 4.5:1 contrast in code by nudging only the text color's lightness (hue/saturation preserved) — never adding a 3rd color.

**Architecture:** `resolveBlocksLayout` (in `resolveParams.js`) reads `aiDesign.color_selection = { background_hex, text_hex }`; if both are valid 6-digit hex strings, it runs them through a new pure function `ensureContrast(backgroundHex, textHex)` (WCAG relative-luminance contrast ratio, HSL lightness-only adjustment) and uses the result for `paper_color_hex`/`text_color_hex`/`author_color_hex` (author always equals text — single text color everywhere, per spec). If `color_selection` is missing or malformed, it falls back to the existing `#FFFFFF`/`#000000` exactly as before. `server/llm.mjs` gets a new `selectCoverColors({ info, titleFont })` using a small, separate JSON schema (mirroring the pattern already established for `selectCoverFonts`), called from `server/index.mjs`'s `buildAiDesign` right after font selection. Any failure is caught and logged — `design.color_selection` simply stays unset, and the existing fallback handles it. The `.sty` template's color plumbing (`\definecolor{CoverPaper}`, `\definecolor{CoverText}`, `\pagecolor`, `\color`) already exists and needs no changes — this plan only supplies real values instead of hardcoded ones.

**Tech Stack:** Plain ESM JS, `@anthropic-ai/sdk`, this repo's plain-node test convention (`node:assert` + local `t()` helper). No real Anthropic API calls in tests, per project convention — verify prompt/schema construction and the pure contrast-adjustment math without hitting the network.

---

## File Structure

- **Modify:** `src/core/resolveParams.js` — add exported color utility functions (`hexToRgb`, `relativeLuminance`, `contrastRatio`, `ensureContrast`); replace the hardcoded `paper_color_hex`/`text_color_hex`/`author_color_hex` block in `resolveBlocksLayout` with logic that reads `aiDesign.color_selection`.
- **Modify:** `server/llm.mjs` — add `selectCoverColors({ info, titleFont })` (real API call) and exported `COLOR_SELECTION_SCHEMA`.
- **Modify:** `server/llm-mock.mjs` — add a mock `selectCoverColors` counterpart.
- **Modify:** `server/index.mjs` — in `buildAiDesign`, call `selectCoverColors` after font selection and merge its result into `design.color_selection`.
- **Create:** `tests/colorContrast.test.mjs` — unit tests for the pure contrast/adjustment functions.
- **Create:** `tests/colorSelectionResolve.test.mjs` — tests for `resolveBlocksLayout`'s color-selection/fallback behavior.
- **Create:** `tests/colorSelectionSchema.test.mjs` — static schema checks (no network call).
- **Modify:** `package.json:13` — add the three new test files to `"test"`.

---

## Task 1: Write the failing tests for the contrast utility functions

**Files:**
- Test: `C:\Users\mjungpk\Desktop\Imprint(Cover)\tests\colorContrast.test.mjs` (create)

- [ ] **Step 1: Write the test file**

```js
// 배경색/글자색 대비 계산·보정 검증 (node tests/colorContrast.test.mjs)
import assert from 'node:assert'
import { ensureContrast, contrastRatio } from '../src/core/resolveParams.js'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

t('대비가 충분하면(흰 배경/검정 글자) 손대지 않는다', () => {
  const result = ensureContrast('#FFFFFF', '#000000')
  assert.equal(result.background_hex, '#FFFFFF')
  assert.equal(result.text_hex, '#000000')
  assert.equal(result.adjusted, false)
})

t('대비가 부족하면(비슷한 회색 배경+글자) 배경은 그대로 두고 글자색만 밀어서 4.5:1 이상으로 보정한다', () => {
  const result = ensureContrast('#808080', '#999999')
  assert.ok(result.adjusted)
  assert.equal(result.background_hex, '#808080')
  const finalRatio = contrastRatio(result.background_hex, result.text_hex)
  assert.ok(finalRatio >= 4.5)
})

t('보정된 색은 색조(hue)를 유지한다(무채색으로 변질되지 않는다)', () => {
  const result = ensureContrast('#1A2A6C', '#2A3A7C')
  assert.ok(result.adjusted)
  const m = /^#([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})$/.exec(result.text_hex)
  const [r, g, b] = [m[1], m[2], m[3]].map((x) => parseInt(x, 16))
  assert.ok(b >= r && b >= g) // 여전히 남색 계열(파랑 성분이 가장 큼)
})

t('극단까지 밀어도 대비가 안 나오는 경우에도 무한루프 없이 끝난다', () => {
  const result = ensureContrast('#FFFFFE', '#FFFFFF')
  assert.ok(result.contrast_ratio >= 0)
})

console.log(`\n${pass} passed`)
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tests/colorContrast.test.mjs`
Expected: FAIL — `ensureContrast`/`contrastRatio` are not exported from `../src/core/resolveParams.js` yet.

---

## Task 2: Implement the contrast utilities and wire them into `resolveBlocksLayout`

**Files:**
- Modify: `src/core/resolveParams.js`

- [ ] **Step 1: Add the color utility functions**

Add this near the other top-level helper functions in `resolveParams.js` (alongside `enforceFontFamilyLimit`, `reconcileCustomBlockRole`, etc.):

```js
// 배경색/글자색 명도 대비 검증 + 보정(2026-07-20~) — WCAG 상대 휘도 공식으로 대비비를
// 계산해 4.5:1 미만이면 글자색의 밝기(HSL L)만 배경과 멀어지는 방향으로 5%씩 밀어
// 올리거나 내린다. 색조(H)/채도(S)는 유지하고 배경색은 건드리지 않는다 — "같은 색을
// 조금 더 밝게/어둡게 조정해서 살린다"는 지시를 그대로 반영. 새 3번째 색을 만들지 않는다.
export function hexToRgb(hex) {
  const m = /^#([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})$/.exec(hex)
  if (!m) return null
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) }
}

function srgbToLinear(c) {
  const cs = c / 255
  return cs <= 0.03928 ? cs / 12.92 : Math.pow((cs + 0.055) / 1.055, 2.4)
}

export function relativeLuminance({ r, g, b }) {
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b)
}

export function contrastRatio(hexA, hexB) {
  const rgbA = hexToRgb(hexA)
  const rgbB = hexToRgb(hexB)
  if (!rgbA || !rgbB) return 0
  const lA = relativeLuminance(rgbA)
  const lB = relativeLuminance(rgbB)
  const lighter = Math.max(lA, lB)
  const darker = Math.min(lA, lB)
  return (lighter + 0.05) / (darker + 0.05)
}

function rgbToHsl({ r, g, b }) {
  const rn = r / 255, gn = g / 255, bn = b / 255
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  if (max === min) return { h: 0, s: 0, l: l * 100 }
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0))
  else if (max === gn) h = (bn - rn) / d + 2
  else h = (rn - gn) / d + 4
  h *= 60
  return { h, s: s * 100, l: l * 100 }
}

function hue2rgb(p, q, t) {
  if (t < 0) t += 1
  if (t > 1) t -= 1
  if (t < 1 / 6) return p + (q - p) * 6 * t
  if (t < 1 / 2) return q
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
  return p
}

function hslToHex(h, s, l) {
  const sN = s / 100
  const lN = l / 100
  if (sN === 0) {
    const v = Math.round(lN * 255)
    return `#${[v, v, v].map((x) => x.toString(16).padStart(2, '0')).join('')}`
  }
  const q = lN < 0.5 ? lN * (1 + sN) : lN + sN - lN * sN
  const p = 2 * lN - q
  const hN = h / 360
  const r = Math.round(hue2rgb(p, q, hN + 1 / 3) * 255)
  const g = Math.round(hue2rgb(p, q, hN) * 255)
  const b = Math.round(hue2rgb(p, q, hN - 1 / 3) * 255)
  return `#${[r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')}`
}

export function ensureContrast(backgroundHex, textHex, minRatio = 4.5) {
  let ratio = contrastRatio(backgroundHex, textHex)
  if (ratio >= minRatio) {
    return { background_hex: backgroundHex, text_hex: textHex, contrast_ratio: round1(ratio), adjusted: false }
  }
  const bgLum = relativeLuminance(hexToRgb(backgroundHex))
  const textLum = relativeLuminance(hexToRgb(textHex))
  const direction = textLum <= bgLum ? -1 : 1
  const hsl = rgbToHsl(hexToRgb(textHex))
  let { h, s, l } = hsl
  let adjustedHex = textHex
  for (let i = 0; i < 20; i++) {
    l = Math.min(100, Math.max(0, l + direction * 5))
    adjustedHex = hslToHex(h, s, l)
    ratio = contrastRatio(backgroundHex, adjustedHex)
    if (ratio >= minRatio || l <= 0 || l >= 100) break
  }
  return { background_hex: backgroundHex, text_hex: adjustedHex, contrast_ratio: round1(ratio), adjusted: true }
}

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/
```

(`round1` is an existing helper already used elsewhere in this file — confirm it exists before relying on it; if for some reason it isn't in scope at this point in the file, use `Math.round(ratio * 10) / 10` inline instead of adding a duplicate helper.)

- [ ] **Step 2: Replace the hardcoded color block in `resolveBlocksLayout`**

Find this block (currently around line 1186-1191):
```js
  // 색상 기능 제거: 항상 흰 배경/검정 글자만 쓴다(사용자 요청, 2026-07-02).
  // 예전엔 aiDesign.paper_color_hex/text_color_hex를 LLM이 지정하면 반영했으나,
  // 앞으로는 어떤 값이 와도 무시하고 흑백으로 고정한다.
  const paper_color_hex = '#FFFFFF'
  const text_color_hex = '#000000'
  const author_color_hex = '#000000'
```

Replace with:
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

- [ ] **Step 3: Run the contrast unit tests**

Run: `node tests/colorContrast.test.mjs`
Expected: `4 passed`.

- [ ] **Step 4: Write and run the `resolveBlocksLayout` integration tests**

Create `C:\Users\mjungpk\Desktop\Imprint(Cover)\tests\colorSelectionResolve.test.mjs`:

```js
// resolveBlocksLayout의 color_selection 반영/폴백 검증 (node tests/colorSelectionResolve.test.mjs)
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

t('color_selection이 없으면 흰 배경/검정 글자로 폴백한다', () => {
  const params = resolveBlocksLayout(BASE, { title: '제목' })
  assert.equal(params.paper_color_hex, '#FFFFFF')
  assert.equal(params.text_color_hex, '#000000')
  assert.equal(params.author_color_hex, '#000000')
})

t('color_selection이 유효하고 대비가 충분하면 그대로 반영된다', () => {
  const design = { ...BASE, color_selection: { background_hex: '#1C1C1E', text_hex: '#F2EFE9' } }
  const params = resolveBlocksLayout(design, { title: '제목' })
  assert.equal(params.paper_color_hex, '#1C1C1E')
  assert.equal(params.text_color_hex, '#F2EFE9')
  assert.equal(params.author_color_hex, '#F2EFE9')
})

t('color_selection의 대비가 부족하면 글자색이 자동 보정된다(배경은 그대로)', () => {
  const design = { ...BASE, color_selection: { background_hex: '#808080', text_hex: '#999999' } }
  const params = resolveBlocksLayout(design, { title: '제목' })
  assert.equal(params.paper_color_hex, '#808080')
  assert.notEqual(params.text_color_hex, '#999999')
})

t('hex 형식이 어긋나면 조용히 무시하고 흰/검정으로 폴백한다', () => {
  const design = { ...BASE, color_selection: { background_hex: 'not-a-color', text_hex: '#000000' } }
  const params = resolveBlocksLayout(design, { title: '제목' })
  assert.equal(params.paper_color_hex, '#FFFFFF')
  assert.equal(params.text_color_hex, '#000000')
})

console.log(`\n${pass} passed`)
```

Run: `node tests/colorSelectionResolve.test.mjs`
Expected: `4 passed`.

- [ ] **Step 5: Run the broader suite for regressions**

Run individually: `node tests/resolveParams.test.mjs`, `node tests/generate.test.mjs`, `node tests/sheetRows.test.mjs`, `node tests/fontRegistry.test.mjs`, `node tests/roleFontOverrides.test.mjs`, `node tests/fontFamilyLimit.test.mjs`, `node tests/fontSelectionSchema.test.mjs`, `node tests/fontVerifyLogParsing.test.mjs`, `node tests/customBlockRoleReconciliation.test.mjs`.
Expected: all pass except `generate.test.mjs`'s one known pre-existing failure (title-wrap assertion, line 70) — unrelated, do not fix.

- [ ] **Step 6: Commit**

```bash
git add src/core/resolveParams.js tests/colorContrast.test.mjs tests/colorSelectionResolve.test.mjs
git commit -m "Reverse hardcoded black-on-white: apply AI color_selection with contrast-preserving fallback"
```

---

## Task 3: Write the failing schema test, then implement `selectCoverColors` in `server/llm.mjs`

**Files:**
- Test: `C:\Users\mjungpk\Desktop\Imprint(Cover)\tests\colorSelectionSchema.test.mjs` (create)
- Modify: `server/llm.mjs`

- [ ] **Step 1: Write the failing test**

```js
// AI 색상 선택 스키마 검증 (node tests/colorSelectionSchema.test.mjs) — 실제 API 호출 없음.
import assert from 'node:assert'
import { COLOR_SELECTION_SCHEMA } from '../server/llm.mjs'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

t('COLOR_SELECTION_SCHEMA는 content_analysis/background_hex/text_hex/reason을 모두 요구한다', () => {
  assert.deepEqual([...COLOR_SELECTION_SCHEMA.required].sort(), ['background_hex', 'content_analysis', 'reason', 'text_hex'])
})

t('background_hex/text_hex는 hex 패턴 제약이 걸려있다', () => {
  assert.equal(COLOR_SELECTION_SCHEMA.properties.background_hex.pattern, '^#[0-9A-Fa-f]{6}$')
  assert.equal(COLOR_SELECTION_SCHEMA.properties.text_hex.pattern, '^#[0-9A-Fa-f]{6}$')
})

t('content_analysis는 4개 필드를 모두 요구한다', () => {
  assert.deepEqual(
    [...COLOR_SELECTION_SCHEMA.properties.content_analysis.required].sort(),
    ['brightness_direction', 'color_temperature', 'core_emotions', 'core_themes'],
  )
})

console.log(`\n${pass} passed`)
```

Run: `node tests/colorSelectionSchema.test.mjs`
Expected: FAIL — `COLOR_SELECTION_SCHEMA` is not exported from `server/llm.mjs` yet.

- [ ] **Step 2: Read `server/llm.mjs` and confirm the existing `selectCoverFonts`/`FONT_SELECTION_SCHEMA` pattern**

Read the full file to see the exact current shape of `selectCoverFonts`, `FONT_SELECTION_SCHEMA`, and the `FONT_REGISTRY` import line — the new code follows the identical pattern.

- [ ] **Step 3: Add `COLOR_SELECTION_SCHEMA` and `selectCoverColors`**

Insert this right after the existing `selectCoverFonts` function (same file):

```js
// =====================================================================
// selectCoverColors — 레이아웃/서체와 별개인 3차 호출로 배경색 1개 + 글자색 1개만
// 고른다(2026-07-20~). 2026-07-02엔 색상 기능을 통째로 껐었는데(사용자 요청), 이번에
// 그 결정을 되돌린다(사용자 재확인). 스키마를 작게 유지해 grammar 컴파일 타임아웃
// 위험을 피한다(서체 선택 때 이미 검증된 원칙과 동일). 대비 검사/보정은 AI가 아니라
// resolveBlocksLayout의 ensureContrast()가 코드에서 강제한다.
// =====================================================================
export const COLOR_SELECTION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    content_analysis: {
      type: 'object',
      additionalProperties: false,
      properties: {
        core_themes: { type: 'array', items: { type: 'string' } },
        core_emotions: { type: 'array', items: { type: 'string' } },
        color_temperature: { type: 'string', enum: ['warm', 'cool', 'neutral'] },
        brightness_direction: { type: 'string', enum: ['light', 'medium', 'dark'] },
      },
      required: ['core_themes', 'core_emotions', 'color_temperature', 'brightness_direction'],
    },
    background_hex: { type: 'string', pattern: '^#[0-9A-Fa-f]{6}$' },
    text_hex: { type: 'string', pattern: '^#[0-9A-Fa-f]{6}$' },
    reason: { type: 'string', description: '색을 고른 이유 2~3문장' },
  },
  required: ['content_analysis', 'background_hex', 'text_hex', 'reason'],
}

function describeFontForPrompt(fontId) {
  if (!fontId) return null
  const f = FONT_REGISTRY[fontId]
  return f ? `${fontId}: ${f.classification} / 분위기: ${f.mood.join(', ')}` : null
}

export async function selectCoverColors({ info = {}, titleFont = null }) {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY 없음')
  const model = process.env.ANTHROPIC_MODEL_LITE || 'claude-haiku-4-5'
  const client = new Anthropic({ apiKey })

  const titleFontLines = [describeFontForPrompt(titleFont?.kr), describeFontForPrompt(titleFont?.en)].filter(Boolean)

  const system = [
    '당신은 편집 디자이너로서 책 표지의 배경색 1개와 글자색 1개를 고릅니다.',
    '색은 최대 2개(배경 1 + 글자 1)까지만 허용됩니다 — 강조색, 그라데이션, 세 번째 색을 만들지 마세요.',
    '흰색/검정도 하나의 색으로 계산되므로, 내용에 안 맞으면 무조건 흰/검정을 고를 필요는 없습니다.',
    '장르 이름만 보고 상투적인 색(예: 문학=베이지, 기술=파랑)을 반복하지 말고, 책의 구체적인 주제·감정·분위기를 먼저 분석한 뒤 색을 고르세요.',
    titleFontLines.length ? `제목에 이미 정해진 서체: ${titleFontLines.join(' / ')} — 이 서체의 성격과 충돌하지 않는 색을 고르세요.` : '',
  ].filter(Boolean).join('\n')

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
    output_config: { format: { type: 'json_schema', schema: COLOR_SELECTION_SCHEMA } },
    messages: [{ role: 'user', content: userPrompt }],
  })

  const text = resp.content.find((b) => b.type === 'text')?.text || ''
  if (!text) throw new Error(`selectCoverColors: LLM 응답 비어있음 (stop_reason: ${resp.stop_reason})`)
  return JSON.parse(text)
}
```

(`FONT_REGISTRY` and `Anthropic` are already imported at the top of `server/llm.mjs` from the previous font-selection work — do not add duplicate imports.)

- [ ] **Step 4: Run the schema test**

Run: `node tests/colorSelectionSchema.test.mjs`
Expected: `3 passed`.

- [ ] **Step 5: Run the broader suite for regressions**

Same list as Task 2 Step 5, plus `node tests/colorContrast.test.mjs` and `node tests/colorSelectionResolve.test.mjs`. All pass except the one known pre-existing `generate.test.mjs` failure.

- [ ] **Step 6: Commit**

```bash
git add server/llm.mjs tests/colorSelectionSchema.test.mjs
git commit -m "Add selectCoverColors: separate small-schema LLM call for background/text color"
```

---

## Task 4: Add the mock counterpart and wire into the server pipeline

**Files:**
- Modify: `server/llm-mock.mjs`
- Modify: `server/index.mjs`

- [ ] **Step 1: Add mock `selectCoverColors` to `server/llm-mock.mjs`**

Read the file first, then add this export at the end:

```js
export async function selectCoverColors({ info = {} }) {
  return {
    content_analysis: {
      core_themes: ['목 응답'],
      core_emotions: ['목 응답'],
      color_temperature: 'neutral',
      brightness_direction: 'light',
    },
    background_hex: '#F5F1EA',
    text_hex: '#2B2B2B',
    reason: '목 응답 — 절제된 대비',
  }
}
```

- [ ] **Step 2: Wire `selectCoverColors` into `buildAiDesign` in `server/index.mjs`**

Read `server/index.mjs`'s `buildAiDesign` first to confirm its current exact structure (it should have the `selectCoverFonts` try/catch block added in the previous font-selection work).

Find this exact sequence (or the closest match):
```js
    try {
      const { selectCoverFonts } = await import(module)
      const fontSelection = await selectCoverFonts({ info })
      design.font_overrides = {
        title: { kr: fontSelection.title.kr, en: fontSelection.title.en },
        subtitle: { kr: fontSelection.subtitle.kr, en: fontSelection.subtitle.en },
        author: { kr: fontSelection.author.kr, en: fontSelection.author.en },
        publisher: { kr: fontSelection.publisher.kr, en: fontSelection.publisher.en },
      }
    } catch (fontErr) {
      console.warn('[imprint-cover] selectCoverFonts 실패, 기본 서체로 진행:', String(fontErr.message || fontErr))
    }
    return { aiDesign: design, layoutMatches: [], aiDesignError: null }
```

Insert a new try/catch for colors between the font block and the `return` statement:
```js
    try {
      const { selectCoverFonts } = await import(module)
      const fontSelection = await selectCoverFonts({ info })
      design.font_overrides = {
        title: { kr: fontSelection.title.kr, en: fontSelection.title.en },
        subtitle: { kr: fontSelection.subtitle.kr, en: fontSelection.subtitle.en },
        author: { kr: fontSelection.author.kr, en: fontSelection.author.en },
        publisher: { kr: fontSelection.publisher.kr, en: fontSelection.publisher.en },
      }
    } catch (fontErr) {
      console.warn('[imprint-cover] selectCoverFonts 실패, 기본 서체로 진행:', String(fontErr.message || fontErr))
    }
    // 색상 선택(2026-07-20~)은 서체 선택과도 별개인 3차 호출이다 — 실패해도 표지 생성
    // 자체를 막지 않는다(color_selection이 비면 resolveBlocksLayout이 이미 흰/검정으로
    // 안전하게 폴백하므로 자연히 동작).
    try {
      const { selectCoverColors } = await import(module)
      const colorSelection = await selectCoverColors({ info, titleFont: design.font_overrides?.title || null })
      design.color_selection = { background_hex: colorSelection.background_hex, text_hex: colorSelection.text_hex }
    } catch (colorErr) {
      console.warn('[imprint-cover] selectCoverColors 실패, 기본 흑백으로 진행:', String(colorErr.message || colorErr))
    }
    return { aiDesign: design, layoutMatches: [], aiDesignError: null }
```

- [ ] **Step 3: Smoke-test the mock wiring (no real API call, no network access)**

Run from `C:\Users\mjungpk\Desktop\Imprint(Cover)` (PowerShell):
```powershell
node -e "import('./server/llm-mock.mjs').then(async (m) => { const r = await m.selectCoverColors({ info: { title: 'test' } }); console.log(JSON.stringify(r)); })"
```
Expected output includes `"background_hex":"#F5F1EA"` and `"text_hex":"#2B2B2B"`.

Also run the same import sanity check used for the font-selection wiring (does NOT start the server or make network calls):
```powershell
node -e "import('./server/index.mjs').then(() => console.log('server/index.mjs imported OK')).catch(e => { console.error('IMPORT FAILED:', e.message); process.exit(1) })"
```
Expected: `server/index.mjs imported OK`. Note: importing `server/index.mjs` starts the HTTP listener as a side effect — after confirming the OK output, stop that process (it does not need to be left running).

- [ ] **Step 4: Run the full non-network test suite once more**

Run every test file individually (all from Task 2/3 plus the full pre-existing suite). All green except the one known pre-existing `generate.test.mjs` failure.

- [ ] **Step 5: Commit**

```bash
git add server/llm-mock.mjs server/index.mjs
git commit -m "Wire selectCoverColors into buildAiDesign with mock counterpart and failure-safe fallback"
```

---

## Task 5: Wire the new tests into the npm test script

**Files:**
- Modify: `package.json:13`

- [ ] **Step 1: Update the test script**

Current (after all prior phases):
```json
"test": "node tests/resolveParams.test.mjs && node tests/generate.test.mjs && node tests/sheetRows.test.mjs && node tests/fontRegistry.test.mjs && node tests/roleFontOverrides.test.mjs && node tests/fontFamilyLimit.test.mjs && node tests/fontSelectionSchema.test.mjs && node tests/fontVerifyLogParsing.test.mjs && node tests/customBlockRoleReconciliation.test.mjs",
```
Change to:
```json
"test": "node tests/resolveParams.test.mjs && node tests/generate.test.mjs && node tests/sheetRows.test.mjs && node tests/fontRegistry.test.mjs && node tests/roleFontOverrides.test.mjs && node tests/fontFamilyLimit.test.mjs && node tests/fontSelectionSchema.test.mjs && node tests/fontVerifyLogParsing.test.mjs && node tests/customBlockRoleReconciliation.test.mjs && node tests/colorContrast.test.mjs && node tests/colorSelectionResolve.test.mjs && node tests/colorSelectionSchema.test.mjs",
```

- [ ] **Step 2: Confirm each new file standalone**

Run: `node tests/colorContrast.test.mjs` → expect `4 passed`.
Run: `node tests/colorSelectionResolve.test.mjs` → expect `4 passed`.
Run: `node tests/colorSelectionSchema.test.mjs` → expect `3 passed`.

(As with prior phases, don't rely on `npm test` itself — it's chained with `&&` and stops early at the pre-existing `generate.test.mjs` failure. Individual runs are the source of truth.)

- [ ] **Step 3: Commit**

```bash
git add package.json
git commit -m "Wire color selection tests into the npm test script"
```

---

## Self-Review Notes

- **Spec coverage:** Separate 3rd LLM call with small schema (Task 3), enum/pattern-restricted output so AI can't produce malformed hex (Task 3's schema), code-level WCAG 4.5:1 contrast enforcement that adjusts only text lightness and preserves hue (Task 2's `ensureContrast`), single `text_color_hex` used for author too (Task 2's `resolveBlocksLayout` change), fallback to `#FFFFFF`/`#000000` on any missing/invalid/failed input (Task 2 + Task 4's try/catch), no `.sty`/template changes needed (confirmed during brainstorming — plumbing already existed) — every requirement in the design doc maps to a task.
- **No real API calls in tests:** `colorSelectionSchema.test.mjs` only inspects the exported schema object; `colorContrast.test.mjs` and `colorSelectionResolve.test.mjs` only call pure functions. Consistent with the project's rule against burning real Claude API credits in verification.
- **Scope boundary respected:** No Pantone-palette-registry work (explicitly deferred in the design doc), no per-block color overrides added (the existing single global-color LaTeX mechanism is reused as-is).
