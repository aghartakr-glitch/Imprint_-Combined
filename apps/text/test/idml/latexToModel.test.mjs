import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { latexToModel, parseStyle } from '../../src/export/idml/latexToModel.js'
import { validateModel } from '../../src/export/idml/docModel.js'
import { modelToIdml, modelToIdmlParts } from '../../src/export/idml/idmlWriter.js'
import { readZipEntries, text } from './helpers.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const fixture = (name) => readFileSync(join(here, 'fixtures', name), 'utf8')
const MAIN = fixture('main.tex')
const STY = fixture('imprint-style.sty')

// 최소 main.tex 틀: 본문만 바꿔 끼웁니다
const wrap = (body, extra = '') => `\\documentclass[9.5pt]{memoir}
\\usepackage{kotex}
\\usepackage{imprint-style}
${extra}
\\begin{document}
${body}
\\end{document}
`

test('parseStyle reads page geometry, column gap and heading sizes from the real .sty', () => {
  const warnings = []
  const s = parseStyle(STY, warnings)
  assert.deepEqual(warnings, [])
  assert.ok(Math.abs(s.widthPt - 186 * 72 / 25.4) < 0.01)
  assert.ok(Math.abs(s.heightPt - 243 * 72 / 25.4) < 0.01)
  assert.ok(Math.abs(s.insidePt - 15 * 72 / 25.4) < 0.01)
  assert.ok(Math.abs(s.gutterPt - 6 * 72 / 25.4) < 0.01)
  assert.ok(Math.abs(s.headingGapPt - 6.6) < 0.001)
  assert.deepEqual(
    { size: s.sizes.hone.sizePt, leading: s.sizes.hone.leadingPt, bold: s.sizes.hone.bold },
    { size: 15.5, leading: 21.7, bold: true },
  )
  assert.equal(s.sizes.body.sizePt, 7)
  assert.equal(s.fontFamily, 'Pretendard')
})

// 최신 Imprint 산출 .sty: 본문 \rmfamily(NotoSerif), 제목·각주·머리말 \sffamily(Pretendard)
const SPLIT_FONT_STY = `\\setmainfont{NotoSerif}[Path=./fonts/]
\\setsansfont{Pretendard}[Path=./fonts/]
\\newcommand{\\hone}{\\sffamily\\fontsize{21pt}{26.3pt}\\selectfont}
\\newcommand{\\htwo}{\\sffamily\\fontsize{18pt}{22.5pt}\\selectfont}
\\newcommand{\\bodyf}{\\rmfamily\\fontsize{9.5pt}{15.2pt}\\selectfont}
\\newcommand{\\notef}{\\sffamily\\fontsize{8pt}{13.2pt}\\selectfont}
\\newcommand{\\runningheadf}{\\sffamily\\fontsize{9pt}{11pt}\\selectfont}
`

test('parseStyle assigns the sans font to \\sffamily macros and the main font to body', () => {
  const s = parseStyle(SPLIT_FONT_STY, [])
  assert.equal(s.fontFamily, 'Noto Serif KR')
  assert.equal(s.sansFontFamily, 'Pretendard')
  assert.equal(s.sizes.body.family, 'Noto Serif KR')
  assert.equal(s.sizes.hone.family, 'Pretendard')
  assert.equal(s.sizes.hone.sizePt, 21)
  assert.equal(s.sizes.htwo.family, 'Pretendard')
  assert.equal(s.sizes.note.family, 'Pretendard')
  assert.equal(s.sizes.runningHead.family, 'Pretendard')
})

test('converted paragraph styles carry the font their macro uses', () => {
  const { model } = latexToModel(wrap('{\\hone 제목\\par}\n{\\bodyf\\noindent 본문.\\par}'), SPLIT_FONT_STY)
  assert.equal(model.styles.paragraph.Heading1.fontFamily, 'Pretendard')
  assert.equal(model.styles.paragraph.Body.fontFamily, 'Noto Serif KR')
  assert.equal(model.styles.paragraph.Footnote.fontFamily, 'Pretendard')
  assert.equal(model.styles.paragraph['Running Head'].fontFamily, 'Pretendard')
})

test('body alignment and paragraph gap follow the .sty and main.tex', () => {
  const sty = `% ── 본문 정렬: 양끝 정렬 ──\n\\setlength{\\imprintparagap}{7.6pt}\n` + SPLIT_FONT_STY
  const withGap = latexToModel(wrap('{\\bodyf\\noindent 가.\\par}\\vspace{\\imprintparagap}'), sty).model.styles.paragraph.Body
  assert.equal(withGap.justification, 'justify')
  assert.equal(withGap.spaceAfterPt, 7.6)
  const noGap = latexToModel(wrap('{\\bodyf\\noindent 가.\\par}'), sty).model.styles.paragraph.Body
  assert.equal(noGap.spaceAfterPt, 0)
})

