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
