import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateModel, MODEL_SCHEMA_VERSION } from '../../src/export/idml/docModel.js'
import { sampleModel } from '../../src/export/idml/sampleModel.js'

const clone = (m) => structuredClone(m)

test('sample model passes validation', () => {
  const { ok, errors } = validateModel(sampleModel())
  assert.equal(ok, true, errors.join('\n'))
})

test('rejects wrong schema version', () => {
  const m = clone(sampleModel())
  m.schemaVersion = MODEL_SCHEMA_VERSION + 1
  assert.match(validateModel(m).errors.join('\n'), /schemaVersion/)
})

test('rejects margins that consume the whole page', () => {
  const m = clone(sampleModel())
  m.page.marginsPt = { top: 400, bottom: 300, inside: 10, outside: 10 } // 700 > 638
  assert.match(validateModel(m).errors.join('\n'), /상하 여백/)
})

test('rejects a block that references an undefined paragraph style', () => {
  const m = clone(sampleModel())
  m.blocks[1].style = 'Missing'
  assert.match(validateModel(m).errors.join('\n'), /정의되지 않은 단락 스타일 "Missing"/)
})

test('rejects unsupported block types', () => {
  const m = clone(sampleModel())
  m.blocks.push({ type: 'footnote', runs: [{ text: 'x' }] })
  assert.match(validateModel(m).errors.join('\n'), /지원하지 않는 블록 종류/)
})

test('rejects newlines inside a run', () => {
  const m = clone(sampleModel())
  m.blocks[1].runs[0].text = 'line1\nline2'
  assert.match(validateModel(m).errors.join('\n'), /줄바꿈/)
})

test('rejects undefined character style reference', () => {
  const m = clone(sampleModel())
  m.blocks[1].runs[1].characterStyle = 'Nope'
  assert.match(validateModel(m).errors.join('\n'), /글자 스타일 "Nope"/)
})

test('rejects a colour reference that is neither built-in nor defined', () => {
  const m = clone(sampleModel())
  m.styles.paragraph.Body.color = 'Teal'
  assert.match(validateModel(m).errors.join('\n'), /정의되지 않은 색 "Teal"/)
})

test('accepts built-in colour names without a colors entry', () => {
  const m = clone(sampleModel())
  delete m.colors
  m.styles.paragraph.Heading.color = 'Paper'
  m.styles.paragraph.Body.color = 'Black'
  assert.equal(validateModel(m).ok, true)
})

test('rejects style names with characters that would break IDML ids', () => {
  const m = clone(sampleModel())
  m.styles.paragraph['Bad/Name'] = m.styles.paragraph.Body
  assert.match(validateModel(m).errors.join('\n'), /쓸 수 없는 문자/)
})

test('rejects CMYK values out of range', () => {
  const m = clone(sampleModel())
  m.colors.Accent = [0, 0, 0, 120]
  assert.match(validateModel(m).errors.join('\n'), /0~100/)
})
