// 생성 레이어 검증 (node tests/generate.test.mjs)
import assert from 'node:assert'
import { readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveParams, resolveBlocksLayout } from '../src/core/resolveParams.js'
import { buildRun, buildTokens, fillTemplate, latexEscape } from '../src/core/generate.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }
const at = async (name, fn) => { await fn(); pass++; console.log(`  ✓ ${name}`) }

t('latexEscape 가 특수문자를 처리한다', () => {
  assert.equal(latexEscape('A & B_50% #1'), 'A \\& B\\_50\\% \\#1')
})

t('buildTokens 가 블록 폭을 계산한다(0보다 큼)', () => {
  const p = resolveParams({ book_type: '소설' })
  const tok = buildTokens({ title: 'X' }, p)
  assert.ok(tok.TITLE_BLOCK_WIDTH > 0)
  assert.equal(tok.PAGE_WIDTH, p.width_mm)
})

t('fillTemplate strict: 미치환 토큰이 있으면 throw', () => {
  assert.throws(() => fillTemplate('a {{MISSING}} b', {}))
  assert.equal(fillTemplate('a {{X}} b', { X: 1 }), 'a 1 b')
})


t('resolveBlocksLayout: bracket matrix intent는 제목 조각을 glyph_matrix로 승격한다', () => {
  const params = resolveBlocksLayout({
    width_mm: 148,
    height_mm: 210,
    margin_top: 16,
    margin_bottom: 18,
    margin_left: 16,
    margin_right: 16,
    grid_columns: 8,
    grid_rows: 10,
    baseline_grid: 14,
    font_class: 'serif',
    letter_spacing: 0,
    blocks: [
      { id: 'title_1', content_source: 'custom', custom_text: '머무르지', column_start: 1, column_span: 4, row_start: 1, row_span: 1, text_align: 'left', font_size_pt: 32, bold: true },
      { id: 'title_2', content_source: 'custom', custom_text: '않는 사람의 노래', column_start: 3, column_span: 5, row_start: 2, row_span: 1, text_align: 'left', font_size_pt: 28, bold: true },
    ],
  }, {
    title: '머무르지 않는 사람의 노래',
    intent: '대괄호 음절 해체 bracket matrix 텍스트 장벽',
  })

  const titleBlock = params.blocks.find((b) => b.id === 'title_bracket_matrix')
  assert.ok(titleBlock)
  assert.equal(titleBlock.layout_mode, 'glyph_matrix')
  assert.equal(titleBlock.raw_text, '머무르지 않는 사람의 노래')
  assert.ok(!params.blocks.some((b) => /^title_[12]$/.test(b.id)))
})
await at('buildRun: 실제 템플릿이 토큰 없이 완전 치환된다', async () => {
  const styTemplate = await readFile(join(ROOT, 'templates', 'cover_style_template.sty'), 'utf8')
  const texTemplate = await readFile(join(ROOT, 'templates', 'cover_template.tex'), 'utf8')
  const nl = { book_type: '에세이', moods: ['조용한'], title_treatments: ['제목이 가운데 오게'] }
  const params = resolveParams(nl)
  const { files } = buildRun({ runId: 'run_test', info: { title: '제목 & 부제', author: '저자' }, nl, params, styTemplate, texTemplate })
  // 미치환 토큰 없음(strict 통과)
  assert.ok(!files['cover_style.sty'].includes('{{'))
  assert.ok(!files['cover.tex'].includes('{{'))
  // 핵심 값/이스케이프 반영
  assert.ok(files['cover_style.sty'].includes(`paperwidth=${params.width_mm}mm`))
  assert.ok(files['cover.tex'].includes('제목 \\& 부제'))
  // 6개 산출 파일
  assert.deepEqual(Object.keys(files).sort(),
    ['cover.tex', 'cover_content.txt', 'cover_style.sty', 'experiment_log.md', 'input.json', 'output.json'])
})

await at('buildRun: glyph_matrix 블록은 대괄호 음절 TikZ 노드로 렌더링된다', async () => {
  const styTemplate = await readFile(join(ROOT, 'templates', 'cover_style_template.sty'), 'utf8')
  const texTemplate = await readFile(join(ROOT, 'templates', 'cover_template.tex'), 'utf8')
  const params = resolveBlocksLayout({
    width_mm: 148,
    height_mm: 210,
    margin_top: 16,
    margin_bottom: 18,
    margin_left: 16,
    margin_right: 16,
    grid_columns: 8,
    grid_rows: 10,
    baseline_grid: 14,
    font_class: 'serif',
    letter_spacing: 0,
    blocks: [
      { id: 'title_bracket_matrix', content_source: 'title', layout_mode: 'glyph_matrix', glyph_unit: 'syllable', glyph_columns: 8, glyph_stair: true, column_start: 1, column_span: 8, row_start: 1, row_span: 4, text_align: 'left', font_size_pt: 10, bold: false },
    ],
  }, { title: '머무르지 않는 사람의 노래' })
  const { files } = buildRun({ runId: 'run_glyph_test', info: { title: '머무르지 않는 사람의 노래' }, nl: {}, params, styTemplate, texTemplate })

  assert.ok(files['cover.tex'].includes('glyph_matrix'))
  assert.ok(files['cover.tex'].includes('\\begin{tikzpicture}'))
  assert.ok(files['cover.tex'].includes('【머】'))
  assert.ok(files['cover.tex'].includes('【래】'))
})
console.log(`\n${pass} passed`)
