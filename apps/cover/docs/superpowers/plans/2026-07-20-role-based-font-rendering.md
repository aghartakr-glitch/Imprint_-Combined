# Role-Based Font Rendering Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `aiDesign.font_overrides = { title: {kr, en}, subtitle: {...}, author: {...}, publisher: {...} }` actually change which font renders for each of those 4 roles in the generated cover, using `FONT_REGISTRY` (built in phase 1) to resolve `font_id` strings to real font files — while blocks with no override keep rendering exactly as they do today.

**Architecture:** `resolveBlocksLayout` (in `resolveParams.js`) resolves `aiDesign.font_overrides` against `FONT_REGISTRY` into `params.role_font_overrides`, and marks each block with `role_font_override_active: true` when its role has a resolved override. `generate.js` reads `params.role_font_overrides` to build 4 new token sets (`TITLE_OVERRIDE_*`, `SUBTITLE_OVERRIDE_*`, `AUTHOR_OVERRIDE_*`, `PUBLISHER_OVERRIDE_*`) that always have a valid fallback value, and `buildOneBlockLatex` picks the override font family macro instead of the existing `\BlockSansFontSet`/`\BlockSerifFontSet` only when `b.role_font_override_active` is true. `cover_style_template.sty` declares 4 new font-family macros (`\TitleOverrideFontSet` etc.) that are always valid LaTeX, whether or not they end up used. A font with no bold file (`files.bold === null` in the registry) gets `BoldFont` set to its own regular file — this is a standard fontspec technique that prevents LaTeX's automatic bold-synthesis algorithm from kicking in, so `\bfseries` just re-renders the regular glyphs instead of a fake embolden.

**Tech Stack:** Plain ESM JavaScript, XeLaTeX/fontspec templates, this repo's plain-node test convention (`node:assert` + local `t()` helper, see `tests/generate.test.mjs`).

---

## File Structure

- **Modify:** `src/core/resolveParams.js` — import `FONT_REGISTRY`; in `resolveBlocksLayout`, resolve `aiDesign.font_overrides` into `role_font_overrides` and mark blocks.
- **Modify:** `src/core/generate.js` — add `roleFontTokens(params, role)`; wire its output into `buildTokens`; update `buildOneBlockLatex` to pick the override font set when active.
- **Modify:** `templates/cover_style_template.sty` — add 4 new font-family declarations (Title/Subtitle/Author/Publisher Override).
- **Create:** `tests/roleFontOverrides.test.mjs` — covers the resolveParams.js resolution logic and the generate.js token output.
- **Modify:** `package.json:13` — add the new test file to the `"test"` script.

---

## Task 1: Write the failing tests

**Files:**
- Test: `C:\Users\mjungpk\Desktop\Imprint(Cover)\tests\roleFontOverrides.test.mjs` (create)

- [ ] **Step 1: Write the test file**

