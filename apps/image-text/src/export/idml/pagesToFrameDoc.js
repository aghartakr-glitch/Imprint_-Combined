// Text+Image 의 resolvedPages(layout.json 의 idmlSource) → 프레임 문서 → IDML.
// buildLatex.js 가 \begin{textblock*} 로 놓는 것과 같은 좌표·역할 구성을 따른다. buildLatex.js 는 수정하지 않는다.
//
// 지원: 텍스트 틀(역할별 스타일), 이미지 틀(경로 연결, cover-crop 반영), 러닝헤드, 쪽번호(고정 숫자)
// 미지원/근사: 각주(경고로 알림), 캡션 배경 상자(검정 박스 대신 글자만), 이미지 실제 비율(틀 크기로 배치)
import { frameDocToIdml } from './framesToIdml.js'
import { DEFAULT_TYPOGRAPHY, FONT_FAMILIES } from '../../core/typography/typographyProfile.js'

// buildLatex.js / layoutConstants.js 의 값과 같다 (layoutConstants 는 Node 전용 모듈을 불러와 브라우저에서 못 쓴다).
const TITLE_VERTICAL_POSITION_RATIO = 0.4

const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' }

// 타이포 프로필(layout.json 의 idmlSource.typography)의 크기·서체 그대로 스타일을 만든다.
// 프로필이 없는 예전 결과는 DEFAULT_TYPOGRAPHY(예전 고정값)로 처리한다.
function styles(p) {
  const bodyFont = FONT_FAMILIES[p.bodyFamily].idml
  const headFont = FONT_FAMILIES[p.headingFamily].idml
  const body = { fontFamily: bodyFont, fontStyle: 'Regular', sizePt: p.bodyPt, leadingPt: p.bodyLeadingPt }
  const head = (sizePt, leadingPt) => ({ fontFamily: headFont, fontStyle: 'Bold', sizePt, leadingPt })
  return {
    Body: body,
    Title: head(p.titlePt, p.titleLeadingPt),
    'Title Centered': { ...head(p.titlePt, p.titleLeadingPt), justification: 'center' },
    'Title Minimal': { fontFamily: headFont, fontStyle: 'Regular', sizePt: p.titlePt, leadingPt: p.titleLeadingPt },
    'Section Title': head(p.sectionPt, p.sectionLeadingPt),
    'Case Title KO': head(p.caseKoPt, p.caseKoLeadingPt),
    'Case Title EN': head(p.caseEnPt, p.caseEnLeadingPt),
    Credit: { fontFamily: bodyFont, fontStyle: 'Regular', sizePt: p.creditPt, leadingPt: p.creditLeadingPt },
    Caption: { fontFamily: bodyFont, fontStyle: 'Regular', sizePt: p.captionPt, leadingPt: p.captionLeadingPt, justification: 'right' },
    'Page Number': { fontFamily: bodyFont, fontStyle: 'Regular', sizePt: p.folioPt, leadingPt: p.folioLeadingPt },
    'Running Head': { fontFamily: bodyFont, fontStyle: 'Regular', sizePt: p.runningHeadPt, leadingPt: p.runningHeadLeadingPt },
    'Running Head Italic': { fontFamily: bodyFont, fontStyle: 'Regular', sizePt: p.runningHeadPt, leadingPt: p.runningHeadLeadingPt },
    'Running Head Caps': { fontFamily: bodyFont, fontStyle: 'Regular', sizePt: p.runningHeadPt, leadingPt: p.runningHeadLeadingPt },
  }
}

const ROLE_STYLE = {
  title: 'Title', section_title: 'Section Title', section_label: 'Section Title', label: 'Section Title',
  case_title: 'Case Title KO', case_title_ko: 'Case Title KO', case_title_en: 'Case Title EN',
  case_body: 'Body', credit: 'Credit', caption: 'Caption', body: 'Body',
}
const TITLE_STYLE_BY_THEME = { 'bold-left': 'Title', 'centered-rule': 'Title Centered', minimal: 'Title Minimal' }
const RUNNING_HEAD_BY_THEME = { 'bold-left': 'Running Head', 'centered-rule': 'Running Head Italic', minimal: 'Running Head Caps' }
const MM_TO_PT = 72 / 25.4

function clean(text) {
  return String(text ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\[\^(\d+)\]/g, (_m, d) => [...d].map((ch) => SUP[ch]).join(''))
    .trim()
}

const paras = (style, text) => clean(text).split(/\n+/).filter(Boolean).map((t) => ({ style, text: t }))

function leftMargin(pageNumber, g) {
  return pageNumber % 2 === 1 ? g.marginInnerMm : g.marginOuterMm
}

function gapAfterMm(role) {
  if (['body', 'continuation_body', 'quote', 'lead', 'list_item'].includes(role)) return 3
  if (role === 'credit' || role === 'caption') return 1
  return 2
}

