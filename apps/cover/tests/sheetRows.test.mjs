// 시트 행 빌더 검증 (node tests/sheetRows.test.mjs)
import assert from 'node:assert'
import { readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveParams } from '../src/core/resolveParams.js'
import {
  orderRow, rowUserInput, rowSystemInterpretation, rowDesignParameters, rowCodeOutput, rowFeedback,
} from '../src/core/sheetRows.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }
const at = async (name, fn) => { await fn(); pass++; console.log(`  ✓ ${name}`) }

t('orderRow: 헤더 순서대로, 없는 키는 빈 문자열', () => {
  assert.deepEqual(orderRow(['a', 'b', 'c'], { a: 1, c: 'x' }), ['1', '', 'x'])
})

t('rowUserInput: 사용자 의도를 기록한다', () => {
  const r = rowUserInput('run_1', { title: 'T', intent: '조용하게', avoid: '산만함' })
  assert.equal(r['Title / 제목'], 'T')
  assert.equal(r['User Free Prompt / 자유 입력'], '조용하게 / 산만함')
})

t('rowUserInput: 구버전 드롭다운 칸은 항상 빈칸', () => {
  const r = rowUserInput('run_1', { title: 'T' })
  assert.equal(r['Title Treatment / 제목 처리 방식'], '')
  assert.equal(r['Layout Direction / 레이아웃 방향'], '')
})

t('rowFeedback: 기본 applied_result 채움', () => {
  const r = rowFeedback({ feedback_id: 'fb_1', target_parameter: 'title_font_size' })
  assert.equal(r['Applied Result / 적용 결과'], 'applied')
})

await at('새 스키마 탭 행이 헤더 길이와 일치', async () => {
  const schema = JSON.parse(await readFile(join(ROOT, 'docs/sheet-schema.json'), 'utf8'))
  const user = schema.tabs.find((x) => x.name === 'User_Input_사용자입력').headers
  const sys = schema.tabs.find((x) => x.name === 'System_Interpretation_시스템해석').headers
  const design = schema.tabs.find((x) => x.name === 'Design_Parameters_디자인값').headers
  const code = schema.tabs.find((x) => x.name === 'Code_Output_코드출력').headers
  const p = resolveParams({ book_type: '소설' })
  assert.equal(orderRow(user, rowUserInput('run_1', { title: 'T' })).length, user.length)
  assert.equal(orderRow(sys, rowSystemInterpretation('run_1', { tone: ['calm'] }, { design_concept: 'C' })).length, sys.length)
  const dRow = orderRow(design, rowDesignParameters('run_1', p))
  assert.equal(dRow.length, design.length)
  assert.equal(dRow[design.indexOf('Page Size Name / 판형 이름')], p.page_size)
  assert.equal(orderRow(code, rowCodeOutput('run_1', { 'cover.tex': 'TEX' })).length, code.length)
})

console.log(`\n${pass} passed`)
