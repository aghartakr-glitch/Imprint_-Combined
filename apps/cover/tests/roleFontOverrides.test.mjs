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
