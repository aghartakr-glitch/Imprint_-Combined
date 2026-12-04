// 실측 버그 수정 검증: AI가 제목/부제/저자/출판사 텍스트를 content_source: 'custom'
// 블록으로 쪼개서 보내는 경우(174237, 174419 실행에서 실측됨), 텍스트가 info.title 등과
// 일치하면 role을 그 역할로 보정해 서체 오버라이드가 실제로 적용되는지 검증한다.
// (node tests/customBlockRoleReconciliation.test.mjs)
import assert from 'node:assert'
import { resolveBlocksLayout, validateTitleCompleteness } from '../src/core/resolveParams.js'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

const BASE = {
  width_mm: 148, height_mm: 210,
  margin_top: 16, margin_bottom: 18, margin_left: 16, margin_right: 16,
  grid_columns: 6, grid_rows: 8, baseline_grid: 13,
  font_class: 'serif', letter_spacing: 0,
}

t('제목이 여러 custom 블록으로 쪼개져도(실측: run_20260720_174237), 텍스트가 info.title의 일부면 role이 title로 보정된다', () => {
  const design = {
    ...BASE,
    font_overrides: { title: { kr: 'diphylleia', en: 'garamond' } },
    blocks: [
      { id: 'title_1', content_source: 'custom', custom_text: '식물이 잠든', column_start: 1, column_span: 6, row_start: 1, row_span: 1, text_align: 'left', font_size_pt: 28, bold: false },
      { id: 'title_2', content_source: 'custom', custom_text: '동안', column_start: 1, column_span: 6, row_start: 2, row_span: 1, text_align: 'left', font_size_pt: 28, bold: false },
    ],
  }
  const params = resolveBlocksLayout(design, { title: '식물이 잠든 동안' })
  const b1 = params.blocks.find((b) => b.id === 'title_1')
  const b2 = params.blocks.find((b) => b.id === 'title_2')
  assert.equal(b1.role, 'title')
  assert.equal(b2.role, 'title')
  assert.ok(b1.role_font_override_active)
  assert.ok(b2.role_font_override_active)
})

t('저자와 무관한 custom 블록(실측: run_20260720_174419류 장식 텍스트)은 role이 그대로 custom으로 남는다', () => {
  const design = {
    ...BASE,
    font_overrides: { title: { kr: 'diphylleia' } },
    blocks: [
      { id: 'top_coord', content_source: 'custom', custom_text: '35°33′N', column_start: 1, column_span: 6, row_start: 1, row_span: 1, text_align: 'left', font_size_pt: 8, bold: false },
    ],
  }
  const params = resolveBlocksLayout(design, { title: '잔향의 지도' })
  const b = params.blocks.find((b) => b.id === 'top_coord')
  assert.equal(b.role, 'custom')
  assert.ok(!b.role_font_override_active)
})

t('완전히 일치하는 custom 블록(단일 조각)도 author로 보정된다', () => {
  const design = {
    ...BASE,
    font_overrides: { author: { kr: 'ibm_plex_sans_kr' } },
    blocks: [
      { id: 'writer_name', content_source: 'custom', custom_text: '서유진', column_start: 1, column_span: 6, row_start: 1, row_span: 1, text_align: 'left', font_size_pt: 9, bold: false },
    ],
  }
  const params = resolveBlocksLayout(design, { title: '제목', author: '서유진' })
  const b = params.blocks.find((b) => b.id === 'writer_name')
  assert.equal(b.role, 'author')
  assert.ok(b.role_font_override_active)
})

t('원래 content_source가 title/subtitle/author/publisher면(보정 필요 없음) 그대로 유지된다', () => {
  const design = {
    ...BASE,
    font_overrides: { title: { kr: 'diphylleia' } },
    blocks: [
      { id: 'title_1', content_source: 'title', column_start: 1, column_span: 6, row_start: 1, row_span: 1, text_align: 'left', font_size_pt: 28, bold: false },
    ],
  }
  const params = resolveBlocksLayout(design, { title: '제목' })
  const b = params.blocks.find((b) => b.id === 'title_1')
  assert.equal(b.role, 'title')
  assert.ok(b.role_font_override_active)
})

