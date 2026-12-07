// 글자 수로 쪽 나눔을 어림합니다. 실제 조판이 아니라 참고용 추정입니다.
//
// 하는 일:
//   1. 본문 문단이 몇 쪽에 걸쳐 흐르는지 계산합니다 (쪽 수 추정).
//   2. 각주 문단(스타일 'Footnote')을 직전 본문 문단이 끝나는 쪽에 붙입니다.
//   3. 쪽마다 각주 영역의 높이를 계산해 본문 프레임을 그만큼 줄일 수 있게 합니다.
//
// 각주는 LaTeX처럼 해당 쪽 아래에 모입니다. 추정이라 실제 InDesign 흐름과 한 쪽쯤 어긋날 수 있습니다.

export const FOOTNOTE_STYLE = 'Footnote'
export const NOTE_GAP_PT = 10 // 본문과 각주 사이 (.sty \skip\footins)

// 한글·한자는 전각(1em), 그 밖의 글자는 대략 0.55em로 봅니다.
function textWidth(text, sizePt) {
  let w = 0
  for (const ch of text) {
    const code = ch.codePointAt(0)
    const wide = (code >= 0x1100 && code <= 0x11ff) || (code >= 0x2e80 && code <= 0xd7ff) || (code >= 0xf900 && code <= 0xfaff) || (code >= 0xff00 && code <= 0xffef)
    w += sizePt * (wide ? 1 : 0.55)
  }
  return w
}

function blockHeight(block, style, widthPt) {
  const text = block.runs.map((r) => r.text).join('')
  const usable = Math.max(1, widthPt - (style.leftIndentPt ?? 0) - (style.rightIndentPt ?? 0))
  const lines = Math.max(1, Math.ceil((textWidth(text, style.sizePt) * 1.03) / usable))
  return lines * style.leadingPt + (style.spaceBeforePt ?? 0) + (style.spaceAfterPt ?? 0)
}

/**
 * @returns {{ pageCount: number, notes: Array<Array<object>>, noteHeights: number[] }}
 *   notes[i]: i번째 쪽 아래에 놓을 각주 블록들, noteHeights[i]: 그 영역 높이(pt, 간격 포함)
 */
export function paginate(blocks, styles, page) {
  const { widthPt: W, heightPt: H, marginsPt: m } = page
  const textW = W - m.inside - m.outside
  const cols = page.columns.count
  const colW = (textW - (cols - 1) * page.columns.gutterPt) / cols
  const frameH = H - m.top - m.bottom
  const para = styles.paragraph

  const pages = [{ used: 0, noteH: 0, notes: [] }]
  const capacityOf = (p) => {
    const free = frameH - (p.noteH > 0 ? p.noteH + NOTE_GAP_PT : 0)
    return Math.max(0, free) * cols
  }

  for (const b of blocks) {
    const style = para[b.style]
    if (!style) continue
    const cur = pages[pages.length - 1]
    if (b.style === FOOTNOTE_STYLE) {
      cur.notes.push(b)
      cur.noteH += blockHeight(b, style, textW)
      continue
    }
    let remaining = blockHeight(b, style, colW)
    let guard = 0
    while (remaining > 0 && guard++ < 10000) {
      const p = pages[pages.length - 1]
      let cap = capacityOf(p)
      if (cap <= 0 && p.used === 0) cap = frameH * cols // 각주가 쪽을 다 채워도 진행 보장
      const free = cap - p.used
      if (free < style.leadingPt * 0.5) {
        pages.push({ used: 0, noteH: 0, notes: [] })
        continue
      }
      const take = Math.min(free, remaining)
      p.used += take
      remaining -= take
    }
  }

  return {
    pageCount: Math.max(1, pages.length),
    notes: pages.map((p) => p.notes),
    noteHeights: pages.map((p) => (p.noteH > 0 ? Math.ceil(p.noteH + 2) : 0)),
  }
}