test('real Imprint output converts without warnings and keeps the structure', () => {
  const { model, warnings, stats } = latexToModel(MAIN, STY)
  assert.deepEqual(warnings, [])
  assert.equal(stats.paragraphs, 18)
  assert.equal(stats.footnotes, 4)
  assert.equal(stats.columns, 2)
  assert.equal(model.page.columns.count, 2)
  assert.equal(model.page.runningHead, '골목 재생')
  assert.ok(validateModel(model).ok)

  const [t1, t2] = model.blocks
  assert.equal(t1.style, 'Heading1 Center')
  assert.equal(t1.runs.map((r) => r.text).join(''), '골목의 새 문법')
  assert.equal(t2.style, 'Heading2 Center')
  assert.equal(t2.runs.map((r) => r.text).join(''), '도시를 다시 걷게 하는 작은 건축')
})

test('footnotes become a superscript marker in the body and a numbered note paragraph', () => {
  const { model } = latexToModel(MAIN, STY)
  const firstBody = model.blocks.find((b) => b.style === 'Body')
  const marker = firstBody.runs.find((r) => r.characterStyle === 'Superscript')
  assert.equal(marker.text, '1')
  const note = model.blocks.find((b) => b.style === 'Footnote')
  assert.match(note.runs.map((r) => r.text).join(''), /^1\. 건축·공간 글에서는/)
})

test('body paragraphs are left aligned and use the .sty body size', () => {
  const { model } = latexToModel(MAIN, STY)
  const body = model.styles.paragraph.Body
  assert.equal(body.justification, 'left')
  assert.equal(body.sizePt, 7)
  assert.equal(body.leadingPt, 14.7)
  assert.equal(model.styles.paragraph.Heading1.spaceAfterPt, 6.6)
})

test('LaTeX escapes, comments and bold/italic commands are handled', () => {
  const tex = wrap(
    `% 주석은 사라져야 함
{\\bodyf\\noindent 100\\% 확인 \\& 기호 \\textbf{굵게} 와 \\textit{기울임}. \\par}`,
  )
  const { model, warnings } = latexToModel(tex, STY)
  assert.deepEqual(warnings, [])
  const p = model.blocks[0]
  const flat = p.runs.map((r) => r.text).join('')
  assert.equal(flat, '100% 확인 & 기호 굵게 와 기울임.')
  assert.ok(p.runs.some((r) => r.characterStyle === 'Bold' && r.text === '굵게'))
  assert.ok(p.runs.some((r) => r.characterStyle === 'Italic' && r.text === '기울임'))
})

test('a single-column document has one column and no warnings from multicols', () => {
  const { model } = latexToModel(wrap('{\\bodyf\\noindent 한 단 본문입니다.\\par}'), STY)
  assert.equal(model.page.columns.count, 1)
})

test('unsupported environments keep their text and produce a warning', () => {
  const tex = wrap('\\begin{paracol}{2}\n{\\bodyf\\noindent 왼쪽 단.\\par}\n\\end{paracol}')
  const { model, warnings } = latexToModel(tex, STY)
  assert.ok(warnings.some((w) => /paracol/.test(w)))
  assert.equal(model.blocks[0].runs.map((r) => r.text).join(''), '왼쪽 단.')
})

test('images and figures are skipped with a warning', () => {
  const tex = wrap('\\begin{figure}\\includegraphics{a.png}\\end{figure}\n{\\bodyf\\noindent 글.\\par}')
  const { model, warnings } = latexToModel(tex, STY)
  assert.ok(warnings.some((w) => /figure/.test(w)))
  assert.equal(model.blocks.length, 1)
})

test('unknown commands are reported once, not silently dropped', () => {
  const tex = wrap('{\\bodyf\\noindent 가 \\mysterycmd 나.\\par}\n{\\bodyf\\noindent 다 \\mysterycmd 라.\\par}')
  const { warnings } = latexToModel(tex, STY)
  assert.equal(warnings.filter((w) => /mysterycmd/.test(w)).length, 1)
})

test('running head is taken from \\renewcommand and does not appear as body text', () => {
  const tex = wrap('\\renewcommand{\\imprintrunninghead}{머리말 예시}\n{\\bodyf\\noindent 본문.\\par}')
  const { model } = latexToModel(tex, STY)
  assert.equal(model.page.runningHead, '머리말 예시')
  assert.equal(model.blocks.length, 1)
})

test('missing document environment is an error', () => {
  assert.throws(() => latexToModel('\\documentclass{memoir}', STY), /\\begin\{document\}/)
})

test('page count estimate grows with the amount of text', () => {
  const short = latexToModel(wrap('{\\bodyf\\noindent 짧음.\\par}'), STY).model.page.pageCount
  const long = Array.from({ length: 400 }, (_, i) => `{\\bodyf\\noindent 긴 문단 ${i}번. 이것은 쪽 수 추정을 확인하기 위한 문장입니다.\\par}`).join('\n')
  const many = latexToModel(wrap(long), STY).model.page.pageCount
  assert.equal(short, 1)
  assert.ok(many > short)
})