// 2026-07-24~: 실측 사고 재현(같은 제목으로 2회 연속 실패) — AI가 스타일링을 위해
// 제목 조각을 괄호로 감싸면("(OTHER)") 원문 info.title("OTHER / SIGNALS")과의 정확한
// substring 비교가 괄호 문자 때문에 실패해 role이 'custom'으로 남고, 그 결과
// validateTitleCompleteness의 title 전용 스캔에서 그 조각이 통째로 빠져 TITLE_INCOMPLETE
// 오탐(사실은 실제로 존재하는데 없다고 잘못 판단)이 났다.
t('괄호로 감싸진 제목 조각("(OTHER)")도 원문과 매칭해 title로 보정된다(실측 사고 재현)', () => {
  const design = {
    ...BASE,
    blocks: [
      { id: 'title_paren', content_source: 'custom', custom_text: '(OTHER)', column_start: 1, column_span: 6, row_start: 1, row_span: 1, text_align: 'left', font_size_pt: 30, bold: true },
      { id: 'title_slash', content_source: 'custom', custom_text: '/', column_start: 1, column_span: 6, row_start: 2, row_span: 1, text_align: 'left', font_size_pt: 30, bold: true },
      { id: 'title_signals', content_source: 'custom', custom_text: 'SIGNALS', column_start: 1, column_span: 6, row_start: 3, row_span: 1, text_align: 'left', font_size_pt: 30, bold: true },
    ],
  }
  const params = resolveBlocksLayout(design, { title: 'OTHER / SIGNALS' })
  assert.equal(params.blocks.find((b) => b.id === 'title_paren').role, 'title')
  assert.equal(params.blocks.find((b) => b.id === 'title_slash').role, 'title')
  assert.equal(params.blocks.find((b) => b.id === 'title_signals').role, 'title')
})

// 2026-07-24~: 실측 사고 재현(같은 제목 "TENDER MACHINES & SMALL ERRORS"로 2회 연속 실패) —
// role 보정 비교에 LaTeX 이스케이프를 거친 텍스트("\& SMALL ERRORS")를 썼는데, 비교
// 대상인 info.title은 이스케이프 안 된 원문("& SMALL ERRORS")이라 substring 비교가
// 백슬래시 하나 때문에 항상 실패해 role이 'custom'으로 남았다. &, %, #, _, $ 등 LaTeX
// 특수문자가 낀 제목 조각마다 재현되는 구조적 버그였다.
t('LaTeX 특수문자(&)가 낀 제목 조각도 이스케이프 전 원문으로 비교해 title로 보정된다(실측 사고 재현)', () => {
  const design = {
    ...BASE,
    blocks: [
      { id: 'title_line1', content_source: 'custom', custom_text: 'TENDER MACHINES', column_start: 1, column_span: 6, row_start: 1, row_span: 1, text_align: 'left', font_size_pt: 24, bold: true },
      { id: 'title_line2', content_source: 'custom', custom_text: '& SMALL ERRORS', column_start: 1, column_span: 6, row_start: 2, row_span: 1, text_align: 'left', font_size_pt: 24, bold: true },
    ],
  }
  const params = resolveBlocksLayout(design, { title: 'TENDER MACHINES & SMALL ERRORS' })
  assert.equal(params.blocks.find((b) => b.id === 'title_line1').role, 'title')
  assert.equal(params.blocks.find((b) => b.id === 'title_line2').role, 'title')
  assert.doesNotThrow(() => validateTitleCompleteness('TENDER MACHINES & SMALL ERRORS', params.blocks))
})

