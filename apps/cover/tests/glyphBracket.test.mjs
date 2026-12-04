// glyph_matrix 괄호 종류 선택(2026-07-22~) 검증 (node tests/glyphBracket.test.mjs)
import assert from 'node:assert'
import { resolveBlocksLayout } from '../src/core/resolveParams.js'
import { buildRun } from '../src/core/generate.js'
import { readFile } from 'node:fs/promises'

let pass = 0
const t = async (name, fn) => { await fn(); pass++; console.log(`  ✓ ${name}`) }

const BASE_DESIGN = {
  width_mm: 148, height_mm: 210, margin_top: 12, margin_bottom: 12, margin_left: 12, margin_right: 12,
  grid_columns: 10, grid_rows: 24, baseline_grid: 8, font_class: 'sans', letter_spacing: 0,
}

function glyphBlock(id, glyph_bracket, custom_text) {
  return {
    id, content_source: 'custom', custom_text, layout_mode: 'glyph_matrix',
    glyph_unit: 'syllable', glyph_columns: 6, glyph_bracket,
    column_start: 1, column_span: 8, row_start: 1, row_span: 4, text_align: 'left', font_size_pt: 24, bold: false,
  }
}

async function renderCoverTex(design, info) {
  const params = resolveBlocksLayout(design, info)
  const styTemplate = await readFile(new URL('../templates/cover_style_template.sty', import.meta.url), 'utf8')
  const texTemplate = await readFile(new URL('../templates/cover_template.tex', import.meta.url), 'utf8')
  const { files } = buildRun({ runId: 'run_test', info, nl: {}, params, styTemplate, texTemplate })
  return files['cover.tex']
}

await t('glyph_bracket을 지정하면 resolveBlocksLayout이 그대로 유지한다', () => {
  const design = { ...BASE_DESIGN, blocks: [glyphBlock('b1', 'angle', 'AB')] }
  const params = resolveBlocksLayout(design, { title: '제목' })
  assert.equal(params.blocks.find(b => b.id === 'b1').glyph_bracket, 'angle')
})

await t('등록 안 된 값이면 기본값(lenticular)으로 폴백한다', () => {
  const design = { ...BASE_DESIGN, blocks: [glyphBlock('b1', 'nonexistent', 'AB')] }
  const params = resolveBlocksLayout(design, { title: '제목' })
  assert.equal(params.blocks.find(b => b.id === 'b1').glyph_bracket, 'lenticular')
})

await t('glyph_bracket을 안 주면(undefined) 기본값(lenticular)이다', () => {
  const design = { ...BASE_DESIGN, blocks: [glyphBlock('b1', undefined, 'AB')] }
  const params = resolveBlocksLayout(design, { title: '제목' })
  assert.equal(params.blocks.find(b => b.id === 'b1').glyph_bracket, 'lenticular')
})

await t('curly(중괄호)는 LaTeX 그룹 구분자와 충돌하지 않도록 \\{ \\}로 이스케이프된다', async () => {
  const design = { ...BASE_DESIGN, blocks: [glyphBlock('b1', 'curly', '가')] }
  const tex = await renderCoverTex(design, { title: '제목' })
  assert.ok(tex.includes('\\{가\\}'), 'curly 괄호가 이스케이프된 형태로 안 나옴')
  assert.ok(!tex.includes('\\\\{가\\\\}'), '이중 이스케이프됨(백슬래시가 또 이스케이프됨)')
})

await t('angle(<>)/paren(())/square([])는 그대로 렌더링된다', async () => {
  const design = {
    ...BASE_DESIGN,
    blocks: [glyphBlock('b1', 'angle', 'A'), glyphBlock('b2', 'paren', 'B'), glyphBlock('b3', 'square', 'C')],
  }
  const tex = await renderCoverTex(design, { title: '제목' })
  assert.ok(tex.includes('<A>'))
  assert.ok(tex.includes('(B)'))
  assert.ok(tex.includes('[C]'))
})

await t('lenticular(기본값)는 예전과 동일하게 【】를 쓴다(회귀 방지)', async () => {
  const design = { ...BASE_DESIGN, blocks: [glyphBlock('b1', 'lenticular', '가')] }
  const tex = await renderCoverTex(design, { title: '제목' })
  assert.ok(tex.includes('【가】'))
})

console.log(`\n${pass} passed`)
