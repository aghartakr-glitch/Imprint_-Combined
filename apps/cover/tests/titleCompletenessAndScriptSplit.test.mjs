// 제목 완전성 검증 + 혼합 스크립트 블록 수정 검증 (node tests/titleCompletenessAndScriptSplit.test.mjs)
// 실측 사고 재현: run_20260721_163955 — "다시 쓰는 물건들의 수명" 제목이 title 블록에서
// "다시 쓰는"이 통째로 빠지고("물건들의"+"수명"만 생성), author 블록에 "박지안 Jian Park"가
// 혼합 스크립트로 들어가면서 author_en 블록과 내용이 중복됐다.
import assert from 'node:assert'
import { resolveBlocksLayout, validateTitleCompleteness, fixMixedScriptBlocks } from '../src/core/resolveParams.js'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

const BASE_DESIGN = {
  width_mm: 148, height_mm: 210,
  margin_top: 12, margin_bottom: 12, margin_left: 12, margin_right: 12,
  grid_columns: 10, grid_rows: 24, baseline_grid: 8,
  font_class: 'sans', letter_spacing: 0,
}

t('validateTitleCompleteness: 제목 글자가 모두 있으면 통과한다', () => {
  const blocks = [
    { role: 'title', raw_text: '물건들의' },
    { role: 'title', raw_text: '수명' },
  ]
  assert.doesNotThrow(() => validateTitleCompleteness('물건들의 수명', blocks))
})

t('validateTitleCompleteness: 어절이 통째로 빠지면 던진다(실측 사고 재현)', () => {
  const blocks = [
    { role: 'title', raw_text: '물건들의' },
    { role: 'title', raw_text: '수명' },
  ]
  assert.throws(
    () => validateTitleCompleteness('다시 쓰는 물건들의 수명', blocks),
    /TITLE_INCOMPLETE/,
  )
})

t('validateTitleCompleteness: 블록 배열 순서가 실제 읽기 순서와 달라도(수명이 먼저 나와도) 통과한다', () => {
  const blocks = [
    { role: 'title', raw_text: '수명' },
    { role: 'title', raw_text: '다시' },
    { role: 'title', raw_text: '쓰는' },
    { role: 'title', raw_text: '물건들의' },
  ]
  assert.doesNotThrow(() => validateTitleCompleteness('다시 쓰는 물건들의 수명', blocks))
})

t('validateTitleCompleteness: title 블록이 하나도 없으면(제목 전체 누락) 던진다', () => {
  const blocks = [{ role: 'subtitle', raw_text: '뭔가 다른 텍스트' }]
  assert.throws(() => validateTitleCompleteness('제목', blocks), /TITLE_INCOMPLETE/)
})

// 2026-07-24~: 실측 사고 재현(같은 제목 "TENDER MACHINES & SMALL ERRORS"로 2회 연속 실패) —
// 실패 시점엔 output.json이 아직 저장 안 돼(검증 단계에서 조기 종료) 어느 블록이 누락분을
// 담고 있는지 알 방법이 없었다. role이 title이 아닌 다른 블록에 누락된 글자가 실제로
// 들어있으면(AI가 role을 잘못 붙인 경우) 에러 메시지에 그 블록을 바로 노출해야 한다.
t('validateTitleCompleteness: 누락된 글자가 다른 role 블록에 있으면 에러 메시지에 그 블록을 지목한다', () => {
  const blocks = [
    { role: 'title', raw_text: 'TENDER MACHINES' },
    { role: 'subtitle', raw_text: '& SMALL ERRORS' },
  ]
  assert.throws(
    () => validateTitleCompleteness('TENDER MACHINES & SMALL ERRORS', blocks),
    /role="subtitle".*& SMALL ERRORS/,
  )
})

t('validateTitleCompleteness: 누락분이 다른 블록에도 전혀 없으면 "아예 생성 안 함"으로 안내한다', () => {
  const blocks = [{ role: 'title', raw_text: 'TENDER MACHINES' }]
  assert.throws(
    () => validateTitleCompleteness('TENDER MACHINES & SMALL ERRORS', blocks),
    /아예 생성하지 않았을 가능성/,
  )
})

t('validateTitleCompleteness: 제목이 비어있으면 검사를 생략한다', () => {
  assert.doesNotThrow(() => validateTitleCompleteness('', []))
  assert.doesNotThrow(() => validateTitleCompleteness(undefined, []))
})

t('resolveBlocksLayout: 제목 어절이 누락된 blocks[]를 받으면 throw한다(컴파일 진행 안 함)', () => {
  // content_source: 'title'은 항상 info.title 전체를 쓴다(getContentText) — 실제 사고처럼
  // 제목을 여러 조각으로 쪼갤 때는 AI가 content_source: 'custom' + custom_text로 각
  // 조각을 보낸다(reconcileCustomBlockRole이 role을 title로 보정). 그 경로를 재현한다.
  const design = {
    ...BASE_DESIGN,
    blocks: [
      { id: 'title_1', content_source: 'custom', column_start: 1, column_span: 8, row_start: 1, row_span: 2, text_align: 'left', font_size_pt: 60, bold: false, custom_text: '물건들의' },
      { id: 'title_2', content_source: 'custom', column_start: 1, column_span: 8, row_start: 3, row_span: 2, text_align: 'left', font_size_pt: 60, bold: false, custom_text: '수명' },
    ],
  }
  assert.throws(
    () => resolveBlocksLayout(design, { title: '다시 쓰는 물건들의 수명' }),
    /TITLE_INCOMPLETE/,
  )
})