export function pagesToFrameDoc(source) {
  const { typography = DEFAULT_TYPOGRAPHY, pages = [], geometry: g, typographicTheme = 'bold-left', runningHeadText = '', footnotes = null } = source
  const warnings = []
  if (footnotes && (Array.isArray(footnotes) ? footnotes.length : Object.keys(footnotes).length)) {
    warnings.push('각주는 아직 변환하지 않습니다 (본문에 위첨자 번호만 남습니다)')
  }
  const titleStyle = TITLE_STYLE_BY_THEME[typographicTheme] ?? 'Title'
  const rhStyle = RUNNING_HEAD_BY_THEME[typographicTheme] ?? 'Running Head'
  const contentW = g.pageWidthMm - g.marginInnerMm - g.marginOuterMm

  const outPages = pages.map((page, i) => {
    const pn = i + 1
    const items = []
    for (const img of page.images ?? []) {
      const x = img.fullBleed ? img.xMm : leftMargin(pn, g) + img.xMm
      const y = img.fullBleed ? img.yMm : g.marginTopMm + img.yMm
      const c = img.cover
      items.push({
        type: 'image', xMm: x, yMm: y, wMm: img.wMm, hMm: img.hMm, link: String(img.path ?? ''),
        crop: c ? { leftMm: c.trimLeftMm, topMm: c.trimTopMm, rightMm: c.trimRightMm, bottomMm: c.trimBottomMm } : undefined,
      })
    }
    if (page.type === 'title-page') {
      const z = page.textZone
      items.push({
        type: 'text', xMm: leftMargin(pn, g) + z.xMm, yMm: g.marginTopMm + z.yMm + z.hMm * TITLE_VERTICAL_POSITION_RATIO,
        wMm: z.wMm, hMm: z.hMm || 100, paragraphs: paras(titleStyle, page.title),
      })
    } else if (Array.isArray(page.textBlocks) && page.textBlocks.length) {
      // flow_group_id 가 같은 블록은 buildLatex 가 한 틀로 묶는다 — 여기서도 같은 규칙으로 묶는다.
      const groups = new Map()
      const order = []
      page.textBlocks.forEach((tb, idx) => {
        if (!tb.slice || !tb.zone) return
        const key = tb.flow_group_id == null ? `s${idx}` : `${tb.flow_group_id}:${Math.round((tb.zone.xMm || 0) * 10)}:${Math.round((tb.zone.wMm || 0) * 10)}`
        if (!groups.has(key)) { groups.set(key, []); order.push(key) }
        groups.get(key).push(tb)
      })
      for (const key of order) {
        const blocks = groups.get(key).sort((a, b) => ((a.zone.yMm ?? 0) - (b.zone.yMm ?? 0)) || ((a.zone.xMm ?? 0) - (b.zone.xMm ?? 0)))
        const first = blocks[0].zone
        const bottom = Math.max(...blocks.map((tb) => (tb.zone.yMm || 0) + (tb.zone.hMm || 0)))
        const paragraphs = blocks.flatMap((tb, bi) => {
          const style = ROLE_STYLE[tb.role] ?? 'Body'
          const list = paras(style, tb.slice)
          if (bi < blocks.length - 1 && list.length) list[list.length - 1].gapAfterMm = gapAfterMm(tb.role)
          return list
        })
        items.push({
          type: 'text', xMm: leftMargin(pn, g) + first.xMm, yMm: g.marginTopMm + first.yMm,
          wMm: first.wMm, hMm: Math.max(first.hMm || 0, bottom - first.yMm), paragraphs,
        })
      }
    } else if (page.textZone && page.textSlice) {
      const z = page.textZone
      items.push({ type: 'text', xMm: leftMargin(pn, g) + z.xMm, yMm: g.marginTopMm + z.yMm, wMm: z.wMm, hMm: z.hMm || 100, paragraphs: paras('Body', page.textSlice) })
    }
    // 러닝헤드 + 쪽번호 (buildLatex.runningHeadBlock 과 같은 위치)
    const left = pn % 2 === 1
    const yMm = g.marginTopMm - 8
    if (runningHeadText) {
      items.push({
        type: 'text', xMm: left ? g.marginOuterMm : g.marginInnerMm, yMm, wMm: contentW, hMm: 6,
        paragraphs: [{ style: rhStyle, text: String(runningHeadText), align: left ? 'right' : 'left' }],
      })
    }
    items.push({
      type: 'text', xMm: left ? g.marginOuterMm : g.pageWidthMm - g.marginOuterMm - 15, yMm, wMm: 15, hMm: 6,
      paragraphs: [{ style: 'Page Number', text: String(pn), align: left ? 'left' : 'right' }],
    })
    return { items }
  })

  const paragraphStyles = styles(typography)
  // 단락별 정렬·간격은 스타일 변형으로 흡수한다 (프레임 작성기는 스타일 이름만 안다).
  for (const p of outPages) {
    for (const it of p.items) {
      if (it.type !== 'text') continue
      for (const para of it.paragraphs) {
        const base = paragraphStyles[para.style]
        const variant = `${para.style}${para.align ? ` ${para.align}` : ''}${para.gapAfterMm ? ` gap${para.gapAfterMm}` : ''}`
        if (variant !== para.style) {
          paragraphStyles[variant] = { ...base, ...(para.align ? { justification: para.align } : {}), ...(para.gapAfterMm ? { spaceAfterPt: para.gapAfterMm * MM_TO_PT } : {}) }
          para.style = variant
        }
        delete para.align
        delete para.gapAfterMm
      }
    }
  }

  return {
    doc: { page: { widthMm: g.pageWidthMm, heightMm: g.pageHeightMm }, colors: {}, paragraphStyles, pages: outPages },
    warnings,
  }
}

export function pagesToIdml(source) {
  const { doc, warnings } = pagesToFrameDoc(source)
  return { bytes: frameDocToIdml(doc), warnings }
}
