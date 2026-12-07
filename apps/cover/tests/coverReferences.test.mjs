// 표지 데이터셋 선별·서식 검증 (node tests/coverReferences.test.mjs)
import assert from 'node:assert'
import { readFileSync } from 'node:fs'
import { selectCoverReferences, formatReferenceText, toLayoutMatches } from '../src/core/coverReferences.js'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

const rule = (id, over = {}) => ({
  레퍼런스번호: id, 대표제목: id, 대상분류: '기타 표지', 레이아웃유형: '중앙', 적합용도: '', 비추천용도: '',
  생성키워드: '', 실제가로밀리미터: 110, 실제세로밀리미터: 180, 추정열수: 2, 추정행수: 3,
  제목영역상대좌표: 'x10-y10-w80-h10', ...over,
})
const RULES = [
  rule('A', { 대상분류: '시집 표지', 적합용도: '시집, 산문집' }),
  rule('B', { 대상분류: '잡지 표지', 적합용도: '매거진' }),
  rule('C', { 대상분류: '사진집 표지', 적합용도: '사진집', 비추천용도: '시집' }),
  rule('D'),
  rule('E'),
]
const first = () => 0

t('책 설명과 맞는 표지를 고른다 (조사가 붙어도)', () => {
  const got = selectCoverReferences(RULES, { description: '첫 시집을 묶었다' }, { topN: 1, random: first })
  assert.deepStrictEqual(got.map((r) => r.레퍼런스번호), ['A'])
})

t('신뢰도가 낮아 제외된 번호는 고르지 않는다', () => {
  const got = selectCoverReferences(RULES, { description: '시집' }, { topN: 5, excludeIds: new Set(['A']), random: first })
  assert.ok(!got.some((r) => r.레퍼런스번호 === 'A'))
})

t('비추천 용도에 걸리면 뒤로 밀린다', () => {
  const got = selectCoverReferences(RULES, { description: '시집' }, { topN: 4, random: first })
  assert.ok(!got.some((r) => r.레퍼런스번호 === 'C'))
})

t('맞는 표지가 없으면 매번 같은 것만 나오지 않는다', () => {
  const pick = (v) => selectCoverReferences(RULES, { title: 'zzz' }, { topN: 2, random: () => v }).map((r) => r.레퍼런스번호).join()
  assert.notStrictEqual(pick(0), pick(0.99))
})

t('요청한 수만큼, 중복 없이 고른다', () => {
  const got = selectCoverReferences(RULES, { description: '시집' }, { topN: 3 })
  assert.strictEqual(new Set(got.map((r) => r.레퍼런스번호)).size, 3)
})

t('프롬프트 글에 판형·여백·위치가 들어간다', () => {
  const text = formatReferenceText([RULES[0]])
  assert.ok(text.includes('[A]') && text.includes('110×180mm') && text.includes('x10-y10-w80-h10'))
  assert.strictEqual(formatReferenceText([]), '')
})

t('화면 표시용 형태로 바꾼다', () => {
  const [m] = toLayoutMatches([RULES[0]])
  assert.strictEqual(m.ref_id, 'A')
  assert.strictEqual(m.genre_raw, '시집 표지')
  assert.deepStrictEqual(m.grid, { type: '중앙', columns: 2, rows: 3 })
  assert.deepStrictEqual(m.rule.suitable_for, ['시집', '산문집'])
})

t('실제 데이터셋 289건에서 3건을 고른다', () => {
  const rules = JSON.parse(readFileSync(new URL('../data/dataset_rules.json', import.meta.url), 'utf8'))
  assert.strictEqual(selectCoverReferences(rules, { title: '여름의 시', description: '시집' }).length, 3)
})

console.log(`\n${pass} passed`)
