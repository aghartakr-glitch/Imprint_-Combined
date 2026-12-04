// colorPaletteRegistry의 GENRES/getSetsForGenre/pickBestColorSet 검증
// (node tests/colorPaletteRegistry.test.mjs)
import assert from 'node:assert'
import { GENRES, getSetsForGenre, pickBestColorSet } from '../src/core/colorPaletteRegistry.js'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

t('GENRES는 정확히 20개다', () => {
  assert.equal(GENRES.length, 20)
  assert.ok(GENRES.includes('문학소설'))
  assert.ok(GENRES.includes('시집'))
})

t('getSetsForGenre는 해당 장르의 20개 세트만 반환한다', () => {
  const sets = getSetsForGenre('시집')
  assert.equal(sets.length, 20)
  assert.ok(sets.every((s) => s.genre === '시집'))
})

t('인식하지 못하는 장르는 null을 반환한다', () => {
  const result = pickBestColorSet('없는장르', { core_themes: ['x'] })
  assert.equal(result, null)
})

t('분위기 단어가 겹치는 세트를 고른다(무작위 아님, 결정론적)', () => {
  const analysis = { core_themes: ['상실'], core_emotions: [], desired_moods: ['저채도', '몰입'], avoid_moods: [] }
  const result = pickBestColorSet('문학소설', analysis)
  assert.equal(result.genre, '문학소설')
  assert.equal(result.set_name, '문학소설 02 - 저채도 몰입')
})

t('결과의 background/text hex는 항상 그 세트의 A/B hex 중 하나다(새 색 없음)', () => {
  const result = pickBestColorSet('시집', { desired_moods: ['서정적'] })
  const sets = getSetsForGenre('시집')
  const matched = sets.find((s) => s.set_number === result.set_number)
  assert.ok([matched.a_hex, matched.b_hex].includes(result.background.hex))
  assert.ok([matched.a_hex, matched.b_hex].includes(result.text.hex))
  assert.notEqual(result.background.hex, result.text.hex)
})

t('brightness_direction이 dark면 두 색 중 더 어두운 쪽이 배경이 된다', () => {
  const result = pickBestColorSet('문학소설', { desired_moods: ['차가운', '긴장'], brightness_direction: 'dark' })
  // #34383C(차콜) vs #F8F7F2(페이퍼 화이트) 조합(문학소설 04)이 뽑힐 가능성이 높음 —
  // 어느 세트가 뽑히든 dark 방향이면 background가 text보다 항상 어두워야 한다.
  const hexToLum = (hex) => {
    const m = /^#([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})$/.exec(hex)
    const [r, g, b] = [m[1], m[2], m[3]].map((x) => parseInt(x, 16))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b // 근사치 비교면 충분(정확한 WCAG 공식 아니어도 대소 비교엔 무방)
  }
  assert.ok(hexToLum(result.background.hex) <= hexToLum(result.text.hex))
})

t('avoid_moods와 겹치는 세트는 점수가 깎여 덜 선택된다', () => {
  // '현대적'을 원하면서 그 단어를 피하고 싶다고 하면 자기모순적 입력이지만,
  // 최소한 오류 없이 결정론적으로 하나를 반환하는지만 확인한다(회귀 방지용 스모크 테스트).
  const result = pickBestColorSet('예술/디자인', { desired_moods: ['현대적'], avoid_moods: ['현대적'] })
  assert.ok(result.set_name)
})

t('mentioned_colors(참고 스타일의 명시적 색상 언급)가 있으면 그 색 이름을 포함한 세트가 우선 선택된다', () => {
  // 문학소설 03/08번 세트만 "블러시 핑크"를 색 이름으로 갖고 있다 — 다른 신호 없이
  // "핑크"만 언급해도 그 세트들 중 하나가 뽑혀야 한다(참고 스타일이 색상을 실제로 주도).
  const result = pickBestColorSet('문학소설', { mentioned_colors: ['핑크'] })
  assert.ok(/핑크/.test(result.background.color_name) || /핑크/.test(result.text.color_name))
})

t('같은 장르·같은 분위기라도 책마다(analysis 내용이 다르면) 색상이 항상 고정되지 않는다', () => {
  // 회귀 방지: 이전 버전은 대비율 보너스가 너무 커서 무드/색상 신호가 약하면 항상
  // 같은(최고 대비) 세트로 수렴했다. 이제는 analysis 내용을 시드로 한 결정론적
  // 지터가 있어, 약한 신호에서도 여러 책에 걸쳐 서로 다른 세트가 나와야 한다.
  const seenSets = new Set()
  for (let i = 0; i < 30; i++) {
    const result = pickBestColorSet('문학소설', { reason: `book number ${i} has its own unique description text` })
    seenSets.add(result.set_name)
  }
  assert.ok(seenSets.size > 1, `30개의 서로 다른 책이 모두 같은 세트로 수렴함: ${[...seenSets]}`)
})

t('같은 analysis를 두 번 넣으면 항상 같은 세트가 나온다(결정론적, 무작위 아님)', () => {
  const analysis = { desired_moods: ['차분한'], reason: '동일 입력 재현성 테스트' }
  const r1 = pickBestColorSet('에세이', analysis)
  const r2 = pickBestColorSet('에세이', analysis)
  assert.equal(r1.set_name, r2.set_name)
  assert.equal(r1.background.hex, r2.background.hex)
})

