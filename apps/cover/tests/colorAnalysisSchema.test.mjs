// AI 색상 분석 스키마 검증 (node tests/colorAnalysisSchema.test.mjs) — 실제 API 호출 없음.
import assert from 'node:assert'
import { COLOR_ANALYSIS_SCHEMA } from '../server/llm.mjs'
import { GENRES } from '../src/core/colorPaletteRegistry.js'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

t('primary_genre enum은 실제 20개 장르와 정확히 일치한다(순서 무관)', () => {
  assert.deepEqual([...COLOR_ANALYSIS_SCHEMA.properties.primary_genre.enum].sort(), [...GENRES].sort())
})

t('필수 필드에 hex 관련 필드가 전혀 없다(AI가 색을 만들지 않음)', () => {
  const props = Object.keys(COLOR_ANALYSIS_SCHEMA.properties)
  assert.ok(!props.some((p) => /hex|rgb|cmyk|pantone/i.test(p)))
})

t('brightness_direction은 light/medium/dark만 허용한다', () => {
  assert.deepEqual(COLOR_ANALYSIS_SCHEMA.properties.brightness_direction.enum, ['light', 'medium', 'dark'])
})

t('primary_genre/core_themes/core_emotions/desired_moods/avoid_moods/mentioned_colors/brightness_direction/reason을 모두 요구한다', () => {
  assert.deepEqual(
    [...COLOR_ANALYSIS_SCHEMA.required].sort(),
    ['avoid_moods', 'brightness_direction', 'core_emotions', 'core_themes', 'desired_moods', 'mentioned_colors', 'primary_genre', 'reason'],
  )
})

t('mentioned_colors는 문자열 배열이다(참고 스타일의 명시적 색상 언급 추출용)', () => {
  assert.equal(COLOR_ANALYSIS_SCHEMA.properties.mentioned_colors.type, 'array')
  assert.equal(COLOR_ANALYSIS_SCHEMA.properties.mentioned_colors.items.type, 'string')
})

console.log(`\n${pass} passed`)
