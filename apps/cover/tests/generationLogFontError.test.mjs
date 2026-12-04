// generation_log.md에 selectCoverFonts/selectCoverColors 실패 사유가 남는지 검증
// (node tests/generationLogFontError.test.mjs)
import assert from 'node:assert'
import { buildGenerationLog } from '../src/core/aiPipeline.js'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

const BASE = {
  runId: 'run_test',
  info: { title: '제목' },
  contentAnalysis: {},
  designDirection: { format_reason: '-', layout_reason: '-', grid_reason: '-', typography_reason: '-' },
  designParameters: {},
  referencePatterns: { version: 'v1', items: [] },
  supervisors: { style: { pass: true }, latex: { pass: true }, design: { pass: true, score: 90 }, baseline: { pass: true } },
  autoRevisionCount: 0,
}

t('폰트 선택 실패 사유가 있으면 로그에 섹션이 생긴다', () => {
  const log = buildGenerationLog({ ...BASE, fontSelectionError: 'selectCoverFonts: LLM 응답 비어있음 (stop_reason: end_turn)' })
  assert.ok(log.includes('AI 서체/색상 선택 호출 실패'))
  assert.ok(log.includes('selectCoverFonts 실패'))
  assert.ok(log.includes('end_turn'))
})

t('색상 분석 실패 사유가 있으면 로그에 섹션이 생긴다', () => {
  const log = buildGenerationLog({ ...BASE, colorAnalysisError: 'ANTHROPIC_API_KEY 없음' })
  assert.ok(log.includes('selectCoverColors 실패'))
  assert.ok(log.includes('ANTHROPIC_API_KEY 없음'))
})

t('둘 다 없으면(정상) 실패 섹션 자체가 안 생긴다', () => {
  const log = buildGenerationLog(BASE)
  assert.ok(!log.includes('AI 서체/색상 선택 호출 실패'))
})

console.log(`\n${pass} passed`)