// 2026-07-24~: 실측 사고 재현(run_20260724_123316) — DungGeunMo 한 서체로 전부 통일하라는
// reference_style이었는데도, 제목과 무관한 순수 custom 블록(커서 "|", 시각 "03:07", 시스템
// 문구)은 role_font_overrides에 자기 자리가 없어 무조건 기본 서체(KR-Sans-Regular)로
// 렌더링됐다 — title/author 오버라이드까지 합쳐 실제로는 서체가 3~4종으로 늘어났다.
// unify_custom_with_title 플래그가 켜지면 이 블록들도 title의 오버라이드를 물려받아야 한다.
t('unify_custom_with_title이 true면 제목과 무관한 custom 블록도 title 서체를 물려받는다(실측 사고 재현)', () => {
  const design = {
    ...BASE,
    font_overrides: { title: { kr: 'diphylleia' } },
    unify_custom_with_title: true,
    blocks: [
      { id: 'cursor', content_source: 'custom', custom_text: '|', column_start: 1, column_span: 1, row_start: 1, row_span: 1, text_align: 'left', font_size_pt: 28, bold: false },
    ],
  }
  const params = resolveBlocksLayout(design, { title: '제목' })
  const b = params.blocks.find((b) => b.id === 'cursor')
  assert.equal(b.role, 'custom')
  assert.ok(b.role_font_override_active)
})

t('unify_custom_with_title이 없거나 false면(기본값) custom 블록은 그대로 기본 서체를 쓴다(회귀 방지)', () => {
  const design = {
    ...BASE,
    font_overrides: { title: { kr: 'diphylleia' } },
    blocks: [
      { id: 'cursor', content_source: 'custom', custom_text: '|', column_start: 1, column_span: 1, row_start: 1, row_span: 1, text_align: 'left', font_size_pt: 28, bold: false },
    ],
  }
  const params = resolveBlocksLayout(design, { title: '제목' })
  const b = params.blocks.find((b) => b.id === 'cursor')
  assert.equal(b.role, 'custom')
  assert.ok(!b.role_font_override_active)
})

// 2026-07-24~: 실측 사고 재현(run_20260724_124753) — designhouseOTFLight 한 서체로 전부
// 통일하라는 지시였고 title/subtitle/author/publisher는 실제로 전부 같은 서체로 귀결됐지만,
// AI가 unify_custom_with_title 플래그를 켜지 않아 표지 본문 대부분을 차지하는 01~06 목록
// custom 블록 전체가 이탈해 지정한 서체가 거의 안 보이는 표지가 나왔다. 플래그에만 기대지
// 않고, 4개 역할이 이미 전부 같은 서체로 귀결된 경우 자동으로 custom도 물려받게 한다.
t('플래그 없이도 title/subtitle/author/publisher 4개 역할이 전부 같은 서체면 custom도 자동으로 물려받는다(실측 사고 재현)', () => {
  const design = {
    ...BASE,
    font_overrides: {
      title: { kr: 'diphylleia' },
      subtitle: { kr: 'diphylleia' },
      author: { kr: 'diphylleia' },
      publisher: { kr: 'diphylleia' },
    },
    blocks: [
      { id: 'list_01', content_source: 'custom', custom_text: '01 첫 번째', column_start: 1, column_span: 6, row_start: 1, row_span: 2, text_align: 'left', font_size_pt: 9.5, bold: false },
    ],
  }
  const params = resolveBlocksLayout(design, { title: '제목' })
  const b = params.blocks.find((b) => b.id === 'list_01')
  assert.ok(b.role_font_override_active, 'custom 블록이 자동 통일 서체를 물려받지 못함')
})

t('4개 역할 중 일부만 같은 서체면(전면 통일 아님) custom은 그대로 기본 서체를 쓴다(회귀 방지)', () => {
  const design = {
    ...BASE,
    font_overrides: {
      title: { kr: 'diphylleia' },
      subtitle: { kr: 'ibm_plex_sans_kr' },
      author: { kr: 'ibm_plex_sans_kr' },
      publisher: { kr: 'ibm_plex_sans_kr' },
    },
    blocks: [
      { id: 'list_01', content_source: 'custom', custom_text: '01 첫 번째', column_start: 1, column_span: 6, row_start: 1, row_span: 2, text_align: 'left', font_size_pt: 9.5, bold: false },
    ],
  }
  const params = resolveBlocksLayout(design, { title: '제목' })
  const b = params.blocks.find((b) => b.id === 'list_01')
  assert.ok(!b.role_font_override_active)
})

console.log(`\n${pass} passed`)
