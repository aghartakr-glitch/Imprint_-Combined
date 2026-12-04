// scripts/verify-fonts.mjs의 로그 파싱 함수 검증 (node tests/fontVerifyLogParsing.test.mjs)
// XeLaTeX를 실제로 호출하지 않는다 — 순수 문자열 파싱만 검증.
import assert from 'node:assert'
import { findMissingGlyphs } from '../scripts/verify-fonts.mjs'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

t('글자 누락 경고가 없으면 빈 배열을 반환한다', () => {
  const log = 'This is XeTeX, Version 3.14\nOutput written on cover.pdf (1 page).'
  assert.deepEqual(findMissingGlyphs(log), [])
})

t('Missing character 경고를 파싱한다', () => {
  const log = 'Missing character: There is no 갍 in font SongMyung-Regular!'
  const result = findMissingGlyphs(log)
  assert.equal(result.length, 1)
  assert.equal(result[0].char, '갍')
  assert.equal(result[0].font, 'SongMyung-Regular')
})

t('여러 건의 경고를 모두 파싱한다', () => {
  const log = [
    'Missing character: There is no A in font Test1!',
    'Missing character: There is no B in font Test2!',
  ].join('\n')
  assert.equal(findMissingGlyphs(log).length, 2)
})

t('undefined/null 로그도 에러 없이 빈 배열을 반환한다', () => {
  assert.deepEqual(findMissingGlyphs(undefined), [])
  assert.deepEqual(findMissingGlyphs(null), [])
})

console.log(`\n${pass} passed`)
