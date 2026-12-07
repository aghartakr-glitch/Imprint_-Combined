import { test } from 'node:test'
import assert from 'node:assert/strict'
import { modelToIdml, modelToIdmlParts } from '../../src/export/idml/idmlWriter.js'
import { sampleModel } from '../../src/export/idml/sampleModel.js'
import { readZipEntries, text, findEntry } from './helpers.mjs'

const MIME = 'application/vnd.adobe.indesign-idml-package'

const EXPECTED_FILES = [
  'mimetype',
  'META-INF/container.xml',
  'designmap.xml',
  'Resources/Graphic.xml',
  'Resources/Fonts.xml',
  'Resources/Styles.xml',
  'Resources/Preferences.xml',
  'XML/Tags.xml',
  'XML/BackingStory.xml',
  'MasterSpreads/MasterSpread_ub1.xml',
  'Spreads/Spread_ud1.xml',
  'Stories/Story_u1.xml',
  'Stories/Story_upn.xml',
]

test('package contains every required IDML part, mimetype first', () => {
  const entries = readZipEntries(modelToIdml(sampleModel()))
  assert.deepEqual(entries.map((e) => e.name), EXPECTED_FILES)
  assert.equal(text(entries[0]), MIME)
})

test('every XML part is well-formed enough to declare its root and close it', () => {
  // 외부 파서 없이 최소 검사: 선언, 루트 여닫기 짝, 태그 균형(자기닫기 제외) 확인
  const parts = modelToIdmlParts(sampleModel())
  for (const { name, data } of parts) {
    assert.ok(data.startsWith('<?xml version="1.0" encoding="UTF-8"'), `${name}: XML declaration`)
    const stack = []
    for (const m of data.matchAll(/<(\/?)([A-Za-z][\w:.-]*)([^<>]*?)(\/?)>|<\?[^>]*\?>/g)) {
      if (!m[2]) continue // 처리 지시문(<?xml ?>, <?aid ?>)
      if (m[1] === '/') {
        assert.equal(stack.pop(), m[2], `${name}: mismatched </${m[2]}>`)
      } else if (m[4] !== '/') {
        stack.push(m[2])
      }
    }
    assert.equal(stack.length, 0, `${name}: unclosed ${stack.join(',')}`)
  }
})

test('text content is escaped, never raw', () => {
  const story = modelToIdmlParts(sampleModel()).find((p) => p.name.startsWith('Stories/')).data
  assert.match(story, /&quot;따옴표&quot;/)
  assert.match(story, /&amp; &lt; &gt;/)
  const contents = [...story.matchAll(/<Content>([\s\S]*?)<\/Content>/g)].map((m) => m[1])
  assert.ok(contents.length >= 4)
  for (const c of contents) {
    assert.doesNotMatch(c, /&(?!(amp|lt|gt|quot|apos);)/, `bare & in: ${c}`)
    assert.doesNotMatch(c, /[<>"']/, `raw special char in: ${c}`)
  }
})

test('every paragraph and character style used in the story is declared in Styles.xml', () => {
  const parts = Object.fromEntries(modelToIdmlParts(sampleModel()).map((p) => [p.name, p.data]))
  const styles = parts['Resources/Styles.xml']
  const story = parts['Stories/Story_u1.xml']
  for (const [, ref] of story.matchAll(/AppliedParagraphStyle="ParagraphStyle\/([^"]+)"/g)) {
    assert.ok(styles.includes(`Self="ParagraphStyle/${ref}"`), `missing paragraph style ${ref}`)
  }
  for (const [, ref] of story.matchAll(/AppliedCharacterStyle="CharacterStyle\/([^"]+)"/g)) {
    if (ref === '$ID/[None]') continue
    assert.ok(styles.includes(`Self="CharacterStyle/${ref}"`), `missing character style ${ref}`)
  }
})

test('every colour reference resolves to a Graphic.xml swatch or Swatch/None', () => {
  const parts = Object.fromEntries(modelToIdmlParts(sampleModel()).map((p) => [p.name, p.data]))
  const graphic = parts['Resources/Graphic.xml']
  const all = [...Object.values(parts).join('\n').matchAll(/FillColor="Color\/([^"]+)"/g)].map((m) => m[1])
  assert.ok(all.length > 0)
  for (const c of new Set(all)) {
    assert.ok(graphic.includes(`Self="Color/${c}"`), `missing colour ${c}`)
  }
})

test('frame, spread and designmap references point at existing parts', () => {
  const parts = Object.fromEntries(modelToIdmlParts(sampleModel()).map((p) => [p.name, p.data]))
  const designmap = parts['designmap.xml']
  for (const [, src] of designmap.matchAll(/src="([^"]+)"/g)) {
    assert.ok(parts[src], `designmap references missing part ${src}`)
  }
  const frame = parts['Spreads/Spread_ud1.xml']
  assert.match(frame, /ParentStory="u1"/)
  assert.match(parts['Stories/Story_u1.xml'], /Story Self="u1"/)
})

test('text frame geometry lies inside the page and respects margins', () => {
  const m = sampleModel()
  const spread = Object.fromEntries(modelToIdmlParts(m).map((p) => [p.name, p.data]))['Spreads/Spread_ud1.xml']
  const bounds = spread.match(/TextFrame[^>]*GeometricBounds="([^"]+)"/)[1].split(' ').map(Number)
  const [top, left, bottom, right] = bounds
  assert.equal(top, m.page.marginsPt.top)
  assert.equal(left, m.page.marginsPt.inside)
  assert.equal(bottom, m.page.heightPt - m.page.marginsPt.bottom)
  assert.equal(right, m.page.widthPt - m.page.marginsPt.outside)
})

test('line spacing is written as a <Leading> property, not an attribute InDesign ignores', () => {
  const m = sampleModel()
  const styles = Object.fromEntries(modelToIdmlParts(m).map((p) => [p.name, p.data]))['Resources/Styles.xml']
  assert.doesNotMatch(styles, /<ParagraphStyle [^>]*\sLeading="/)
  for (const s of Object.values(m.styles.paragraph)) {
    assert.ok(styles.includes(`<Leading type="unit">${s.leadingPt}</Leading>`), `missing leading ${s.leadingPt}`)
  }
})

test('preferences carry the page size in points', () => {
  const m = sampleModel()
  const prefs = findEntry(readZipEntries(modelToIdml(m)), 'Resources/Preferences.xml')
  const s = text(prefs)
  assert.match(s, new RegExp(`PageWidth="${m.page.widthPt}"`))
  assert.match(s, new RegExp(`PageHeight="${m.page.heightPt}"`))
})

test('empty block list still yields one valid empty paragraph', () => {
  const m = sampleModel()
  m.blocks = []
  const story = Object.fromEntries(modelToIdmlParts(m).map((p) => [p.name, p.data]))['Stories/Story_u1.xml']
  assert.match(story, /ParagraphStyleRange AppliedParagraphStyle="ParagraphStyle\/Heading"/)
})

test('invalid model is rejected before any bytes are produced', () => {
  const m = sampleModel()
  m.blocks[0].style = 'Ghost'
  assert.throws(() => modelToIdml(m), /문서 모델 검증 실패/)
})