t('fixMixedScriptBlocks: 한/영 혼합 author 블록에서 형제 블록과 겹치는 영문을 잘라낸다(실측 사고 재현)', () => {
  const blocks = [
    { role: 'author', raw_text: '박지안 Jian Park' },
    { role: 'author', raw_text: 'Jian Park' },
  ]
  const fixed = fixMixedScriptBlocks(blocks)
  assert.equal(fixed[0].raw_text, '박지안')
  assert.equal(fixed[1].raw_text, 'Jian Park') // 순수 영문 블록은 그대로 유지
})

t('fixMixedScriptBlocks: 겹치는 형제 블록이 없으면 혼합 텍스트를 건드리지 않는다(안전한 미조치)', () => {
  const blocks = [{ role: 'author', raw_text: '박지안 Jian Park' }]
  const fixed = fixMixedScriptBlocks(blocks)
  assert.equal(fixed[0].raw_text, '박지안 Jian Park')
})

t('fixMixedScriptBlocks: custom/body 역할은 혼합 스크립트 검사 대상이 아니다', () => {
  const blocks = [{ role: 'custom', raw_text: '가격 30,000원 (USD $25)' }]
  const fixed = fixMixedScriptBlocks(blocks)
  assert.equal(fixed[0].raw_text, '가격 30,000원 (USD $25)')
})

t('fixMixedScriptBlocks: 순수 한글 또는 순수 영문 블록은 그대로 둔다', () => {
  const blocks = [
    { role: 'title', raw_text: '순수한글제목' },
    { role: 'subtitle', raw_text: 'Pure English Subtitle' },
  ]
  const fixed = fixMixedScriptBlocks(blocks)
  assert.equal(fixed[0].raw_text, '순수한글제목')
  assert.equal(fixed[1].raw_text, 'Pure English Subtitle')
})

// 2026-07-24~: 실측 사고 재현 — 인덱스/목록형 표지(챕터 번호+제목이 custom 블록 다수를
// 차지)에서 제목("A Manual of Waiting")이 어디에도 없이 통째로 누락됐는데, "블록 8개
// 이상 + custom 비율 50% 이상"이라는 카운트-비율 휴리스틱만으로 "제목이 어딘가 분산
// 배치돼 있겠지"라고 넘겨짚어 fallback 제목 주입 안전망 자체가 건너뛰어졌다("생성된
// title 블록: (없음)"). 제목 문자가 raw 블록 전체에 실제로 있는지 확인한 뒤에만
// 안전망을 건너뛰도록 고쳤다.
t('resolveBlocksLayout: custom 블록이 많아도(인덱스/목록형) 제목이 실제로 없으면 fallback을 주입한다(실측 사고 재현)', () => {
  const items = [['01', 'INTRODUCTION'], ['02', 'BEFORE ARRIVAL'], ['03-06', 'QUEUES'], ['07-10', 'DELAYS'], ['11-14', 'WAITING ROOMS']]
  const blocks = items.flatMap(([num, label], i) => [
    { id: `num_${i}`, content_source: 'custom', custom_text: num, column_start: 1, column_span: 2, row_start: 10 + i * 2, row_span: 2, text_align: 'left', font_size_pt: 10, bold: false },
    { id: `label_${i}`, content_source: 'custom', custom_text: label, column_start: 3, column_span: 7, row_start: 10 + i * 2, row_span: 2, text_align: 'left', font_size_pt: 10, bold: false },
  ])
  const design = { ...BASE_DESIGN, blocks }
  const params = resolveBlocksLayout(design, { title: 'A Manual of Waiting' })
  const titleBlocks = params.blocks.filter((b) => b.role === 'title')
  assert.ok(titleBlocks.length > 0, 'fallback 제목 블록이 주입되지 않음')
  assert.doesNotThrow(() => validateTitleCompleteness('A Manual of Waiting', params.blocks))
})

t('resolveBlocksLayout: custom 블록이 많고 제목이 실제로 그 안에 분산돼 있으면(정상 케이스) fallback을 주입하지 않는다', () => {
  const items = ['A', 'Manual', 'of', 'Waiting', '01', 'INTRODUCTION', '02', 'BEFORE ARRIVAL', '03-06', 'QUEUES']
  const blocks = items.map((text, i) => ({
    id: `frag_${i}`, content_source: 'custom', custom_text: text,
    column_start: 1, column_span: 5, row_start: 1 + i, row_span: 1, text_align: 'left', font_size_pt: 10, bold: false,
  }))
  const design = { ...BASE_DESIGN, blocks }
  const params = resolveBlocksLayout(design, { title: 'A Manual of Waiting' })
  const titleFallbacks = params.blocks.filter((b) => b.id === 'title_fallback')
  assert.equal(titleFallbacks.length, 0, '제목이 이미 분산 배치돼 있는데 불필요한 fallback이 추가됨')
})

console.log(`\n${pass} passed`)
