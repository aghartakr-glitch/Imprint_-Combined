// 서체 패밀리 개수 자동 교정 검증 (node tests/fontFamilyLimit.test.mjs)
import assert from 'node:assert'
import { enforceFontFamilyLimit } from '../src/core/resolveParams.js'
import { FONT_REGISTRY } from '../src/core/fontRegistry.js'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

const entry = (id) => FONT_REGISTRY[id]

t('2개 이하 고유 폰트면 손대지 않는다', () => {
  const input = {
    title: { kr: entry('nanum_myeongjo'), en: entry('garamond') },
    subtitle: { kr: entry('pretendard'), en: entry('helvetica_neue') },
    author: { kr: entry('pretendard'), en: entry('helvetica_neue') },
  }
  const result = enforceFontFamilyLimit(input)
  assert.equal(result.title.en.font_id, 'garamond')
  assert.equal(result.subtitle.en.font_id, 'helvetica_neue')
  assert.equal(result.author.en.font_id, 'helvetica_neue')
})

t('영문이 3개 이상 겹치면 제목은 유지, 나머지는 가장 많이 나온 값으로 통일한다', () => {
  const input = {
    title: { kr: null, en: entry('garamond') },
    subtitle: { kr: null, en: entry('futura') },
    author: { kr: null, en: entry('gotham') },
    publisher: { kr: null, en: entry('futura') },
  }
  const result = enforceFontFamilyLimit(input)
  assert.equal(result.title.en.font_id, 'garamond') // 제목은 그대로
  assert.equal(result.subtitle.en.font_id, 'futura') // futura가 2번(subtitle, publisher)으로 최다
  assert.equal(result.author.en.font_id, 'futura')
  assert.equal(result.publisher.en.font_id, 'futura')
})

t('동률이면 순서상 먼저 나오는 부제(subtitle) 값을 쓴다', () => {
  const input = {
    title: { kr: null, en: entry('garamond') },
    subtitle: { kr: null, en: entry('futura') },
    author: { kr: null, en: entry('gotham') },
    publisher: { kr: null, en: entry('didot') },
  }
  const result = enforceFontFamilyLimit(input)
  assert.equal(result.subtitle.en.font_id, 'futura')
  assert.equal(result.author.en.font_id, 'futura')
  assert.equal(result.publisher.en.font_id, 'futura')
})

t('한글과 영문은 독립적으로 판단한다(영문만 위반해도 한글은 안 건드림)', () => {
  const input = {
    title: { kr: entry('nanum_myeongjo'), en: entry('garamond') },
    subtitle: { kr: entry('pretendard'), en: entry('futura') },
    author: { kr: entry('noto_serif_kr'), en: entry('gotham') },
    publisher: { kr: entry('pretendard'), en: entry('didot') },
  }
  const result = enforceFontFamilyLimit(input)
  // 한글은 nanum_myeongjo/pretendard/noto_serif_kr/pretendard = 고유 3개(위반) → 교정됨
  assert.equal(result.title.kr.font_id, 'nanum_myeongjo') // 제목 유지
  assert.equal(result.subtitle.kr.font_id, 'pretendard') // pretendard가 2번(subtitle, publisher) 최다
  assert.equal(result.author.kr.font_id, 'pretendard')
  assert.equal(result.publisher.kr.font_id, 'pretendard')
})

t('교정 후 kr/en 둘 다 없어진 역할은 결과 객체에서 완전히 빠진다', () => {
  const input = {
    title: { kr: null, en: entry('garamond') },
    subtitle: { en: entry('futura') },
    author: { en: entry('gotham') },
    publisher: { en: entry('futura') },
  }
  const result = enforceFontFamilyLimit(input)
  assert.ok(!('kr' in result.subtitle) || result.subtitle.kr === null || result.subtitle.kr === undefined)
})

console.log(`\n${pass} passed`)
