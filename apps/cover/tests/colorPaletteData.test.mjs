// colorPaletteData.json 무결성 검증 (node tests/colorPaletteData.test.mjs)
import assert from 'node:assert'
import COLOR_PALETTE_DATA from '../src/core/colorPaletteData.json' with { type: 'json' }

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

const HEX_RE = /^#[0-9A-Fa-f]{6}$/

t('정확히 400개 항목이 있다', () => {
  assert.equal(COLOR_PALETTE_DATA.length, 400)
})

t('장르는 정확히 20개, 장르당 20개씩이다', () => {
  const byGenre = {}
  for (const e of COLOR_PALETTE_DATA) byGenre[e.genre] = (byGenre[e.genre] || 0) + 1
  const genres = Object.keys(byGenre)
  assert.equal(genres.length, 20)
  for (const g of genres) assert.equal(byGenre[g], 20, `${g}는 ${byGenre[g]}개`)
})

t('모든 항목에 유효한 hex 2개, 대비율, 세트명이 있다', () => {
  for (const e of COLOR_PALETTE_DATA) {
    assert.ok(HEX_RE.test(e.a_hex), `${e.set_name}의 a_hex 형식 오류: ${e.a_hex}`)
    assert.ok(HEX_RE.test(e.b_hex), `${e.set_name}의 b_hex 형식 오류: ${e.b_hex}`)
    assert.ok(Number.isFinite(e.contrast_ratio) && e.contrast_ratio > 0, `${e.set_name}의 대비율 이상: ${e.contrast_ratio}`)
    assert.ok(e.set_name && e.set_name.length > 0)
  }
})

console.log(`\n${pass} passed`)