```js
// 역할별 서체 오버라이드 검증 (node tests/roleFontOverrides.test.mjs)
import assert from 'node:assert'
import { resolveBlocksLayout } from '../src/core/resolveParams.js'
import { buildTokens } from '../src/core/generate.js'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

const BASE_DESIGN = {
  width_mm: 148, height_mm: 210,
  margin_top: 16, margin_bottom: 18, margin_left: 16, margin_right: 16,
  grid_columns: 6, grid_rows: 8, baseline_grid: 13,
  font_class: 'sans', letter_spacing: 0,
  blocks: [
    { id: 'title_1', content_source: 'title', column_start: 1, column_span: 6, row_start: 1, row_span: 1, text_align: 'left', font_size_pt: 40, bold: true },
    { id: 'subtitle_1', content_source: 'subtitle', column_start: 1, column_span: 6, row_start: 2, row_span: 1, text_align: 'left', font_size_pt: 18, bold: false },
    { id: 'author_1', content_source: 'author', column_start: 1, column_span: 6, row_start: 7, row_span: 1, text_align: 'left', font_size_pt: 12, bold: false },
  ],
}

t('resolveBlocksLayout: font_overrides가 없으면 role_font_overrides가 비어있다', () => {
  const params = resolveBlocksLayout(BASE_DESIGN, { title: '제목', subtitle: '부제', author: '저자' })
  assert.deepEqual(params.role_font_overrides, {})
  const titleBlock = params.blocks.find((b) => b.role === 'title')
  assert.ok(!titleBlock.role_font_override_active)
})

t('resolveBlocksLayout: title에 font_overrides가 있으면 role_font_overrides.title에 실제 레지스트리 항목이 들어간다', () => {
  const design = { ...BASE_DESIGN, font_overrides: { title: { kr: 'nanum_myeongjo', en: 'garamond' } } }
  const params = resolveBlocksLayout(design, { title: '제목', subtitle: '부제', author: '저자' })
  assert.equal(params.role_font_overrides.title.kr.font_id, 'nanum_myeongjo')
  assert.equal(params.role_font_overrides.title.en.font_id, 'garamond')
  assert.ok(!params.role_font_overrides.subtitle)
  const titleBlock = params.blocks.find((b) => b.role === 'title')
  const subtitleBlock = params.blocks.find((b) => b.role === 'subtitle')
  assert.ok(titleBlock.role_font_override_active)
  assert.ok(!subtitleBlock.role_font_override_active)
})

t('resolveBlocksLayout: 존재하지 않는 font_id는 조용히 무시되고(폴백) role_font_overrides에 안 들어간다', () => {
  const design = { ...BASE_DESIGN, font_overrides: { author: { kr: 'no_such_font_id', en: 'also_missing' } } }
  const params = resolveBlocksLayout(design, { title: '제목', subtitle: '부제', author: '저자' })
  assert.ok(!params.role_font_overrides.author)
  const authorBlock = params.blocks.find((b) => b.role === 'author')
  assert.ok(!authorBlock.role_font_override_active)
})

t('resolveBlocksLayout: 한쪽 언어만 지정해도 그 역할은 활성화된다', () => {
  const design = { ...BASE_DESIGN, font_overrides: { subtitle: { en: 'helvetica_neue' } } }
  const params = resolveBlocksLayout(design, { title: '제목', subtitle: '부제', author: '저자' })
  assert.equal(params.role_font_overrides.subtitle.en.font_id, 'helvetica_neue')
  assert.equal(params.role_font_overrides.subtitle.kr, null)
})

t('buildTokens: title override가 있으면 TITLE_OVERRIDE_FONT_FILE_* 토큰이 실제 폰트 파일을 가리킨다', () => {
  const design = { ...BASE_DESIGN, font_overrides: { title: { kr: 'nanum_myeongjo', en: 'garamond' } } }
  const params = resolveBlocksLayout(design, { title: '제목', subtitle: '부제', author: '저자' })
  const tokens = buildTokens({ title: '제목' }, params)
  assert.equal(tokens.TITLE_OVERRIDE_FONT_FILE_KR, 'NanumMyeongjo-Regular')
  assert.equal(tokens.TITLE_OVERRIDE_FONT_FILE_KR_EXT, 'otf')
  assert.equal(tokens.TITLE_OVERRIDE_FONT_FILE_EN, 'AGaramond-Regular')
})

t('buildTokens: override가 없는 역할의 토큰은 undefinedpt 없이 기본값으로 채워진다', () => {
  const params = resolveBlocksLayout(BASE_DESIGN, { title: '제목', subtitle: '부제', author: '저자' })
  const tokens = buildTokens({ title: '제목' }, params)
  assert.ok(tokens.SUBTITLE_OVERRIDE_FONT_FILE_KR)
  assert.ok(!String(tokens.SUBTITLE_OVERRIDE_FONT_FILE_KR).includes('undefined'))
})

t('buildTokens: bold 파일이 없는 폰트(song_myung)를 오버라이드하면 BOLD 토큰이 REGULAR와 같은 파일을 가리킨다(인위 합성 방지)', () => {
  const design = { ...BASE_DESIGN, font_overrides: { title: { kr: 'song_myung' } } }
  const params = resolveBlocksLayout(design, { title: '제목', subtitle: '부제', author: '저자' })
  const tokens = buildTokens({ title: '제목' }, params)
  assert.equal(tokens.TITLE_OVERRIDE_FONT_FILE_KR, 'SongMyung-Regular')
  assert.equal(tokens.TITLE_OVERRIDE_FONT_FILE_KR_BOLD, 'SongMyung-Regular')
})

console.log(`\n${pass} passed`)
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tests/roleFontOverrides.test.mjs`
Expected: FAIL — `resolveBlocksLayout` doesn't produce `role_font_overrides` yet, so the first assertion (`assert.deepEqual(params.role_font_overrides, {})`) throws because `params.role_font_overrides` is `undefined`.

