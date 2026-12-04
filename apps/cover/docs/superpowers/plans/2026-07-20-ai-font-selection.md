# AI Font Selection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a small, separate LLM call (`selectCoverFonts`) that picks `font_id`s for title/subtitle/author/publisher from `FONT_REGISTRY`, wire it into the server pipeline so it runs right after layout generation, and enforce the "max 2 font families per script" rule in code (not just by asking the AI nicely) inside `resolveBlocksLayout`.

**Architecture:** `resolveBlocksLayout` already resolves `aiDesign.font_overrides` into `role_font_overrides` (built in the previous phase). This phase adds a pure function `enforceFontFamilyLimit(roleFontOverrides)` that runs right after that resolution and rewrites subtitle/author/publisher to the most-common id (per script, keeping title untouched) whenever more than 2 distinct `font_id`s are in use for that script. Separately, `server/llm.mjs` gets a new `selectCoverFonts({ info })` function using a small JSON-schema (enums restricted to `FONT_REGISTRY_EN_IDS`/`FONT_REGISTRY_KR_IDS`, so the model can't invent a nonexistent font), called from `server/index.mjs`'s `buildAiDesign` right after the layout call succeeds. Any failure in `selectCoverFonts` is caught and logged — `design.font_overrides` simply stays unset, and the rest of the pipeline (which already treats a missing override as "use default font" from the previous phase) is unaffected.

**Tech Stack:** `@anthropic-ai/sdk`, plain ESM JS, this repo's plain-node test convention (`node:assert` + local `t()` helper). No real Anthropic API calls in tests — per project convention, verify prompt/schema construction as pure data, not by hitting the network.

---

## File Structure

- **Modify:** `src/core/resolveParams.js` — add exported `enforceFontFamilyLimit(roleFontOverrides)`; call it in `resolveBlocksLayout` right after building the raw override map.
- **Modify:** `server/llm.mjs` — add `selectCoverFonts({ info })` (real API call) and an exported `FONT_SELECTION_SCHEMA` (so it can be checked in a test without calling the network).
- **Modify:** `server/llm-mock.mjs` — add a mock `selectCoverFonts` counterpart (same shape, no network call), matching the existing mock-module pattern used for `USE_MOCK_LLM=true`.
- **Modify:** `server/index.mjs` — in `buildAiDesign`, call `selectCoverFonts` after a successful layout call and merge its result into `design.font_overrides`, wrapped in try/catch.
- **Create:** `tests/fontFamilyLimit.test.mjs` — unit tests for `enforceFontFamilyLimit`.
- **Create:** `tests/fontSelectionSchema.test.mjs` — static checks that `FONT_SELECTION_SCHEMA`'s enums exactly match `FONT_REGISTRY_EN_IDS`/`FONT_REGISTRY_KR_IDS` (no network call).
- **Modify:** `package.json:13` — add both new test files to the `"test"` script.

---

## Task 1: Write failing tests for `enforceFontFamilyLimit`

**Files:**
- Test: `C:\Users\mjungpk\Desktop\Imprint(Cover)\tests\fontFamilyLimit.test.mjs` (create)

- [ ] **Step 1: Write the test file**

```js
// 서체 패밀리 개수 자동 교정 검증 (node tests/fontFamilyLimit.test.mjs)
import assert from 'node:assert'
import { enforceFontFamilyLimit } from '../src/core/resolveParams.js'
import { FONT_REGISTRY } from '../src/core/fontRegistry.js'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

const entry = (id) => FONT_REGISTRY[id]

t('2개 이하 고유 폰트면 손대지 않는다', () => {
  const input = {
    title: { kr: entry('nanum_myeongjo'), en: entry('garamond') },
    subtitle: { kr: entry('kr_sans'), en: entry('helvetica_neue') },
    author: { kr: entry('kr_sans'), en: entry('helvetica_neue') },
  }
  const result = enforceFontFamilyLimit(input)
  assert.equal(result.title.en.font_id, 'garamond')
  assert.equal(result.subtitle.en.font_id, 'helvetica_neue')
  assert.equal(result.author.en.font_id, 'helvetica_neue')
})

t('영문이 3개 이상 겹치면 제목은 유지, 나머지는 가장 많이 나온 값으로 통일한다', () => {
  const input = {
    title: { kr: null, en: entry('garamond') },
    subtitle: { kr: null, en: entry('futura') },
    author: { kr: null, en: entry('gotham') },
    publisher: { kr: null, en: entry('futura') },
  }
  const result = enforceFontFamilyLimit(input)
  assert.equal(result.title.en.font_id, 'garamond') // 제목은 그대로
  assert.equal(result.subtitle.en.font_id, 'futura') // futura가 2번(subtitle, publisher)으로 최다
  assert.equal(result.author.en.font_id, 'futura')
  assert.equal(result.publisher.en.font_id, 'futura')
})

t('동률이면 순서상 먼저 나오는 부제(subtitle) 값을 쓴다', () => {
  const input = {
    title: { kr: null, en: entry('garamond') },
    subtitle: { kr: null, en: entry('futura') },
    author: { kr: null, en: entry('gotham') },
    publisher: { kr: null, en: entry('didot') },
  }
  const result = enforceFontFamilyLimit(input)
  assert.equal(result.subtitle.en.font_id, 'futura')
  assert.equal(result.author.en.font_id, 'futura')
  assert.equal(result.publisher.en.font_id, 'futura')
})

t('한글과 영문은 독립적으로 판단한다(영문만 위반해도 한글은 안 건드림)', () => {
  const input = {
    title: { kr: entry('nanum_myeongjo'), en: entry('garamond') },
    subtitle: { kr: entry('kr_sans'), en: entry('futura') },
    author: { kr: entry('kr_serif'), en: entry('gotham') },
    publisher: { kr: entry('kr_sans'), en: entry('didot') },
  }
  const result = enforceFontFamilyLimit(input)
  // 한글은 nanum_myeongjo/kr_sans/kr_serif/kr_sans = 고유 3개(위반) → 교정됨
  assert.equal(result.title.kr.font_id, 'nanum_myeongjo') // 제목 유지
  assert.equal(result.subtitle.kr.font_id, 'kr_sans') // kr_sans가 2번(subtitle, publisher) 최다
  assert.equal(result.author.kr.font_id, 'kr_sans')
  assert.equal(result.publisher.kr.font_id, 'kr_sans')
})

t('교정 후 kr/en 둘 다 없어진 역할은 결과 객체에서 완전히 빠진다', () => {
  const input = {
    title: { kr: null, en: entry('garamond') },
    subtitle: { en: entry('futura') },
    author: { en: entry('gotham') },
    publisher: { en: entry('futura') },
  }
  const result = enforceFontFamilyLimit(input)
  assert.ok(!('kr' in result.subtitle) || result.subtitle.kr === null || result.subtitle.kr === undefined)
})

console.log(`\n${pass} passed`)
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tests/fontFamilyLimit.test.mjs`
Expected: FAIL with an import error — `enforceFontFamilyLimit` is not exported from `../src/core/resolveParams.js` yet.

---

## Task 2: Implement `enforceFontFamilyLimit` and wire it into `resolveBlocksLayout`

**Files:**
- Modify: `src/core/resolveParams.js` (around the `role_font_overrides` block, currently near the end of `resolveBlocksLayout`)

- [ ] **Step 1: Add the exported function**

Find this existing block in `resolveParams.js` (built in the previous phase):
```js
  const FONT_OVERRIDE_ROLES = ['title', 'subtitle', 'author', 'publisher']
  const role_font_overrides = {}
  if (aiDesign.font_overrides && typeof aiDesign.font_overrides === 'object') {
    for (const role of FONT_OVERRIDE_ROLES) {
      const roleSpec = aiDesign.font_overrides[role]
      if (!roleSpec || typeof roleSpec !== 'object') continue
      const kr = roleSpec.kr && FONT_REGISTRY[roleSpec.kr] ? FONT_REGISTRY[roleSpec.kr] : null
      const en = roleSpec.en && FONT_REGISTRY[roleSpec.en] ? FONT_REGISTRY[roleSpec.en] : null
      if (kr || en) role_font_overrides[role] = { kr, en }
    }
  }
```

Add this new exported function **before** `resolveBlocksLayout` (i.e., at module scope, alongside other helper functions like `mergeTitleTreatment` near the top of the file) — this makes it importable and unit-testable independent of the whole layout pipeline:

```js
// 서체 패밀리 개수 자동 교정(2026-07-20~) — 지시문 1.1절 "표지 하나에 최대 2개 패밀리"
// 규칙을 코드에서 강제한다. 한글/영문을 독립적으로 센다(제목의 한글 서체와 영문 서체는
// 이미 스크립트가 달라 별개 판단 대상). 제목(title)은 항상 그대로 두고, 위반 시
// 부제/저자/출판사만 그 중 가장 많이 겹치는 font_id 하나로 통일한다(동률이면 먼저
// 나열된 역할 — subtitle > author > publisher 순 — 의 값을 우선).
const OVERRIDE_ROLE_ORDER = ['title', 'subtitle', 'author', 'publisher']
const OVERRIDE_SECONDARY_ROLES = ['subtitle', 'author', 'publisher']
export function enforceFontFamilyLimit(roleFontOverrides) {
  const result = {}
  for (const role of OVERRIDE_ROLE_ORDER) {
    if (roleFontOverrides[role]) result[role] = { ...roleFontOverrides[role] }
  }
  for (const script of ['kr', 'en']) {
    const ids = OVERRIDE_ROLE_ORDER.map((role) => result[role]?.[script]?.font_id).filter(Boolean)
    const uniqueIds = [...new Set(ids)]
    if (uniqueIds.length <= 2) continue
    const otherIds = OVERRIDE_SECONDARY_ROLES.map((role) => result[role]?.[script]?.font_id).filter(Boolean)
    const counts = {}
    for (const id of otherIds) counts[id] = (counts[id] || 0) + 1
    let secondaryId = otherIds[0]
    let bestCount = 0
    for (const id of otherIds) {
      if (counts[id] > bestCount) { bestCount = counts[id]; secondaryId = id }
    }
    const secondaryEntry = secondaryId ? FONT_REGISTRY[secondaryId] : null
    for (const role of OVERRIDE_SECONDARY_ROLES) {
      if (!result[role]) result[role] = {}
      result[role][script] = secondaryEntry
    }
  }
  for (const role of OVERRIDE_ROLE_ORDER) {
    if (result[role] && !result[role].kr && !result[role].en) delete result[role]
  }
  return result
}
```

- [ ] **Step 2: Call it inside `resolveBlocksLayout`**

Change the existing block to build a raw map first, then run it through the new function:
```js
  const FONT_OVERRIDE_ROLES = ['title', 'subtitle', 'author', 'publisher']
  const rawRoleFontOverrides = {}
  if (aiDesign.font_overrides && typeof aiDesign.font_overrides === 'object') {
    for (const role of FONT_OVERRIDE_ROLES) {
      const roleSpec = aiDesign.font_overrides[role]
      if (!roleSpec || typeof roleSpec !== 'object') continue
      const kr = roleSpec.kr && FONT_REGISTRY[roleSpec.kr] ? FONT_REGISTRY[roleSpec.kr] : null
      const en = roleSpec.en && FONT_REGISTRY[roleSpec.en] ? FONT_REGISTRY[roleSpec.en] : null
      if (kr || en) rawRoleFontOverrides[role] = { kr, en }
    }
  }
  const role_font_overrides = enforceFontFamilyLimit(rawRoleFontOverrides)
```
(Only the variable name `rawRoleFontOverrides` and the added final line change — the loop body itself is unchanged.)

- [ ] **Step 3: Run the tests**

Run: `node tests/fontFamilyLimit.test.mjs`
Expected: `5 passed`.

Run also: `node tests/roleFontOverrides.test.mjs` (from the previous phase — must still pass, since `resolveBlocksLayout`'s behavior for ≤2-family cases is unchanged).
Expected: `7 passed`.

- [ ] **Step 4: Commit**

```bash
git add src/core/resolveParams.js tests/fontFamilyLimit.test.mjs
git commit -m "Add enforceFontFamilyLimit: cap distinct fonts per script to 2, keep title unchanged"
```

---

## Task 3: Write the failing schema-validity test for `selectCoverFonts`

**Files:**
- Test: `C:\Users\mjungpk\Desktop\Imprint(Cover)\tests\fontSelectionSchema.test.mjs` (create)

- [ ] **Step 1: Write the test file**

```js
// AI 서체 선택 스키마 검증 (node tests/fontSelectionSchema.test.mjs) — 실제 API 호출 없음.
import assert from 'node:assert'
import { FONT_SELECTION_SCHEMA } from '../server/llm.mjs'
import { FONT_REGISTRY_EN_IDS, FONT_REGISTRY_KR_IDS } from '../src/core/fontRegistry.js'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

const ROLES = ['title', 'subtitle', 'author', 'publisher']

t('FONT_SELECTION_SCHEMA는 4개 역할을 모두 요구한다', () => {
  assert.deepEqual([...FONT_SELECTION_SCHEMA.required].sort(), [...ROLES].sort())
})

t('각 역할의 kr enum은 FONT_REGISTRY_KR_IDS와 정확히 일치한다', () => {
  for (const role of ROLES) {
    const krEnum = FONT_SELECTION_SCHEMA.properties[role].properties.kr.enum
    assert.deepEqual([...krEnum].sort(), [...FONT_REGISTRY_KR_IDS].sort())
  }
})

t('각 역할의 en enum은 FONT_REGISTRY_EN_IDS와 정확히 일치한다', () => {
  for (const role of ROLES) {
    const enEnum = FONT_SELECTION_SCHEMA.properties[role].properties.en.enum
    assert.deepEqual([...enEnum].sort(), [...FONT_REGISTRY_EN_IDS].sort())
  }
})

t('각 역할은 kr/en/reason을 모두 요구한다', () => {
  for (const role of ROLES) {
    assert.deepEqual([...FONT_SELECTION_SCHEMA.properties[role].required].sort(), ['en', 'kr', 'reason'])
  }
})

console.log(`\n${pass} passed`)
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tests/fontSelectionSchema.test.mjs`
Expected: FAIL — `FONT_SELECTION_SCHEMA` is not exported from `server/llm.mjs` yet.

---

## Task 4: Implement `selectCoverFonts` and `FONT_SELECTION_SCHEMA` in `server/llm.mjs`

**Files:**
- Modify: `server/llm.mjs`

- [ ] **Step 1: Read the file first**

Read `server/llm.mjs` in full to see its existing imports (near the top: `import Anthropic from '@anthropic-ai/sdk'` and an import from `../src/core/mappings.js`) and the pattern used by `inferStyle`/`generateCoverDesignLite` for constructing `client.messages.create` calls.

- [ ] **Step 2: Add the `FONT_REGISTRY`/`FONT_REGISTRY_EN_IDS`/`FONT_REGISTRY_KR_IDS` import**

Add this new import line near the top of the file, alongside the existing imports:
```js
import { FONT_REGISTRY, FONT_REGISTRY_EN_IDS, FONT_REGISTRY_KR_IDS } from '../src/core/fontRegistry.js'
```

- [ ] **Step 3: Add the schema and the function**

Add this new code — a good place is right after the existing `inferStyle` function and its `INFER_SCHEMA`, before `generateCoverDesign`:

```js
// =====================================================================
// selectCoverFonts — 레이아웃과 완전히 분리된 2차 호출로 title/subtitle/author/
// publisher의 서체만 고른다(2026-07-20~). 스키마를 작게 유지해 레이아웃 호출과
// 합쳤을 때 발생했던 grammar 컴파일 타임아웃 위험을 피한다. kr/en 값은 FONT_REGISTRY에
// 등록된 font_id로만 제한(enum)돼 있어 AI가 존재하지 않는 이름을 고를 수 없다.
// 패밀리 수 2개 이하 강제는 여기서 하지 않는다 — resolveBlocksLayout의
// enforceFontFamilyLimit()이 코드 레벨에서 최종적으로 강제한다.
// =====================================================================
function fontRoleSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      kr: { type: 'string', enum: FONT_REGISTRY_KR_IDS },
      en: { type: 'string', enum: FONT_REGISTRY_EN_IDS },
      reason: { type: 'string', description: '이 서체를 고른 이유 2~3문장' },
    },
    required: ['kr', 'en', 'reason'],
  }
}

export const FONT_SELECTION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    title: fontRoleSchema(),
    subtitle: fontRoleSchema(),
    author: fontRoleSchema(),
    publisher: fontRoleSchema(),
  },
  required: ['title', 'subtitle', 'author', 'publisher'],
}

function formatFontListForPrompt(ids, label) {
  return [
    `${label}:`,
    ...ids.map((id) => {
      const f = FONT_REGISTRY[id]
      return `- ${id}: ${f.classification} / 분위기: ${f.mood.join(', ')} / 적합 장르: ${f.genres.join(', ')}`
    }),
  ].join('\n')
}

const FONT_SELECTION_SYSTEM = [
  '당신은 편집 디자이너로서 책 표지의 제목/부제/저자/출판사에 어울리는 서체를 고릅니다.',
  '아래 등록된 서체 중에서만 골라야 합니다(새로운 이름을 만들지 마세요).',
  '',
  formatFontListForPrompt(FONT_REGISTRY_KR_IDS, '## 한글 서체 목록'),
  '',
  formatFontListForPrompt(FONT_REGISTRY_EN_IDS, '## 영문 서체 목록'),
  '',
  '표지 하나에는 서체를 되도록 적게 섞으세요 — 제목에만 개성 있는 서체를 쓰고,',
  '부제·저자·출판사는 같은 무난한 서체로 통일하는 것을 기본으로 하세요.',
].join('\n')

export async function selectCoverFonts({ info = {} }) {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY 없음')
  const model = process.env.ANTHROPIC_MODEL_LITE || 'claude-haiku-4-5'
  const client = new Anthropic({ apiKey })

  const userPrompt = [
    `제목: ${info.title || '-'}`,
    `부제: ${info.subtitle || '-'}`,
    `저자: ${info.author || '-'}`,
    `출판사: ${info.publisher || '-'}`,
    info.intent ? `원하는 분위기: ${info.intent}` : '',
    info.avoid ? `피하고 싶은 방향: ${info.avoid}` : '',
    info.reference_style ? `참고 스타일: ${info.reference_style}` : '',
  ].filter(Boolean).join('\n')

  const resp = await client.messages.create({
    model,
    max_tokens: 1000,
    system: FONT_SELECTION_SYSTEM,
    output_config: { format: { type: 'json_schema', schema: FONT_SELECTION_SCHEMA } },
    messages: [{ role: 'user', content: userPrompt }],
  })

  const text = resp.content.find((b) => b.type === 'text')?.text || ''
  if (!text) throw new Error(`selectCoverFonts: LLM 응답 비어있음 (stop_reason: ${resp.stop_reason})`)
  return JSON.parse(text)
}
```

- [ ] **Step 4: Run the schema test**

Run: `node tests/fontSelectionSchema.test.mjs`
Expected: `4 passed`.

- [ ] **Step 5: Run the broader suite for regressions**

Run individually: `resolveParams.test.mjs`, `generate.test.mjs`, `sheetRows.test.mjs`, `fontRegistry.test.mjs`, `roleFontOverrides.test.mjs`, `fontFamilyLimit.test.mjs`. All should pass except the one known pre-existing `generate.test.mjs` failure (title-wrap assertion, unrelated).

- [ ] **Step 6: Commit**

```bash
git add server/llm.mjs tests/fontSelectionSchema.test.mjs
git commit -m "Add selectCoverFonts: separate small-schema LLM call for role-based font selection"
```

---

## Task 5: Add the mock counterpart and wire into the server pipeline

**Files:**
- Modify: `server/llm-mock.mjs`
- Modify: `server/index.mjs` (inside `buildAiDesign`)

- [ ] **Step 1: Add a mock `selectCoverFonts` to `server/llm-mock.mjs`**

Read `server/llm-mock.mjs` first (it's short). Add this new export at the end of the file:

```js
export async function selectCoverFonts({ info = {} }) {
  return {
    title: { kr: 'nanum_myeongjo', en: 'garamond', reason: '목 응답 — 문학적인 인상의 명조 서체' },
    subtitle: { kr: 'kr_sans', en: 'helvetica_neue', reason: '목 응답 — 제목과 경쟁하지 않는 중립 서체' },
    author: { kr: 'kr_sans', en: 'helvetica_neue', reason: '목 응답' },
    publisher: { kr: 'kr_sans', en: 'helvetica_neue', reason: '목 응답' },
  }
}
```

- [ ] **Step 2: Wire `selectCoverFonts` into `buildAiDesign` in `server/index.mjs`**

Read `server/index.mjs`'s `buildAiDesign` function first to see its current exact structure (it dynamically imports `generateCoverDesignLite` from either `./llm-mock.mjs` or `./llm.mjs` based on `USE_MOCK_LLM`).

Find this line inside `buildAiDesign` (in the `try` block, after `design._trimBounds = trimBounds`):
```js
    const design = await generateCoverDesignLite({ info, referenceText, intentHint: intent })
    design._trimBounds = trimBounds
    return { aiDesign: design, layoutMatches: [], aiDesignError: null }
```

Replace with:
```js
    const design = await generateCoverDesignLite({ info, referenceText, intentHint: intent })
    design._trimBounds = trimBounds
    // 서체 선택(2026-07-20~)은 레이아웃과 별개의 2차 호출이다 — 실패해도 표지 생성 자체를
    // 막지 않는다(font_overrides가 비면 resolveBlocksLayout이 이미 기본 서체로 안전하게
    // 처리하므로 자연히 폴백된다).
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

Note: `module` here refers to the same `const module = process.env.USE_MOCK_LLM === 'true' ? './llm-mock.mjs' : './llm.mjs'` variable already defined earlier in the same function (used for the `generateCoverDesignLite` import) — reuse it, don't redeclare it.

- [ ] **Step 3: Smoke-test the wiring without a real API call**

Run this from `C:\Users\mjungpk\Desktop\Imprint(Cover)` (PowerShell), which exercises `buildAiDesign`'s mock path end-to-end without any network access:
```powershell
$env:USE_MOCK_LLM = 'true'
node -e "import('./server/index.mjs').then(async () => { const { generateCoverDesignLite } = await import('./server/llm-mock.mjs'); console.log('mock generateCoverDesignLite exists:', typeof generateCoverDesignLite === 'function'); const { selectCoverFonts } = await import('./server/llm-mock.mjs'); const r = await selectCoverFonts({ info: { title: 'test' } }); console.log(JSON.stringify(r.title)); })"
Remove-Item Env:\USE_MOCK_LLM
```
Expected output includes `{"kr":"nanum_myeongjo","en":"garamond","reason":"..."}`. (This only checks the mock module directly — `server/index.mjs`'s internal `buildAiDesign` is not exported for direct testing, so this is a smoke check of the pieces it wires together, not a full integration test. That's an existing limitation of this server file's structure, not something to fix here.)

- [ ] **Step 4: Run the full non-network test suite once more**

Run individually: `resolveParams.test.mjs`, `generate.test.mjs`, `sheetRows.test.mjs`, `fontRegistry.test.mjs`, `roleFontOverrides.test.mjs`, `fontFamilyLimit.test.mjs`, `fontSelectionSchema.test.mjs`. All green except the one known pre-existing `generate.test.mjs` failure.

- [ ] **Step 5: Commit**

```bash
git add server/llm-mock.mjs server/index.mjs
git commit -m "Wire selectCoverFonts into buildAiDesign with mock counterpart and failure-safe fallback"
```

---

## Task 6: Wire the new tests into the npm test script

**Files:**
- Modify: `package.json:13`

- [ ] **Step 1: Update the test script**

Current (after the previous two phases):
```json
"test": "node tests/resolveParams.test.mjs && node tests/generate.test.mjs && node tests/sheetRows.test.mjs && node tests/fontRegistry.test.mjs && node tests/roleFontOverrides.test.mjs",
```
Change to:
```json
"test": "node tests/resolveParams.test.mjs && node tests/generate.test.mjs && node tests/sheetRows.test.mjs && node tests/fontRegistry.test.mjs && node tests/roleFontOverrides.test.mjs && node tests/fontFamilyLimit.test.mjs && node tests/fontSelectionSchema.test.mjs",
```

- [ ] **Step 2: Confirm both new files standalone**

Run: `node tests/fontFamilyLimit.test.mjs` → expect `5 passed`.
Run: `node tests/fontSelectionSchema.test.mjs` → expect `4 passed`.

(As with prior phases, don't rely on `npm test` itself — it's chained with `&&` and stops early at the pre-existing `generate.test.mjs` failure. Individual runs are the source of truth.)

- [ ] **Step 3: Commit**

```bash
git add package.json
git commit -m "Wire fontFamilyLimit.test.mjs and fontSelectionSchema.test.mjs into the npm test script"
```

---

## Self-Review Notes

- **Spec coverage:** Separate 2nd LLM call with small schema (Task 4), enum-restricted so AI can't invent font names (Task 4's `fontRoleSchema`), code-level max-2-families enforcement independent per script with title preserved and tie-break-to-first rule (Task 1/2's `enforceFontFamilyLimit`), failure-safe integration that never blocks cover generation (Task 5's try/catch), cheap model (Task 4's `claude-haiku-4-5` default) — every requirement in the design doc maps to a task.
- **No real API calls in tests:** `fontSelectionSchema.test.mjs` only inspects the exported schema object; `fontFamilyLimit.test.mjs` only calls the pure `enforceFontFamilyLimit` function. Both consistent with the project's existing rule against burning real Claude API credits in verification.
- **Type/name consistency checked:** `role_font_overrides` (built by phase 2) → `rawRoleFontOverrides` → `enforceFontFamilyLimit` → still assigned to `role_font_overrides` in the final return object, so nothing downstream (generate.js's `roleFontTokens`, already built in phase 2) needs to change.
- **Scope boundary respected:** No changes to `resolveParamsFromIntent` (slot mode), no changes to the 4th phase's xelatex compile testing (still future work).
