// AI 서체 선택 스키마 검증 (node tests/fontSelectionSchema.test.mjs) — 실제 API 호출 없음.
import assert from 'node:assert'
import { FONT_SELECTION_SCHEMA } from '../server/llm.mjs'
import { FONT_REGISTRY, FONT_REGISTRY_EN_IDS, FONT_REGISTRY_KR_IDS } from '../src/core/fontRegistry.js'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

const ROLES = ['title', 'subtitle', 'author', 'publisher']

// 2026-07-24~: unify_custom_with_title 플래그 추가 — custom 역할 블록(라벨/기호/타임스탬프)이
// title과 같은 서체를 물려받을지 AI가 명시적으로 결정한다.
t('FONT_SELECTION_SCHEMA는 4개 역할과 unify_custom_with_title 플래그를 모두 요구한다', () => {
  assert.deepEqual([...FONT_SELECTION_SCHEMA.required].sort(), [...ROLES, 'unify_custom_with_title'].sort())
})

t('각 역할의 kr/en enum은 FONT_REGISTRY_KR/EN_IDS의 부분집합이다', () => {
  for (const role of ROLES) {
    const krEnum = FONT_SELECTION_SCHEMA.properties[role].properties.kr.enum
    const enEnum = FONT_SELECTION_SCHEMA.properties[role].properties.en.enum
    assert.ok(krEnum.every((id) => FONT_REGISTRY_KR_IDS.includes(id)))
    assert.ok(enEnum.every((id) => FONT_REGISTRY_EN_IDS.includes(id)))
  }
})

t('각 역할의 enum에 있는 모든 폰트는 실제로 그 역할이 roles_allowed에 포함된다', () => {
  for (const role of ROLES) {
    const krEnum = FONT_SELECTION_SCHEMA.properties[role].properties.kr.enum
    const enEnum = FONT_SELECTION_SCHEMA.properties[role].properties.en.enum
    for (const id of [...krEnum, ...enEnum]) {
      assert.ok(FONT_REGISTRY[id].roles_allowed.includes(role), `${id}는 역할 "${role}"을 허용하지 않는데 enum에 포함됨`)
    }
  }
})

t('title enum에는 roles_allowed가 ["title"]뿐인 실험적 서체도 포함된다(title 외 역할에서는 제외)', () => {
  const experimentalTitleOnly = Object.entries(FONT_REGISTRY).find(([, f]) => f.roles_allowed.length === 1 && f.roles_allowed[0] === 'title')
  assert.ok(experimentalTitleOnly, '테스트 데이터에 title 전용 서체가 없음')
  const [id] = experimentalTitleOnly
  const script = FONT_REGISTRY[id].script
  const roleKey = script
  assert.ok(FONT_SELECTION_SCHEMA.properties.title.properties[roleKey].enum.includes(id))
  assert.ok(!FONT_SELECTION_SCHEMA.properties.author.properties[roleKey].enum.includes(id))
  assert.ok(!FONT_SELECTION_SCHEMA.properties.publisher.properties[roleKey].enum.includes(id))
})

t('각 역할은 kr/en/reason을 모두 요구한다', () => {
  for (const role of ROLES) {
    assert.deepEqual([...FONT_SELECTION_SCHEMA.properties[role].required].sort(), ['en', 'kr', 'reason'])
  }
})

console.log(`\n${pass} passed`)