---

## Task 2: Implement the `resolveParams.js` resolution logic

**Files:**
- Modify: `src/core/resolveParams.js:16` (import) and `src/core/resolveParams.js:1134-1161` (inside `resolveBlocksLayout`, right before the `return` statement)

- [ ] **Step 1: Add `FONT_REGISTRY` to the existing import**

Find this line (line 16):
```js
import { FONT_CHOICES_EN, FONT_CHOICES_KR } from './fontRegistry.js'
```
Replace with:
```js
import { FONT_CHOICES_EN, FONT_CHOICES_KR, FONT_REGISTRY } from './fontRegistry.js'
```

- [ ] **Step 2: Insert the role-override resolution logic**

Find this block (currently around line 1134-1144):
```js
  // LLM이 font_choice_en/kr로 실제 서로 다른 서체(Futura, Gotham, Didot 등)를 고르면
  // block 렌더링(sans/serif 슬롯 중 font_class에 해당하는 쪽)에 그 폰트를 쓴다.
  // 지정이 없거나 목록에 없는 값이면 기존 EN-Sans/EN-Serif 기본값을 그대로 쓴다.
  const chosenEn = FONT_CHOICES_EN[aiDesign.font_choice_en] || null
  const chosenKr = FONT_CHOICES_KR[aiDesign.font_choice_kr] || null
  const block_font_override = (chosenEn || chosenKr) ? {
    class: font_class, // 'sans' 또는 'serif' — 이 클래스 슬롯에만 오버라이드 적용
    en: chosenEn,
    kr: chosenKr,
  } : null
```

Insert this new block immediately **after** it (before the `return` statement):

```js
  // 역할별 서체 오버라이드(2026-07-20~) — aiDesign.font_overrides가 있으면 title/subtitle/
  // author/publisher 각각 다른 서체를 쓸 수 있다. 위 block_font_override(클래스 전체 단위)와
  // 달리 역할 하나만 바뀐다. AI가 이 값을 직접 고르는 로직은 3단계 몫 — 여기서는 값이 오면
  // FONT_REGISTRY에서 실제 파일을 찾아 반영만 한다. 존재하지 않는 font_id는 조용히
  // 무시한다(LLM이 없는 이름을 만들어내도 전체 생성이 깨지지 않도록).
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
  const blocksWithFontOverrides = correctedBlocks.map((b) => (
    role_font_overrides[b.role] ? { ...b, role_font_override_active: true } : b
  ))
```

- [ ] **Step 3: Return the new fields**