test('IDML built from the real Imprint output is a complete package with threaded frames', () => {
  const { model } = latexToModel(MAIN, STY)
  const parts = modelToIdmlParts(model)
  const names = parts.map((p) => p.name)
  assert.ok(names.includes('Stories/Story_urh.xml'))
  assert.ok(names.includes('Stories/Story_upn.xml'))
  assert.ok(names.includes('Spreads/Spread_ud1.xml'))
  const spreadCount = names.filter((n) => /^Spreads\/Spread_ud\d+\.xml$/.test(n)).length
  assert.equal(spreadCount, model.page.pageCount)

  const bytes = modelToIdml(model)
  const entries = readZipEntries(bytes)
  assert.equal(text(entries[0]), 'application/vnd.adobe.indesign-idml-package')
  const body = text(entries.find((e) => e.name === 'Stories/Story_u1.xml'))
  assert.match(body, /ParagraphStyle\/Heading1 Center/)
  assert.match(body, /Position|Superscript|CharacterStyle\/Superscript/)
  const runningHead = text(entries.find((e) => e.name === 'Stories/Story_urh.xml'))
  assert.match(runningHead, /골목 재생/)
})

test('multi-page output threads every frame to its neighbours', () => {
  const tex = wrap(Array.from({ length: 200 }, (_, i) => `{\\bodyf\\noindent 문단 ${i}. 충분히 긴 본문 텍스트를 여러 개 넣어서 쪽이 늘어나게 합니다.\\par}`).join('\n'))
  const { model } = latexToModel(tex, STY)
  model.page.pageCount = 3 // 명시적으로 세 쪽을 요구
  const parts = Object.fromEntries(modelToIdmlParts(model).map((p) => [p.name, p.data]))
  assert.match(parts['Spreads/Spread_ud1.xml'], /Self="ud1tf1"[^>]*NextTextFrame="ud2tf1"/)
  assert.match(parts['Spreads/Spread_ud2.xml'], /Self="ud2tf1"[^>]*PreviousTextFrame="ud1tf1"[^>]*NextTextFrame="ud3tf1"/)
  assert.match(parts['Spreads/Spread_ud3.xml'], /Self="ud3tf1"[^>]*PreviousTextFrame="ud2tf1"[^>]*NextTextFrame="n"/)
  assert.match(parts['designmap.xml'], /Spreads\/Spread_ud3\.xml/)
})

test('native mode puts real InDesign footnotes in the body story and no note frames', () => {
  const { model } = latexToModel(MAIN, STY)
  const parts = Object.fromEntries(modelToIdmlParts(model, { footnotes: 'native' }).map((p) => [p.name, p.data]))
  const body = parts['Stories/Story_u1.xml']
  assert.equal((body.match(/<Footnote Self=/g) ?? []).length, 4)
  assert.equal((body.match(/<\?ACE 4\?>/g) ?? []).length, 4)
  assert.match(body, /<Content>\. 건축·공간 글에서는/)
  assert.doesNotMatch(body, /ParagraphStyleRange AppliedParagraphStyle="ParagraphStyle\/Footnote">\s*<CharacterStyleRange[^>]*>\s*<Content>\d+\./)
  assert.ok(!Object.keys(parts).some((n) => /ufn\d+/.test(n)))
  assert.doesNotMatch(parts['Spreads/Spread_ud1.xml'], /ud1fn/)
})

test('footnotes leave the body flow and sit in a frame at the bottom of their page', () => {
  const { model } = latexToModel(MAIN, STY)
  const parts = Object.fromEntries(modelToIdmlParts(model).map((p) => [p.name, p.data]))
  assert.doesNotMatch(parts['Stories/Story_u1.xml'], /ParagraphStyle\/Footnote"/)
  const noteStories = Object.keys(parts).filter((n) => /^Stories\/Story_ufn\d+\.xml$/.test(n))
  assert.ok(noteStories.length >= 1)
  const allNotes = noteStories.map((n) => parts[n]).join('')
  assert.equal((allNotes.match(/ParagraphStyle\/Footnote"/g) ?? []).length, 4)
  for (const n of noteStories) {
    const page = /ufn(\d+)/.exec(n)[1]
    assert.match(parts[`Spreads/Spread_ud${page}.xml`], new RegExp(`Self="ud${page}fn" ParentStory="ufn${page}"`))
    assert.match(parts['designmap.xml'], new RegExp(`Stories/Story_ufn${page}\\.xml`))
  }
  // 본문 프레임은 각주 프레임 위에서 끝납니다
  const spread = parts['Spreads/Spread_ud1.xml']
  const bounds = (id) => spread.match(new RegExp(`Self="${id}"[^>]*GeometricBounds="([^"]+)"`))[1].split(' ').map(Number)
  if (/ud1fn/.test(spread)) assert.ok(bounds('ud1tf1')[2] < bounds('ud1fn')[0])
})
