import assert from 'node:assert/strict'
import { coverToFrameDoc, coverToIdml } from '../src/export/idml/coverToFrameDoc.js'
import { frameDocToIdmlParts } from '../src/export/idml/framesToIdml.js'

const params = {
  width_mm: 148, height_mm: 210, paper_color_hex: '#EFE1CE', text_color_hex: '#323232',
  font_family_kr: 'Pretendard', font_family_en: 'Pretendard',
  blocks: [
    { id: 't', role: 'title', x: 14, y: 30, width: 100, height: 40, text: '서울 \\\\ 이야기 \\& 도시', raw_text: '서울 이야기', font_size_pt: 30, line_height_pt: 40, text_align: 'left', bold: true, script: 'kr' },
    { id: 'r', role: 'custom', layout_mode: 'rule', x: 14, y: 80, width: 60, font_size_pt: 0.4 },
    { id: 'g', role: 'custom', layout_mode: 'glyph_matrix', x: 0, y: 0, width: 10 },
    { id: 'a', role: 'author', x: 14, y: 190, width: 80, text: 'Author', font_size_pt: 12, line_height_pt: 16, color_hex: '#5C5C5C', rotate_deg: 90 },
  ],
}

const { doc, warnings } = coverToFrameDoc(params)
assert.equal(doc.pages.length, 1)
assert.equal(doc.pages[0].items[0].type, 'rect') // 배경
assert.equal(doc.pages[0].items.filter((i) => i.type === 'text').length, 2)
assert.equal(doc.pages[0].items.filter((i) => i.type === 'rect').length, 2) // 배경 + rule
assert.ok(warnings.some((w) => w.includes('글리프')))
assert.ok(warnings.some((w) => w.includes('회전')))
const titleParas = doc.pages[0].items.find((i) => i.type === 'text').paragraphs
assert.equal(titleParas.length, 2) // \\ 로 두 줄
assert.ok(frameDocToIdmlParts(doc).some((p) => p.name === 'Resources/Styles.xml'))
const { bytes } = coverToIdml(params)
assert.equal(new TextDecoder().decode(bytes.slice(30, 38)), 'mimetype')
console.log('coverIdml tests passed')
