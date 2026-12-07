import test from 'node:test'
import assert from 'node:assert/strict'
import { pagesToIdml, pagesToFrameDoc } from './pagesToFrameDoc.js'
import { frameDocToIdmlParts } from './framesToIdml.js'

const geometry = { pageWidthMm: 148, pageHeightMm: 210, marginTopMm: 16, marginBottomMm: 16, marginInnerMm: 18, marginOuterMm: 14 }
const source = {
  geometry, typographicTheme: 'centered-rule', runningHeadText: 'Imprint & <Test>',
  pages: [
    { type: 'title-page', title: 'Opening', textZone: { xMm: 0, yMm: 0, wMm: 116, hMm: 170 }, images: [] },
    {
      images: [
        { path: 'C:\imgs\a.jpg', xMm: 0, yMm: 0, wMm: 60, hMm: 80 },
        { path: 'C:\imgs\b.jpg', xMm: 0, yMm: 90, wMm: 60, hMm: 50, cover: { trimLeftMm: 5, trimTopMm: 2, trimRightMm: 5, trimBottomMm: 2, renderWMm: 70 } },
        { path: 'C:\imgs\full.jpg', xMm: 0, yMm: 0, wMm: 148, hMm: 210, fullBleed: true },
      ],
      textBlocks: [
        { role: 'section_title', slice: '## Heading', flow_group_id: 0, zone: { xMm: 65, yMm: 0, wMm: 50, hMm: 10 } },
        { role: 'body', slice: 'First paragraph[^1].\n\nSecond.', flow_group_id: 0, zone: { xMm: 65, yMm: 12, wMm: 50, hMm: 100 } },
      ],
    },
  ],
}

test('converts resolved pages to IDML parts with a spread per page', () => {
  const { doc } = pagesToFrameDoc(source)
  const parts = frameDocToIdmlParts(doc)
  assert.equal(parts.filter((p) => p.name.startsWith('Spreads/')).length, 2)
  assert.ok(parts.some((p) => p.name === 'designmap.xml'))
  assert.ok(parts.some((p) => p.name === 'Resources/Styles.xml'))
})

test('flow group becomes one text frame; images are linked; text is escaped', () => {
  const { doc } = pagesToFrameDoc(source)
  const page2 = doc.pages[1].items
  assert.equal(page2.filter((i) => i.type === 'image').length, 3)
  const groupFrames = page2.filter((i) => i.type === 'text' && i.paragraphs.some((p) => /Heading/.test(p.text)))
  assert.equal(groupFrames.length, 1)
  assert.ok(groupFrames[0].paragraphs.some((p) => p.text.includes('¹')))
  const rh = frameDocToIdmlParts(doc).find((p) => p.name.startsWith('Stories/') && p.data.includes('Imprint &amp; &lt;Test&gt;'))
  assert.ok(rh)
})

test('produces a zip whose first entry is mimetype', () => {
  const { bytes } = pagesToIdml(source)
  assert.equal(new TextDecoder().decode(bytes.slice(30, 38)), 'mimetype')
})

test('rejects an unknown paragraph style', () => {
  const { doc } = pagesToFrameDoc(source)
  doc.pages[0].items[0].paragraphs[0].style = 'Nope'
  assert.throws(() => frameDocToIdmlParts(doc), /Nope/)
})
