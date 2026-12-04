// 간단한 변환 레이어 검증 (의존성 없이 node 로 실행: node tests/resolveParams.test.mjs)
import assert from 'node:assert'
import { resolveParams } from '../src/core/resolveParams.js'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

t('판형 감각이 치수로 변환된다 (작은 책 → 105×148)', () => {
  const p = resolveParams({ book_type: '기타', format_sense: '작은 책' })
  assert.equal(p.width_mm, 105); assert.equal(p.height_mm, 148)
})

t('책 종류 기본 판형이 적용된다 (학회 자료집 → 큰 책 176×250)', () => {
  const p = resolveParams({ book_type: '학회 자료집' })
  assert.equal(p.width_mm, 176); assert.equal(p.height_mm, 250)
})

t('정보 밀도가 여백/크기에 반영된다 (적을수록 여백·제목 큼)', () => {
  const few = resolveParams({ book_type: '기타', density: '아주 적은 정보' })
  const many = resolveParams({ book_type: '기타', density: '아주 많은 정보' })
  assert.ok(few.margin_top > many.margin_top)
  assert.ok(few.title_font_size > many.title_font_size)
})

t('제목 처리: 꽉 차게 → 제목 크기 증가', () => {
  const base = resolveParams({ book_type: '소설' })
  const fill = resolveParams({ book_type: '소설', title_treatments: ['제목이 페이지를 꽉 차게'] })
  assert.ok(fill.title_font_size > base.title_font_size)
})

t('제목 처리: 아래에 오게 → title_position_y 가 하단', () => {
  const p = resolveParams({ book_type: '소설', title_treatments: ['제목이 아래에 오게'] })
  assert.ok(p.title_position_y > p.height_mm * 0.5)
})

t('레이아웃: 중앙 정렬 → text_align center', () => {
  const p = resolveParams({ book_type: '기타', layout_directions: ['중앙 정렬'] })
  assert.equal(p.text_align, 'center')
})

t('참고 스타일: "포스터" → 제목이 크게 잡힌다', () => {
  const base = resolveParams({ book_type: '기타' })
  const poster = resolveParams({ book_type: '기타', reference_style: '포스터 같은 표지' })
  assert.ok(poster.title_font_size > base.title_font_size)
})

t('모든 수치 파라미터가 유효 범위 내', () => {
  const p = resolveParams({ book_type: '잡지', density: '아주 많은 정보', moods: ['밀도가 높은'] })
  for (const k of ['margin_top', 'title_font_size', 'grid_columns']) {
    assert.ok(Number.isFinite(p[k]) && p[k] > 0, `${k}=${p[k]}`)
  }
})

console.log(`\n${pass} passed`)