Find the `return` statement (currently around line 1145-1161):
```js
  return {
    width_mm: W, height_mm: H,
    margin_top, margin_bottom, margin_left, margin_right,
    grid_columns, grid_rows, baseline_grid,
    font_class, letter_spacing, font_strategy, font_mix_pattern,
    paper_color_pantone: 'PANTONE White', paper_color_hex,
    text_color_hex, author_color_hex,
    font_family_kr: chosenKr ? aiDesign.font_choice_kr : fontPick.kr,
    font_family_en: chosenEn ? aiDesign.font_choice_en : fontPick.en,
    block_font_override,
    fonts_dir: '.',
    font_class_title: font_class,
    blocks: correctedBlocks,
  }
```
Replace the `block_font_override,` / `blocks: correctedBlocks,` lines so the object becomes:
```js
  return {
    width_mm: W, height_mm: H,
    margin_top, margin_bottom, margin_left, margin_right,
    grid_columns, grid_rows, baseline_grid,
    font_class, letter_spacing, font_strategy, font_mix_pattern,
    paper_color_pantone: 'PANTONE White', paper_color_hex,
    text_color_hex, author_color_hex,
    font_family_kr: chosenKr ? aiDesign.font_choice_kr : fontPick.kr,
    font_family_en: chosenEn ? aiDesign.font_choice_en : fontPick.en,
    block_font_override,
    role_font_overrides,
    fonts_dir: '.',
    font_class_title: font_class,
    blocks: blocksWithFontOverrides,
  }
```

