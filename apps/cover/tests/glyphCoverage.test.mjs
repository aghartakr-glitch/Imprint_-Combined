// 글리프 커버리지 사전검증(pre-flight, 2026-07-23~) 검증 (node tests/glyphCoverage.test.mjs)
// 실측 사고 재현: run_20260723_185121 — sharp-point.ttf(한글 음절 260자만 지원)를
// 10글자 제목("천천히 사라지는 것들의 목록")에 배정해 8글자가 빈 칸으로 사라졌다.
import assert from 'node:assert'
import { validateGlyphCoverage } from '../src/core/fontValidation.js'
import { FONT_REGISTRY } from '../src/core/fontRegistry.js'
import { resolve } from 'node:path'

const FONTS_DIR = resolve(import.meta.dirname, '..', 'assets', 'fonts')

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

t('글리프가 260자뿐인 서체(sharp_point)에 긴 제목을 배정하면 차단한다(실측 사고 재현)', () => {
  const params = {
    role_font_overrides: { title: { kr: FONT_REGISTRY.sharp_point, en: null } },
    blocks: [{ id: 'title', role: 'title', script: 'kr', raw_text: '천천히 사라지는 것들의 목록', role_font_override_active: true }],
  }
  assert.throws(
    () => validateGlyphCoverage(params, FONTS_DIR),
    (err) => {
      assert.ok(err.message.includes('GLYPH_NOT_COVERED'))
      assert.ok(err.message.includes('sharp_point'))
      assert.ok(err.message.includes('천')) // sharp_point가 지원 안 하는 글자
      return true
    },
  )
})

t('전체 한글을 지원하는 서체는 같은 텍스트에서 차단되지 않는다(오탐 방지)', () => {
  const params = {
    role_font_overrides: { title: { kr: FONT_REGISTRY.hungeul, en: null } },
    blocks: [{ id: 'title', role: 'title', script: 'kr', raw_text: '천천히 사라지는 것들의 목록', role_font_override_active: true }],
  }
  assert.doesNotThrow(() => validateGlyphCoverage(params, FONTS_DIR))
})

t('role_font_override_active가 꺼져 있으면(기본 서체 사용) 검사 대상이 아니다', () => {
  const params = {
    role_font_overrides: { title: { kr: FONT_REGISTRY.sharp_point, en: null } },
    blocks: [{ id: 'title', role: 'title', script: 'kr', raw_text: '천천히 사라지는', role_font_override_active: false }],
  }
  assert.doesNotThrow(() => validateGlyphCoverage(params, FONTS_DIR))
})

t('블록이 없거나 role_font_overrides가 비어있으면 통과한다', () => {
  assert.doesNotThrow(() => validateGlyphCoverage({ blocks: [] }, FONTS_DIR))
  assert.doesNotThrow(() => validateGlyphCoverage({}, FONTS_DIR))
})

t('ASCII(영문/숫자/기호)만 있는 텍스트는 검사하지 않는다', () => {
  const params = {
    role_font_overrides: { title: { kr: FONT_REGISTRY.sharp_point, en: null } },
    blocks: [{ id: 'title', role: 'title', script: 'kr', raw_text: 'ABC 123', role_font_override_active: true }],
  }
  assert.doesNotThrow(() => validateGlyphCoverage(params, FONTS_DIR))
})

console.log(`\n${pass} passed`)