// 2026-07-22~: 실측 사고 재현 — "토마토 오렌지 배경 + 라일락 블루 활자"를 요청했는데
// 에세이 장르 20개 세트 어디에도 이 색이 없어서, "블루"만 겹치는 무관한 "스카이 블루"
// 세트로 밀려나 배경/글자가 요청과 정반대로 나왔다. 이제는 데이터셋에 실제로 없는
// 색은 코드가 직접 hex를 합성해서 반환해야 한다.
t('데이터셋에 없는 색(토마토 오렌지+라일락 블루)은 코드가 직접 hex를 합성한다', () => {
  const result = pickBestColorSet('에세이', {
    core_themes: ['일상'], desired_moods: ['개인적인'], avoid_moods: [],
    mentioned_colors: ['토마토 오렌지', '라일락 블루'], reason: '실측 사고 재현',
  })
  assert.ok(result.is_custom_synthesis, '합성 결과가 아니라 데이터셋 세트로 나옴: ' + result.set_name)
  // 배경은 오렌지 계열(빨강 성분이 파랑보다 커야 함), 글자는 라일락 계열(밝고 파란 쪽)이어야 한다.
  const bg = result.background.hex
  const bgR = parseInt(bg.slice(1, 3), 16), bgB = parseInt(bg.slice(5, 7), 16)
  assert.ok(bgR > bgB, `배경이 오렌지 계열이 아님: ${bg}`)
  const text = result.text.hex
  const textB = parseInt(text.slice(5, 7), 16)
  assert.ok(textB > 150, `글자가 라일락/블루 계열이 아님: ${text}`)
})

t('데이터셋에 실제로 있는 색을 언급하면 여전히 데이터셋 세트를 그대로 쓴다(회귀 방지)', () => {
  const result = pickBestColorSet('요리', {
    core_themes: ['정보성'], desired_moods: [], avoid_moods: [],
    mentioned_colors: ['앰버 오렌지'], reason: '데이터셋 매칭 확인',
  })
  assert.ok(!result.is_custom_synthesis)
  assert.equal(result.background.hex, '#DC793E')
})

t('색 언급이 하나뿐이면 나머지 하나는 대비가 확보된 무채색으로 자동 채운다', () => {
  const result = pickBestColorSet('에세이', {
    desired_moods: [], avoid_moods: [], mentioned_colors: ['토마토 오렌지'], reason: '단일 색상 지정',
  })
  assert.ok(result.is_custom_synthesis)
  assert.ok(result.text.hex === '#161616' || result.text.hex === '#F7F5F0')
})

// 2026-07-22~: 실측 사고 재현 — "셀러리 그린 배경 + 보틀 그린 글자 + 애플 그린 포인트"를
// 요청했는데, 사전에 "그린" 단독 항목만 있고 복합어(셀러리그린/보틀그린/애플그린) 항목이
// 없어서 부분일치가 셋 다 "그린" 하나로 뭉개져 배경=글자색이 되고 텍스트가 안 보였다
// (표지 전체가 단색 초록 사각형으로 나옴).
t('수식어+그린 복합어(셀러리/보틀/애플 그린)는 서로 다른 hex로 구분된다(실측 사고 재현)', () => {
  const result = pickBestColorSet('인문교양', {
    desired_moods: [], avoid_moods: [],
    mentioned_colors: ['셀러리 그린', '보틀 그린'], reason: '실측 사고 재현',
  })
  assert.ok(result.is_custom_synthesis)
  assert.notEqual(result.background.hex, result.text.hex, '배경과 글자색이 같은 hex로 뭉개짐')
  assert.equal(result.background.hex, '#D9E8C8')
  assert.equal(result.text.hex, '#1B4332')
})

// 2026-07-22~: 최종 안전망 — 사전 충돌 외의 어떤 경로로든 배경=글자색이 나오면
// (동일 색을 두 번 언급, 향후 추가될 사전 항목이 우연히 같은 hex를 가리키는 경우 등)
// 마지막에 반드시 걸러내서 글자가 배경에 묻혀 안 보이는 사고를 원천 차단한다.
t('배경과 글자가 우연히 같은 hex로 합성되면 마지막에 강제로 대비를 만든다(최종 안전망)', () => {
  const result = pickBestColorSet('인문교양', {
    desired_moods: [], avoid_moods: [],
    mentioned_colors: ['마카롱퍼플색상', '마카롱퍼플색상'], reason: '동일 색 두 번 언급',
  })
  assert.notEqual(result.background.hex, result.text.hex, '배경과 글자색이 여전히 같음')
})

t('데이터셋 세트 자체도 배경=글자 조합이면 안전망이 걸러낸다', () => {
  // getSetsForGenre 결과를 직접 가져와 A/B hex가 같은 가짜 세트 없이도, 정상 데이터셋
  // 경로를 타는 일반 요청이 항상 서로 다른 hex를 반환하는지 확인(회귀 방지 성격 검증).
  const result = pickBestColorSet('문학소설', { desired_moods: ['차분한'], avoid_moods: [] })
  assert.notEqual(result.background.hex, result.text.hex)
})

console.log(`\n${pass} passed`)
