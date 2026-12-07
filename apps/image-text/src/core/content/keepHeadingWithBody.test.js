import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildContentGroups } from './buildContentGroups.js'
import { parseDocumentStructure } from './parseDocumentStructure.js'
import { buildContentGroupPlan } from '../validation/repairContentGroupLayout.js'

const sentence = '책의 지면은 글이 놓이는 자리이면서 읽는 속도를 정하는 장치다. '
const groupsOf = (text) => {
  const blocks = parseDocumentStructure({ title: '제목', text }).text_blocks
  return buildContentGroups({ textBlocks: blocks, imageCount: 0 }).groups.map((g) => g.text_sources)
}

test('a heading followed by a blank line stays in one group with its body', () => {
  assert.deepEqual(
    groupsOf(`# 서문\n\n${sentence}\n\n## 두 번째\n\n${sentence}`),
    [['paragraph_1', 'paragraph_2'], ['paragraph_3', 'paragraph_4']],
  )
})

test('stacked headings all join the body that follows them', () => {
  assert.deepEqual(
    groupsOf(`## 두 번째\n\n### Second\n\n${sentence}`),
    [['paragraph_1', 'paragraph_2', 'paragraph_3']],
  )
})

test('a trailing heading with no body after it is left alone', () => {
  assert.deepEqual(groupsOf(`${sentence}\n\n## 끝`), [['paragraph_1'], ['paragraph_2']])
})

test('group numbers stay consecutive after merging', () => {
  const blocks = parseDocumentStructure({ title: 't', text: `## 하나\n\n${sentence}\n\n## 둘\n\n${sentence}` }).text_blocks
  const model = buildContentGroups({ textBlocks: blocks, imageCount: 1 })
  assert.deepEqual(model.groups.map((g) => g.group), [0, 1])
  assert.equal(model.groupByTextSource.get('paragraph_3'), 1)
})

test('the deterministic layout never separates a heading from its body across pages', () => {
  // 실제로 소제목만 1쪽에 남았던 입력과 같은 구성 (본문 2문장 × 3, × 4)
  const two = '책의 지면은 글이 놓이는 자리이면서 읽는 속도를 정하는 장치다. 본문의 크기와 행간, 제목의 위계는 서로 맞물려 하나의 인상을 만든다. '
  for (let a = 1; a <= 6; a += 1) {
    for (let b = 1; b <= 8; b += 1) {
      const text = `# 서문\n\n${two.repeat(a)}\n\n## 두 번째\n\n${two.repeat(b)}`
      const textBlocks = parseDocumentStructure({ title: 't', text }).text_blocks
      const plan = buildContentGroupPlan({
        contentGroupModel: buildContentGroups({ textBlocks, imageCount: 1 }),
        textBlocks,
        gridSettings: { columns: 4, rows: 12, gutter_mm: 5.5, page_size: 'A5' },
        imageAspectRatios: [1.5],
      })
      const pageOf = (source) => plan.pages.findIndex((p) => p.elements.some((el) => el.text_source === source))
      assert.equal(pageOf('paragraph_3'), pageOf('paragraph_4'), `a=${a} b=${b}`)
    }
  }
})
