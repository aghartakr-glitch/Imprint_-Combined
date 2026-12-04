// 판형 비율 상한 검증 (node tests/pageAspectRatioCap.test.mjs)
// 실측 사고 재현(run_20260724_144329): 콘텐츠가 넘칠 때 페이지 높이를 hBounds[1](320mm)
// 까지 무조건 늘려주기만 해서, 148×320mm(비율 2.16:1) 같은 비현실적인 "책 표지"가 나왔다.
// 폭 대비 최대 비율(1.8배)을 추가로 걸어, 그 이상은 페이지를 더 늘리는 대신 폰트 축소
// 단계로 넘기도록 고쳤다.
import assert from 'node:assert'
import { resolveBlocksLayout } from '../src/core/resolveParams.js'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

const BASE_DESIGN = {
  width_mm: 148, height_mm: 210,
  margin_top: 10, margin_bottom: 10, margin_left: 10, margin_right: 10,
  grid_columns: 6, grid_rows: 60, baseline_grid: 8,
  font_class: 'sans', letter_spacing: 0,
}

t('콘텐츠가 아주 많이 넘쳐도 페이지 높이는 폭의 1.8배를 넘지 않는다(실측 사고 재현)', () => {
  const blocks = Array.from({ length: 15 }, (_, i) => ({
    id: `b${i}`, content_source: 'custom', custom_text: `line ${i}`,
    column_start: 1, column_span: 6, row_start: 1 + i * 2, row_span: 2,
    text_align: 'left', font_size_pt: 40, bold: false,
  }))
  const params = resolveBlocksLayout({ ...BASE_DESIGN, blocks }, { title: 'X' })
  assert.ok(params.height_mm <= params.width_mm * 1.8 + 0.5, `height_mm=${params.height_mm}가 비율 상한을 넘음`)
})

t('콘텐츠가 정상 범위면(비율 상한에 안 걸림) 기존처럼 필요한 만큼만 늘어난다(회귀 방지)', () => {
  const blocks = [
    { id: 'title_1', content_source: 'title', column_start: 1, column_span: 6, row_start: 1, row_span: 2, text_align: 'left', font_size_pt: 24, bold: true },
    { id: 'author_1', content_source: 'author', column_start: 1, column_span: 6, row_start: 4, row_span: 1, text_align: 'left', font_size_pt: 10, bold: false },
  ]
  const params = resolveBlocksLayout({ ...BASE_DESIGN, blocks }, { title: '제목' })
  assert.equal(params.height_mm, 210)
})

console.log(`\n${pass} passed`)
