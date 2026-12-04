// 블록별 color_hex 검증(2026-07-24~ 복원) (node tests/blockColorHex.test.mjs)
// 배경: 예전에 사용자 요청으로 블록별 강조색을 전면 제거하고 배경/글자 2색만 지원했으나,
// "제목은 코랄, 숫자는 주황"처럼 역할·카테고리별 hex를 직접 지정하는 요청이 다시 들어와
// 복원했다. resolveParams.js가 color_hex를 더 이상 벗겨내지 않고, generate.js가
// \color[HTML]{...}로 렌더링하는지 확인한다.
import assert from 'node:assert'
import { readFile } from 'node:fs/promises'
import { resolveBlocksLayout } from '../src/core/resolveParams.js'
import { buildRun } from '../src/core/generate.js'
import { resolveNamedColor } from '../src/core/colorPaletteRegistry.js'
import { BLOCK_COLOR_SCHEMA } from '../server/llm.mjs'

let pass = 0
const t = async (name, fn) => { await fn(); pass++; console.log(`  ✓ ${name}`) }

const BASE_DESIGN = {
  width_mm: 148, height_mm: 210, margin_top: 12, margin_bottom: 12, margin_left: 12, margin_right: 12,
  grid_columns: 6, grid_rows: 20, baseline_grid: 8, font_class: 'sans', letter_spacing: 0,
}

async function renderCoverTex(design, info) {
  const params = resolveBlocksLayout(design, info)
  const styTemplate = await readFile(new URL('../templates/cover_style_template.sty', import.meta.url), 'utf8')
  const texTemplate = await readFile(new URL('../templates/cover_template.tex', import.meta.url), 'utf8')
  const { files } = buildRun({ runId: 'run_test', info, nl: {}, params, styTemplate, texTemplate })
  return files['cover.tex']
}

await t('유효한 color_hex가 지정된 블록은 \\color[HTML]{...}로 렌더링된다', async () => {
  const design = {
    ...BASE_DESIGN,
    blocks: [
      { id: 'title_1', content_source: 'title', column_start: 1, column_span: 6, row_start: 1, row_span: 2, text_align: 'left', font_size_pt: 20, bold: true, color_hex: '#B8FF5A' },
      { id: 'num_1', content_source: 'custom', custom_text: '03:07', column_start: 1, column_span: 3, row_start: 4, row_span: 1, text_align: 'left', font_size_pt: 12, bold: false, color_hex: '#ff9e45' },
    ],
  }
  const tex = await renderCoverTex(design, { title: '테스트 제목' })
  assert.ok(tex.includes('\\color[HTML]{B8FF5A}'), 'title_1의 color_hex가 렌더링되지 않음')
  assert.ok(tex.includes('\\color[HTML]{FF9E45}'), '소문자 hex도 대문자로 정규화돼 렌더링돼야 함')
})

await t('color_hex가 없는 블록은 \\color[HTML]을 쓰지 않는다(기본 글자색 유지)', async () => {
  const design = {
    ...BASE_DESIGN,
    blocks: [
      { id: 'title_1', content_source: 'title', column_start: 1, column_span: 6, row_start: 1, row_span: 2, text_align: 'left', font_size_pt: 20, bold: true },
    ],
  }
  const tex = await renderCoverTex(design, { title: '테스트 제목' })
  assert.ok(!tex.includes('\\color[HTML]'))
})

await t('형식이 틀린 color_hex(#RRGGBB가 아님)는 무시되고 기본 글자색을 쓴다', async () => {
  const design = {
    ...BASE_DESIGN,
    blocks: [
      { id: 'title_1', content_source: 'title', column_start: 1, column_span: 6, row_start: 1, row_span: 2, text_align: 'left', font_size_pt: 20, bold: true, color_hex: 'not-a-color' },
    ],
  }
  const tex = await renderCoverTex(design, { title: '테스트 제목' })
  assert.ok(!tex.includes('\\color[HTML]'))
})

// 2026-07-24~: blocks[] 스키마에 color_hex 필드를 직접 넣었다가 "Grammar compilation
// timed out"으로 레이아웃 생성 자체가 막히는 사고가 실측돼(스키마 복잡도 상한 초과),
// 완전히 분리된 4차 호출(selectBlockColors)로 뺐다. 이 호출은 AI가 hex를 직접 만들지
// 않고 color_mention(이름 또는 사용자가 준 hex 문구)만 반환 — 실제 hex 결정은
// resolveNamedColor()가 결정론적으로 한다(selectCoverColors와 같은 원칙).
await t('BLOCK_COLOR_SCHEMA는 블록 배열 스키마와 완전히 분리돼 있고 hex enum이 없다(스키마 복잡도 최소화)', () => {
  assert.deepEqual(BLOCK_COLOR_SCHEMA.required, ['block_colors'])
  assert.deepEqual(BLOCK_COLOR_SCHEMA.properties.block_colors.items.required, ['id', 'color_mention'])
  assert.equal(BLOCK_COLOR_SCHEMA.properties.block_colors.items.properties.color_mention.type, 'string')
  assert.ok(!('enum' in BLOCK_COLOR_SCHEMA.properties.block_colors.items.properties.color_mention))
})

await t('resolveNamedColor는 사용자가 직접 준 hex를 그대로 통과시킨다(AI가 hex를 발명하지 않는다는 원칙)', () => {
  assert.equal(resolveNamedColor('#b8ff5a'), '#B8FF5A')
  assert.equal(resolveNamedColor('제목은 #FF9E45로'), '#FF9E45')
})

console.log(`\n${pass} passed`)
