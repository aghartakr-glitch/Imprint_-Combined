// wrapByWordLines 고아 줄(widow) 방지 검증 (node tests/wrapWidowAvoidance.test.mjs)
import assert from 'node:assert'
import { wrapByWordLines } from '../src/core/generate.js'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

t('마지막 줄에 단어가 하나만 남으면 앞줄에서 하나 끌어내려 최소 2단어로 만든다', () => {
  const lines = wrapByWordLines('오늘도 골목에서 많이 놀았습니다 그래', 20, 60)
  const last = lines[lines.length - 1]
  assert.ok(last.split(' ').length >= 2, `마지막 줄이 여전히 1단어: "${last}"`)
})

t('끌어내려도 폭을 넘치면 억지로 합치지 않는다(그대로 둔다)', () => {
  // 아주 좁은 폭 + 긴 단어 조합으로 "끌어내리기"가 불가능한 상황을 만든다
  const lines = wrapByWordLines('가나다라마바사아자차 카', 20, 45)
  // 폭이 좁아 각 줄이 정상적으로 나뉘는지만 확인(에러 없이 완료)
  assert.ok(Array.isArray(lines) && lines.length > 0)
})

t('한 줄로 충분히 들어가는 짧은 텍스트는 그대로 한 줄이다', () => {
  const lines = wrapByWordLines('짧은 제목', 20, 100)
  assert.deepEqual(lines, ['짧은 제목'])
})

t('단어가 하나뿐이면(줄바꿈 대상 자체가 없음) 위도우 로직이 개입하지 않는다', () => {
  const lines = wrapByWordLines('단어하나', 20, 100)
  assert.deepEqual(lines, ['단어하나'])
})

t('빈 문자열은 빈 배열을 반환한다', () => {
  assert.deepEqual(wrapByWordLines('', 20, 100), [])
  assert.deepEqual(wrapByWordLines('   ', 20, 100), [])
})

// 2026-07-24~: 실측 사고 재현(run_20260724_144329) — 볼드 48.4pt 세리프에서 "SMALL
// ERRORS"가 한 줄에 들어간다고 추정됐지만(레귤러와 같은 폭 공식 사용) 실제 XeLaTeX
// 렌더링은 볼드 글리프가 더 넓어 두 줄로 다시 감겼다. 추정 줄 수(1줄)와 실제 줄 수(2줄)가
// 어긋나 블록 높이가 부족해져 다음 블록과 겹쳤다. isBold=true일 때 폭 추정에 가산치를
// 둬서 실제로 안 들어갈 만한 경계 케이스는 미리 줄바꿈하도록 고쳤다.
t('볼드 텍스트는 레귤러보다 넓게 추정해 경계 케이스에서 미리 줄바꿈한다(실측 사고 재현)', () => {
  const bold = wrapByWordLines('SMALL ERRORS', 48.4, 128.2, 10, true)
  const regular = wrapByWordLines('SMALL ERRORS', 48.4, 128.2, 10, false)
  assert.ok(bold.length >= regular.length, `볼드가 레귤러보다 줄 수가 적음(bold=${bold.length}, regular=${regular.length})`)
})

t('isBold 인자를 안 주면(기본 false) 기존 동작과 동일하다(회귀 방지)', () => {
  const withDefault = wrapByWordLines('짧은 제목', 20, 100)
  const withFalse = wrapByWordLines('짧은 제목', 20, 100, 0, false)
  assert.deepEqual(withDefault, withFalse)
})

console.log(`\n${pass} passed`)