(Only two lines actually change: `blocks: correctedBlocks,` → `blocks: blocksWithFontOverrides,`, plus the new `role_font_overrides,` line added. Everything else in the return object stays exactly as it was — don't reformat unrelated lines.)

- [ ] **Step 4: Run the test file again**

Run: `node tests/roleFontOverrides.test.mjs`
Expected: the first 4 tests (all `resolveBlocksLayout: ...`) now PASS. The last 3 tests (`buildTokens: ...`) still FAIL, because `generate.js` doesn't read `role_font_overrides` yet — this is expected at this point in the plan.

- [ ] **Step 5: Commit**

```bash
git add src/core/resolveParams.js tests/roleFontOverrides.test.mjs
git commit -m "Resolve aiDesign.font_overrides into role_font_overrides via FONT_REGISTRY"
```

---

## Task 3: Implement the `generate.js` rendering logic

**Files:**
- Modify: `src/core/generate.js:196-217` (add `roleFontTokens` function next to existing `blockFontTokens`)
- Modify: `src/core/generate.js:294-303` (inside `buildOneBlockLatex`, the `fontSet` selection)
- Modify: `src/core/generate.js:436-438` (inside `buildTokens`, wire the new tokens in)

- [ ] **Step 1: Add `roleFontTokens` right after the existing `blockFontTokens` function**

Find the end of `blockFontTokens` (currently ends at line 217):
```js
  out.BLOCK_LETTER_SPACING = letterSpacing
  return out
}
```

Insert this new function immediately after it:

```js
// 역할별(title/subtitle/author/publisher) 서체 오버라이드 토큰(2026-07-20~) — params.
// role_font_overrides에 해당 역할이 있으면 그 폰트 파일로, 없으면 표지 기본 font_class
// (sans 또는 serif)의 기본 파일로 채운다. 오버라이드가 없는 역할도 토큰 자체는 항상
// 채워야 .sty의 매크로 정의가 깨지지 않는다(blockFontTokens와 같은 이유).
// bold 파일이 없는 폰트(files.bold === null)는 BOLD 토큰에 REGULAR와 같은 파일명을 넣는다
// — fontspec은 BoldFont가 명시돼 있으면(같은 파일이어도) 자동 임의 강조(embolden)를 하지
// 않으므로, 존재하지 않는 굵기를 LaTeX가 인위적으로 합성하는 사고를 막는다.
const ROLE_OVERRIDE_TOKEN_PREFIX = {
  title: 'TITLE_OVERRIDE', subtitle: 'SUBTITLE_OVERRIDE', author: 'AUTHOR_OVERRIDE', publisher: 'PUBLISHER_OVERRIDE',
}
function roleFontTokens(params, role) {
  const prefix = ROLE_OVERRIDE_TOKEN_PREFIX[role]
  const override = params.role_font_overrides?.[role]
  const fallbackClass = params.font_class === 'serif' ? 'serif' : 'sans'
  const fallback = FONT_FILES[fallbackClass]
  const krEntry = override?.kr || null
  const enEntry = override?.en || null
  return {
    [`${prefix}_FONT_FILE_KR`]: krEntry ? krEntry.files.regular.file : fallback.krFile,
    [`${prefix}_FONT_FILE_KR_EXT`]: krEntry ? krEntry.files.regular.ext : fallback.krExt,
    [`${prefix}_FONT_FILE_KR_BOLD`]: krEntry ? (krEntry.files.bold ? krEntry.files.bold.file : krEntry.files.regular.file) : fallback.krBold,
    [`${prefix}_FONT_FILE_EN`]: enEntry ? enEntry.files.regular.file : fallback.enFile,
    [`${prefix}_FONT_FILE_EN_EXT`]: enEntry ? enEntry.files.regular.ext : fallback.enExt,
    [`${prefix}_FONT_FILE_EN_BOLD`]: enEntry ? (enEntry.files.bold ? enEntry.files.bold.file : enEntry.files.regular.file) : fallback.enBold,
  }
}
```

- [ ] **Step 2: Update `buildOneBlockLatex`'s font-set selection**

Find (currently around line 298-300):
```js
  const fontSet = b.font_class === 'mono' ? '\\BlockMonoFontSet '
    : b.font_class === 'serif' ? '\\BlockSerifFontSet '
    : '\\BlockSansFontSet '
```

Replace with:
```js
  const ROLE_OVERRIDE_FONT_SET = {
    title: '\\TitleOverrideFontSet ', subtitle: '\\SubtitleOverrideFontSet ',
    author: '\\AuthorOverrideFontSet ', publisher: '\\PublisherOverrideFontSet ',
  }
  const fontSet = b.role_font_override_active && ROLE_OVERRIDE_FONT_SET[b.role]
    ? ROLE_OVERRIDE_FONT_SET[b.role]
    : b.font_class === 'mono' ? '\\BlockMonoFontSet '
    : b.font_class === 'serif' ? '\\BlockSerifFontSet '
    : '\\BlockSansFontSet '
```

- [ ] **Step 3: Wire `roleFontTokens` into `buildTokens`'s blocks-mode branch**

Find (currently around line 433-438):
```js
    // blocks 모드(2026-06-30~) — p.blocks가 있으면(AI가 새 자유배치 스키마로 응답) 옛
    // 슬롯형 섹션(위 TITLE/SUBTITLE/...) 대신 이 토큰들을 쓴다. cover_template.tex가
    // BLOCKS_MODE 플래그로 둘 중 하나만 렌더링한다.
    ...(Array.isArray(p.blocks) && p.blocks.length > 0
      ? { BLOCKS_MODE: '1', BLOCKS_MODE_OFF: '0', TEXT_BLOCKS_LATEX: buildBlocksLatex(p), ...blockFontTokens(p) }
      : { BLOCKS_MODE: '0', BLOCKS_MODE_OFF: '1', TEXT_BLOCKS_LATEX: '', ...blockFontTokens(p) }),
  }
}
```

Replace with:
```js
    // blocks 모드(2026-06-30~) — p.blocks가 있으면(AI가 새 자유배치 스키마로 응답) 옛
    // 슬롯형 섹션(위 TITLE/SUBTITLE/...) 대신 이 토큰들을 쓴다. cover_template.tex가
    // BLOCKS_MODE 플래그로 둘 중 하나만 렌더링한다.
    ...(Array.isArray(p.blocks) && p.blocks.length > 0
      ? { BLOCKS_MODE: '1', BLOCKS_MODE_OFF: '0', TEXT_BLOCKS_LATEX: buildBlocksLatex(p), ...blockFontTokens(p) }
      : { BLOCKS_MODE: '0', BLOCKS_MODE_OFF: '1', TEXT_BLOCKS_LATEX: '', ...blockFontTokens(p) }),
    // 역할별(title/subtitle/author/publisher) 서체 오버라이드 토큰 — blocks 모드 여부와
    // 무관하게 항상 채운다(오버라이드 없어도 기본값이 필요하므로 blockFontTokens와 동일한 이유).
    ...roleFontTokens(p, 'title'),
    ...roleFontTokens(p, 'subtitle'),
    ...roleFontTokens(p, 'author'),
    ...roleFontTokens(p, 'publisher'),
  }
}
```

- [ ] **Step 4: Run the test file again**

Run: `node tests/roleFontOverrides.test.mjs`
Expected: all 7 tests PASS.

- [ ] **Step 5: Run the rest of the suite to check for regressions**

Run each individually:
```
node tests/resolveParams.test.mjs
node tests/generate.test.mjs
node tests/sheetRows.test.mjs
node tests/fontRegistry.test.mjs
```
Expected: `resolveParams.test.mjs`, `sheetRows.test.mjs`, `fontRegistry.test.mjs` pass. `generate.test.mjs` fails on the same pre-existing, unrelated assertion documented in the previous plan (`docs/superpowers/plans/2026-07-20-font-curation-registry.md`) — confirm it's still that one specific failure and not a new one caused by this task's changes.

- [ ] **Step 6: Commit**

```bash
git add src/core/generate.js tests/roleFontOverrides.test.mjs
git commit -m "Render role-based font overrides (title/subtitle/author/publisher) in blocks mode"
```

---

## Task 4: Add the 4 font-family macros to the `.sty` template

**Files:**
- Modify: `templates/cover_style_template.sty` (insert after the existing `BlockSerifFontSet` declaration, before the `BlockMonoFace` comment)

- [ ] **Step 1: Read the current template**

Read `templates/cover_style_template.sty` in full first (it's short, ~127 lines) to find the exact surrounding text — this plan was written against the version described in the phase-1 design doc; confirm the `BlockSerifFontSet`/`BlockMonoFace` section still matches before editing.

- [ ] **Step 2: Insert the 4 new font-family declarations**

Find this section (originally around lines 88-94):
```latex
\newfontfamily\BlockSerifENFace{{{BLOCK_SERIF_FONT_FILE_EN}}}[Path={{{FONTS_DIR}}/}, Extension=.{{BLOCK_SERIF_FONT_FILE_EN_EXT}}, BoldFont={{{BLOCK_SERIF_FONT_FILE_EN_BOLD}}}, LetterSpace={{BLOCK_LETTER_SPACING}}]
\newCJKfontfamily\BlockSerifKRFace{{{BLOCK_SERIF_FONT_FILE_KR}}}[Path={{{FONTS_DIR}}/}, Extension=.{{BLOCK_SERIF_FONT_FILE_KR_EXT}}, BoldFont={{{BLOCK_SERIF_FONT_FILE_KR_BOLD}}}, LetterSpace={{BLOCK_LETTER_SPACING}}]
\newcommand{\BlockSerifFontSet}{\BlockSerifENFace\BlockSerifKRFace}

% 모노스페이스 폰트 — scatter mono 모드용
\newfontfamily\BlockMonoFace{Courier New}[Scale=0.95, LetterSpace=0]
\newcommand{\BlockMonoFontSet}{\BlockMonoFace}
```

Insert the following block between `\newcommand{\BlockSerifFontSet}{...}` and the `% 모노스페이스 폰트` comment:

```latex
% ── 역할별(title/subtitle/author/publisher) 서체 오버라이드(2026-07-20~) ──────────
% 표지 전체의 sans/serif 기본값과 별개로, 이 4개 역할만 독립적으로 다른 서체를 쓸 수
% 있다. 오버라이드가 없을 때도 generate.js의 roleFontTokens()가 표지 기본값과 같은
% 파일명을 채워두므로, 이 매크로들은 오버라이드 여부와 무관하게 항상 유효하다.
\newfontfamily\TitleOverrideENFace{{{TITLE_OVERRIDE_FONT_FILE_EN}}}[Path={{{FONTS_DIR}}/}, Extension=.{{TITLE_OVERRIDE_FONT_FILE_EN_EXT}}, BoldFont={{{TITLE_OVERRIDE_FONT_FILE_EN_BOLD}}}, LetterSpace={{BLOCK_LETTER_SPACING}}]
\newCJKfontfamily\TitleOverrideKRFace{{{TITLE_OVERRIDE_FONT_FILE_KR}}}[Path={{{FONTS_DIR}}/}, Extension=.{{TITLE_OVERRIDE_FONT_FILE_KR_EXT}}, BoldFont={{{TITLE_OVERRIDE_FONT_FILE_KR_BOLD}}}, LetterSpace={{BLOCK_LETTER_SPACING}}]
\newcommand{\TitleOverrideFontSet}{\TitleOverrideENFace\TitleOverrideKRFace}

\newfontfamily\SubtitleOverrideENFace{{{SUBTITLE_OVERRIDE_FONT_FILE_EN}}}[Path={{{FONTS_DIR}}/}, Extension=.{{SUBTITLE_OVERRIDE_FONT_FILE_EN_EXT}}, BoldFont={{{SUBTITLE_OVERRIDE_FONT_FILE_EN_BOLD}}}, LetterSpace={{BLOCK_LETTER_SPACING}}]
\newCJKfontfamily\SubtitleOverrideKRFace{{{SUBTITLE_OVERRIDE_FONT_FILE_KR}}}[Path={{{FONTS_DIR}}/}, Extension=.{{SUBTITLE_OVERRIDE_FONT_FILE_KR_EXT}}, BoldFont={{{SUBTITLE_OVERRIDE_FONT_FILE_KR_BOLD}}}, LetterSpace={{BLOCK_LETTER_SPACING}}]
\newcommand{\SubtitleOverrideFontSet}{\SubtitleOverrideENFace\SubtitleOverrideKRFace}

\newfontfamily\AuthorOverrideENFace{{{AUTHOR_OVERRIDE_FONT_FILE_EN}}}[Path={{{FONTS_DIR}}/}, Extension=.{{AUTHOR_OVERRIDE_FONT_FILE_EN_EXT}}, BoldFont={{{AUTHOR_OVERRIDE_FONT_FILE_EN_BOLD}}}, LetterSpace={{BLOCK_LETTER_SPACING}}]
\newCJKfontfamily\AuthorOverrideKRFace{{{AUTHOR_OVERRIDE_FONT_FILE_KR}}}[Path={{{FONTS_DIR}}/}, Extension=.{{AUTHOR_OVERRIDE_FONT_FILE_KR_EXT}}, BoldFont={{{AUTHOR_OVERRIDE_FONT_FILE_KR_BOLD}}}, LetterSpace={{BLOCK_LETTER_SPACING}}]
\newcommand{\AuthorOverrideFontSet}{\AuthorOverrideENFace\AuthorOverrideKRFace}

\newfontfamily\PublisherOverrideENFace{{{PUBLISHER_OVERRIDE_FONT_FILE_EN}}}[Path={{{FONTS_DIR}}/}, Extension=.{{PUBLISHER_OVERRIDE_FONT_FILE_EN_EXT}}, BoldFont={{{PUBLISHER_OVERRIDE_FONT_FILE_EN_BOLD}}}, LetterSpace={{BLOCK_LETTER_SPACING}}]
\newCJKfontfamily\PublisherOverrideKRFace{{{PUBLISHER_OVERRIDE_FONT_FILE_KR}}}[Path={{{FONTS_DIR}}/}, Extension=.{{PUBLISHER_OVERRIDE_FONT_FILE_KR_EXT}}, BoldFont={{{PUBLISHER_OVERRIDE_FONT_FILE_KR_BOLD}}}, LetterSpace={{BLOCK_LETTER_SPACING}}]
\newcommand{\PublisherOverrideFontSet}{\PublisherOverrideENFace\PublisherOverrideKRFace}

```

- [ ] **Step 3: Verify strict template substitution still passes**

The existing test `tests/generate.test.mjs` ("buildRun: 실제 템플릿이 토큰 없이 완전 치환된다") already calls `fillTemplate` in strict mode against the real `.sty`/`.tex` templates and throws if any `{{TOKEN}}` is left unfilled. Run:
```
node tests/generate.test.mjs
```
Expected: the same single pre-existing failure at line 70 (title-wrap assertion) — no NEW failure about unfilled `{{TITLE_OVERRIDE_...}}` tokens. If a new "치환되지 않은 토큰" error appears mentioning any `OVERRIDE` token name, it means Task 3's `roleFontTokens` wiring or this template edit has a naming mismatch — cross-check the token prefix names against `ROLE_OVERRIDE_TOKEN_PREFIX` in `generate.js` exactly.

- [ ] **Step 4: Commit**

```bash
git add templates/cover_style_template.sty
git commit -m "Add per-role font-family macros (Title/Subtitle/Author/Publisher Override) to cover_style_template.sty"
```

---

## Task 5: Wire the new test into the npm test script

**Files:**
- Modify: `package.json:13`

- [ ] **Step 1: Update the test script**

Current (after phase 1's Task 4):
```json
"test": "node tests/resolveParams.test.mjs && node tests/generate.test.mjs && node tests/sheetRows.test.mjs && node tests/fontRegistry.test.mjs",
```
Change to:
```json
"test": "node tests/resolveParams.test.mjs && node tests/generate.test.mjs && node tests/sheetRows.test.mjs && node tests/fontRegistry.test.mjs && node tests/roleFontOverrides.test.mjs",
```

- [ ] **Step 2: Run `node tests/roleFontOverrides.test.mjs` standalone one more time to confirm it's still green**

Run: `node tests/roleFontOverrides.test.mjs`
Expected: `7 passed`.

(Do not rely on `npm test` itself to prove this — it's chained with `&&` and will still stop early at the pre-existing `generate.test.mjs` failure, same as noted in the phase-1 plan. Run each file individually as the source of truth until that pre-existing issue is fixed separately.)

- [ ] **Step 3: Commit**

```bash
git add package.json
git commit -m "Wire roleFontOverrides.test.mjs into the npm test script"
```

---

## Self-Review Notes

- **Spec coverage:** Every requirement in `docs/superpowers/specs/2026-07-20-role-based-font-rendering-design.md` has a corresponding task: role resolution + fallback + silent-ignore-on-bad-id (Task 2), token generation + bold-synthesis prevention (Task 3), always-valid `.sty` macros (Task 4), test wiring (Task 5).
- **Scope boundary respected:** No AI-selection logic added (that's phase 3), no family-count validation added (also phase 3), slot-mode (`resolveParamsFromIntent`) untouched, `keywords`/`summary`/`custom` roles untouched (they keep using `font_class` as before).
- **Type/name consistency checked:** `role_font_overrides` (resolveParams.js) → `params.role_font_overrides` (generate.js) → `ROLE_OVERRIDE_TOKEN_PREFIX` keys (`title`/`subtitle`/`author`/`publisher`) all match; `role_font_override_active` is the single flag name used both when set (Task 2) and when read (Task 3) — no `roleFontOverrideActive` vs `role_font_override_active` mismatches.
- **Known pre-existing failure, not touched:** `generate.test.mjs` line 70 (title-wrap assertion) predates this work (confirmed at commit `c31845a` during the phase-1 plan) and stays out of scope here too.
