// Cover 의 params(= output.json 의 params, 화면의 result.params) → 프레임 문서 → IDML.
// generate.js 가 \begin{textblock*} 로 놓는 것과 같은 mm 좌표·크기·색을 쓴다. generate.js 는 수정하지 않는다.
//
// 지원: 배경(종이색) 사각형, 텍스트 틀(크기·행간·정렬·굵기·색), 가로/세로 구분선(rule)
// 근사/미지원(경고로 알림): 글자단위 효과(title_effect), 글리프 격자(glyph_matrix), 회전(rotate_deg),
//   한 블록 안의 한글+영문 글꼴 분리(한 가지 글꼴로 지정), 자간
import { frameDocToIdml } from './framesToIdml.js'

const UNESCAPE = [
  [/\\textbackslash\{\}/g, '\\'], [/\\textasciitilde\{\}/g, '~'], [/\\textasciicircum\{\}/g, '^'],
  [/\\([&%$#_{}])/g, '$1'], [/~/g, ' '],
]

function plain(text) {
  let t = String(text ?? '')
  for (const [re, rep] of UNESCAPE) t = t.replace(re, rep)
  return t.split(/\s*\\\\\s*/).map((s) => s.trim()).filter(Boolean)
}

function hexToCmyk(hex) {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(String(hex ?? ''))
  if (!m) return null
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255)
  const k = 1 - Math.max(r, g, b)
  if (k >= 1) return [0, 0, 0, 100]
  return [(1 - r - k) / (1 - k), (1 - g - k) / (1 - k), (1 - b - k) / (1 - k), k].map((v) => Math.round(v * 1000) / 10)
}

const ALIGN = { center: 'center', right: 'right', left: 'left' }

export function coverToFrameDoc(params) {
  const warnings = []
  const p = params ?? {}
  const colors = {}
  const colorName = (hex, fallback) => {
    const cmyk = hexToCmyk(hex)
    if (!cmyk) return fallback
    const name = `C${String(hex).replace('#', '').toUpperCase()}`
    colors[name] = cmyk
    return name
  }
  const paper = colorName(p.paper_color_hex ?? '#EFE1CE', 'Paper')
  const text = colorName(p.text_color_hex ?? '#323232', 'Black')

  const items = [{ type: 'rect', xMm: 0, yMm: 0, wMm: p.width_mm, hMm: p.height_mm, fill: paper }]
  const paragraphStyles = {}
  const noted = new Set()
  const note = (msg) => { if (!noted.has(msg)) { noted.add(msg); warnings.push(msg) } }

  for (const b of p.blocks ?? []) {
    if (b.layout_mode === 'rule') {
      const t = Math.min(0.5, Math.max(0.2, Number(b.font_size_pt) || 0.4)) / 72 * 25.4
      items.push(b.rule_orientation === 'vertical'
        ? { type: 'rect', xMm: b.x, yMm: b.y, wMm: t, hMm: b.height, fill: text }
        : { type: 'rect', xMm: b.x, yMm: b.y, wMm: b.width, hMm: t, fill: text })
      continue
    }
    if (b.layout_mode === 'glyph_matrix') { note('글리프 격자 블록은 변환하지 않았습니다'); continue }
    if (b.title_effect && b.title_effect !== 'none') note('글자단위 효과(title_effect)는 일반 텍스트로 바꿨습니다')
    if (b.rotate_deg) note('회전된 텍스트는 회전 없이 놓았습니다')

    const family = b.script === 'en' ? (p.font_family_en ?? p.font_family_kr) : (p.font_family_kr ?? p.font_family_en)
    if (!family) { note('글꼴 이름이 없어 Pretendard로 지정했습니다') }
    const color = colorName(b.color_hex, text)
    const size = Number(b.font_size_pt) || 12
    const leading = Number(b.line_height_pt) || Math.round(size * 1.35 * 10) / 10
    const bold = !!b.bold
    const align = ALIGN[b.text_align] ?? 'left'
    const style = `${b.role ?? 'text'} ${size}/${leading} ${bold ? 'B' : 'R'} ${align} ${color}`
    paragraphStyles[style] = {
      fontFamily: family || 'Pretendard', fontStyle: bold ? 'Bold' : 'Regular', sizePt: size, leadingPt: leading,
      justification: align, color,
    }
    const lines = plain(b.raw_text && !String(b.text ?? '').includes('\\\\') ? b.raw_text : b.text)
    const hMm = Number(b.height) || Math.max(lines.length, 1) * leading * 25.4 / 72 + 2
    items.push({ type: 'text', xMm: b.x, yMm: b.y, wMm: b.width, hMm, paragraphs: lines.map((t) => ({ style, text: t })) })
  }
  if (!Object.keys(paragraphStyles).length) paragraphStyles.Empty = { fontFamily: 'Pretendard', sizePt: 10, leadingPt: 12 }
  warnings.push('글꼴은 파일로 들어가지 않습니다. 같은 글꼴이 설치되어 있어야 합니다')

  return {
    doc: { page: { widthMm: p.width_mm, heightMm: p.height_mm }, colors, paragraphStyles, pages: [{ items }] },
    warnings,
  }
}

export function coverToIdml(params) {
  const { doc, warnings } = coverToFrameDoc(params)
  return { bytes: frameDocToIdml(doc), warnings }
}
