// Imprint 산출물(main.tex + imprint-style.sty) → 문서 모델(IR) 변환기
//
// Imprint가 LLM으로 만든 LaTeX는 형식이 대체로 고정되어 있습니다. 이 변환기는 그 형식의 부분집합만 읽습니다.
//   - .sty: \geometry 판형·여백, \hone/\htwo/\hthree/\bodyf/\notef 크기·행간, \setlength{\columnsep}, 본문 서체
//   - main.tex: \renewcommand{\imprintrunninghead}, \begin{center}, \begin{multicols*}{N},
//               {\hone ...\par} {\htwo ...} {\hthree ...} {\bodyf ...\par}, \footnote{...},
//               \textbf \textit \emph \textsuperscript, \begin{imprintdialogue|imprintquote}
// 읽지 못한 명령과 환경은 버리지 않고 warnings에 남깁니다. 그래서 사용자는 무엇이 빠졌는지 알 수 있습니다.
//
// 아직 다루지 않는 것: \begin{paracol}의 두 단 구조(내용은 한 흐름으로 옮김), \ImpFN 각주 구조,
//   이미지·표(건너뜀), 수식(원문 그대로 둠), 쪽 나눔 정밀 계산(추정치만 씀).

import { validateModel, MODEL_SCHEMA_VERSION } from './docModel.js'
import { paginate } from './paginate.js'
import { readFontCommand } from './fontMap.js'

const PT_PER_MM = 72 / 25.4

const mmOrPtToPt = (value, unit) => (unit === 'mm' ? value * PT_PER_MM : value)

// ---- 공통 도우미 ----

// s[i] === '{' 인 중괄호 묶음을 읽습니다. 이스케이프된 \{ \} 는 무시합니다.
export function readGroup(s, i) {
  if (s[i] !== '{') throw new Error(`중괄호 시작이 아님 (위치 ${i})`)
  let depth = 0
  for (let j = i; j < s.length; j++) {
    const c = s[j]
    if (c === '\\') { j++; continue }
    if (c === '{') depth++
    else if (c === '}') {
      depth--
      if (depth === 0) return { content: s.slice(i + 1, j), end: j + 1 }
    }
  }
  throw new Error(`닫히지 않은 중괄호 (위치 ${i})`)
}

// \begin{name}[{arg}] ... \end{name} 을 중첩을 고려해 읽습니다.
function readEnv(s, i) {
  const m = /^\\begin\{([^}]+)\}/.exec(s.slice(i, i + 200))
  const name = m[1]
  let j = i + m[0].length
  let arg = null
  if (name.startsWith('multicols') || name === 'paracol') {
    const a = /^\s*\{([^}]*)\}/.exec(s.slice(j, j + 40))
    if (a) { arg = a[1].trim(); j += a[0].length }
  }
  const beginTok = `\\begin{${name}}`
  const endTok = `\\end{${name}}`
  let depth = 1
  let k = j
  while (k < s.length) {
    const nb = s.indexOf(beginTok, k)
    const ne = s.indexOf(endTok, k)
    if (ne < 0) throw new Error(`\\end{${name}} 가 없습니다`)
    if (nb >= 0 && nb < ne) {
      depth++
      k = nb + beginTok.length
    } else {
      depth--
      if (depth === 0) return { name, arg, inner: s.slice(j, ne), end: ne + endTok.length }
      k = ne + endTok.length
    }
  }
  throw new Error(`\\end{${name}} 가 없습니다`)
}

// ---- .sty 해석 ----

// Imprint(.sty)의 글꼴 파일 이름 → InDesign이 찾는 설치된 글꼴 패밀리 이름.
// IDML은 글꼴 파일을 싣지 않으므로 사용자 PC에 설치된 패밀리 이름이어야 합니다.
// 한글이 들어 있는 Noto Serif KR / Noto Sans KR로 맞춥니다. 목록에 없는 이름은 그대로 씁니다.
// → fontMap.js (파일 이름·굵기까지 읽어 패밀리/스타일 이름으로 바꿉니다)

// \newcommand{\name}{...} 또는 \newcommand\name{...} 의 본문 한 개를 돌려줍니다.
function commandBody(sty, name) {
  const re = new RegExp(`\\\\(?:new|renew|provide)command\\{?\\\\${name}\\}?\\s*(?:\\[\\d+\\])?\\s*\\{`)
  const m = re.exec(sty)
  if (!m) return null
  return readGroup(sty, m.index + m[0].length - 1).content
}

function fontInfo(body) {
  if (!body) return null
  const size = /\\fontsize\{([\d.]+)pt\}\{([\d.]+)pt\}/.exec(body)
  if (!size) return null
  return {
    sizePt: Number(size[1]),
    leadingPt: Number(size[2]),
    bold: /\\bfseries/.test(body),
    sans: /\\sffamily/.test(body),
  }
}

/**
 * .sty 원문에서 판형, 여백, 단 간격, 서체, 위계별 크기를 뽑습니다.
 * 값을 찾지 못하면 기본값을 쓰고 warnings에 남깁니다.
 */
export function parseStyle(sty, warnings) {
  const warn = (msg) => warnings.push(msg)
  const out = {}

  // 판형·여백
  const geoStart = sty.indexOf('\\geometry{')
  const geo = geoStart >= 0 ? readGroup(sty, geoStart + '\\geometry'.length).content : ''
  const pick = (key) => {
    const m = new RegExp(`(?:^|[\\s,])${key}\\s*=\\s*([\\d.]+)\\s*(mm|pt)`).exec(geo)
    return m ? mmOrPtToPt(Number(m[1]), m[2]) : null
  }
  out.widthPt = pick('paperwidth')
  out.heightPt = pick('paperheight')
  out.topPt = pick('top')
  out.bottomPt = pick('bottom')
  out.insidePt = pick('inner')
  out.outsidePt = pick('outer')
  if ([out.widthPt, out.heightPt, out.topPt, out.bottomPt, out.insidePt, out.outsidePt].some((v) => v === null)) {
    warn('imprint-style.sty: \\geometry 판형/여백을 모두 읽지 못해 기본값을 씁니다')
    out.widthPt ??= 186 * PT_PER_MM
    out.heightPt ??= 243 * PT_PER_MM
    out.topPt ??= 12 * PT_PER_MM
    out.bottomPt ??= 17.6 * PT_PER_MM
    out.insidePt ??= 15 * PT_PER_MM
    out.outsidePt ??= 10.5 * PT_PER_MM
  }

  // 단 간격
  const sep = /\\setlength\{\\columnsep\}\{([\d.]+)(mm|pt)\}/.exec(sty)
  out.gutterPt = sep ? mmOrPtToPt(Number(sep[1]), sep[2]) : 6 * PT_PER_MM

  // 제목↔소제목 간격
  const hg = /\\setlength\{\\imprintheadinggap\}\{([\d.]+)(mm|pt)\}/.exec(sty)
  out.headingGapPt = hg ? mmOrPtToPt(Number(hg[1]), hg[2]) : 0

  // 본문 정렬(.sty 주석 "본문 정렬: 양끝 정렬 / 좌측 정렬")과 문단 사이 간격
  const alignNote = /본문 정렬:\s*(\S+)/.exec(sty)
  out.bodyJustify = alignNote ? /양끝|양쪽|justify/i.test(alignNote[1]) : false
  const bg = /\\setlength\{\\imprintbodygap\}\{([\d.]+)(mm|pt)\}/.exec(sty)
  out.bodyGapPt = bg ? mmOrPtToPt(Number(bg[1]), bg[2]) : 0
  const pg = /\\setlength\{\\imprintparagap\}\{([\d.]+)(mm|pt)\}/.exec(sty)
  out.paraGapPt = pg ? mmOrPtToPt(Number(pg[1]), pg[2]) : 0

  // 본문 서체
  // 한글 글자는 \setmainhangulfont 가 있으면 그 글꼴로 나오므로 그것을 본문 서체로 봅니다.
  const mainFont = readFontCommand(sty, 'setmainhangulfont') ?? readFontCommand(sty, 'setmainfont')
  const main = mainFont ?? { family: 'Pretendard', regularStyle: 'Regular', boldStyle: 'Bold', known: true, name: 'Pretendard' }
  out.fontFamily = main.family
  out.fontRegular = main.regularStyle
  out.fontBold = main.boldStyle
  if (!mainFont) warn('imprint-style.sty: \\setmainfont 를 찾지 못해 Pretendard를 씁니다')
  if (mainFont && !mainFont.known) warn(`글꼴 "${mainFont.name}" 은 이름 변환표에 없어 그대로 씁니다. InDesign에 같은 이름의 글꼴이 설치돼 있어야 합니다`)

  // 산세리프 서체: \sffamily 로 쓰는 제목·각주·머리말·쪽번호.
  // \setsansfont 가 없는 이전 산출물은 단일 서체군(sans = main)으로 보고 본문 서체를 씁니다.
  const sansFont = readFontCommand(sty, 'setsanshangulfont') ?? readFontCommand(sty, 'setsansfont')
  const sans = sansFont ?? main
  out.sansFontFamily = sans.family
  out.sansRegular = sans.regularStyle
  out.sansBold = sans.boldStyle
  if (sansFont && !sansFont.known) warn(`글꼴 "${sansFont.name}" 은 이름 변환표에 없어 그대로 씁니다. InDesign에 같은 이름의 글꼴이 설치돼 있어야 합니다`)

  // 위계별 크기
  const sizes = {
    body: fontInfo(commandBody(sty, 'bodyf')),
    hone: fontInfo(commandBody(sty, 'hone')),
    htwo: fontInfo(commandBody(sty, 'htwo')),
    hthree: fontInfo(commandBody(sty, 'hthree')),
    note: fontInfo(commandBody(sty, 'notef')),
    runningHead: fontInfo(commandBody(sty, 'runningheadf')),
  }
  const fallback = {
    body: { sizePt: 7, leadingPt: 14.7, bold: false },
    hone: { sizePt: 15.5, leadingPt: 21.7, bold: true, sans: true },
    htwo: { sizePt: 9.5, leadingPt: 15.2, bold: true, sans: true },
    hthree: { sizePt: 8, leadingPt: 13.2, bold: true, sans: true },
    note: { sizePt: 7, leadingPt: 8.9, bold: false, sans: true },
    runningHead: { sizePt: 9, leadingPt: 11, bold: false, sans: true },
  }
  for (const k of Object.keys(sizes)) {
    if (!sizes[k]) {
      warn(`imprint-style.sty: \\${k === 'note' ? 'notef' : k === 'runningHead' ? 'runningheadf' : k} 크기를 읽지 못해 기본값을 씁니다`)
      sizes[k] = fallback[k]
    }
    // 각 위계가 쓰는 서체: \sffamily 면 산세리프, 아니면 본문 서체
    const isSans = sizes[k].sans
    sizes[k].family = isSans ? out.sansFontFamily : out.fontFamily
    sizes[k].regularStyle = isSans ? out.sansRegular : out.fontRegular
    sizes[k].boldStyle = isSans ? out.sansBold : out.fontBold
  }
  out.sizes = sizes
  return out
}

// ---- 본문 변환 ----

const SKIP_NOARG = new Set(['noindent', 'relax', 'raggedright', 'RaggedRight', 'centering', 'bfseries', 'normalfont', 'selectfont', 'newpage', 'clearpage', 'par'])
const SKIP_WITH_ARGS = new Map([
  ['vspace', 1], ['hspace', 1], ['pagestyle', 1], ['thispagestyle', 1], ['usepackage', 1],
  ['setlength', 2], ['addtolength', 2], ['setcolumnwidth', 2], ['geometry', 1], ['includegraphics', 1],
])
const INLINE_WITH_ARG = new Set(['footnote', 'textbf', 'textit', 'emph', 'textsl', 'textsuperscript', 'ImpFN', 'mbox', 'text', 'textrm', 'textsf'])
const BLOCK_BREAK_CMDS = new Set(['renewcommand', 'newcommand', 'providecommand', 'vspace', 'hspace', 'pagestyle', 'thispagestyle', 'usepackage', 'setlength', 'addtolength', 'setcolumnwidth', 'geometry', 'includegraphics', 'noindent', 'par', 'relax', 'raggedright', 'RaggedRight', 'centering', 'newpage', 'clearpage'])
const SKIP_ENVS = new Set(['figure', 'figure*', 'table', 'table*', 'tabular', 'wrapfigure', 'minipage'])
const CENTERABLE = new Set(['Heading1', 'Heading2', 'Heading3', 'Body'])
const CMD_STYLE = Object.freeze({ hone: 'Heading1', htwo: 'Heading2', hthree: 'Heading3', bodyf: 'Body', notef: 'Footnote' })

const SYMBOLS = Object.freeze({
  '%': '%', '&': '&', $: '$', '#': '#', _: '_', '{': '{', '}': '}', ' ': ' ', ',': ' ',
  textbackslash: '\\', textendash: '–', textemdash: '—', textquotedblleft: '“', textquotedblright: '”',
  textquoteleft: '‘', textquoteright: '’', dots: '…', ldots: '…', S: '§',
})

function newContext() {
  return {
    blocks: [],
    footnoteCount: 0,
    pendingFootnotes: [],
    columns: null,
    runningHead: '',
    warnings: [],
    warnedOnce: new Set(),
    usedNoteStyle: false,
  }
}

function warnOnce(ctx, msg) {
  if (!ctx.warnedOnce.has(msg)) {
    ctx.warnedOnce.add(msg)
    ctx.warnings.push(msg)
  }
}

function mergeRuns(runs) {
  const out = []
  for (const r of runs) {
    if (!r.text) continue
    const last = out[out.length - 1]
    if (last && last.characterStyle === r.characterStyle) last.text += r.text
    else out.push({ ...r })
  }
  return out
}

function plainText(runs) {
  return runs.map((r) => r.text).join('')
}

// 한 문단 안의 인라인 명령을 텍스트 런으로 바꿉니다. 각주는 ctx.pendingFootnotes에 쌓습니다.
function parseInline(s, ctx, inheritedStyle = null) {
  const runs = []
  const push = (text, characterStyle = inheritedStyle) => runs.push({ text, ...(characterStyle ? { characterStyle } : {}) })
  let i = 0
  while (i < s.length) {
    const c = s[i]

    if (c === '\\') {
      const m = /^\\([a-zA-Z]+\*?)/.exec(s.slice(i, i + 40))
      if (!m) {
        // \\ 줄바꿈, \% 같은 기호 명령
        const sym = s[i + 1]
        if (sym === '\\') { push(' '); i += 2; continue }
        if (sym !== undefined && SYMBOLS[sym] !== undefined) { push(SYMBOLS[sym]); i += 2; continue }
        if (sym !== undefined) { warnOnce(ctx, `알 수 없는 기호 명령 \\${sym} — 무시됨`) ; i += 2; continue }
        i++
        continue
      }
      const name = m[1]
      i += m[0].length
      if (SKIP_NOARG.has(name)) continue
      if (name === 'footnote') {
        const g = readGroup(s, i)
        i = g.end
        ctx.footnoteCount += 1
        const n = ctx.footnoteCount
        push(String(n), 'Superscript')
        const noteRuns = mergeRuns(parseInline(g.content, ctx, null))
        ctx.pendingFootnotes.push({ n, runs: noteRuns })
        continue
      }
      if (name === 'textsuperscript') {
        const g = readGroup(s, i)
        i = g.end
        push(plainText(parseInline(g.content, ctx, null)), 'Superscript')
        continue
      }
      if (name === 'textbf' || name === 'textit' || name === 'emph' || name === 'textsl') {
        const g = readGroup(s, i)
        i = g.end
        const style = name === 'textbf' ? 'Bold' : 'Italic'
        for (const r of parseInline(g.content, ctx, null)) {
          push(r.text, r.characterStyle ?? style)
        }
        continue
      }
      if (name === 'ImpFN') {
        const g = readGroup(s, i)
        i = g.end
        warnOnce(ctx, '\\ImpFN 각주 구조는 아직 변환하지 않음 — 각주 본문이 빠질 수 있음')
        continue
      }
      if (name === 'newline') { push(' '); continue }
      if (name === 'mbox' || name === 'text' || name === 'textrm' || name === 'textsf') {
        const g = readGroup(s, i)
        i = g.end
        for (const r of parseInline(g.content, ctx, null)) push(r.text, r.characterStyle ?? inheritedStyle)
        continue
      }
      if (SYMBOLS[name] !== undefined) { push(SYMBOLS[name]); continue }
      // 제목 뒤 본문 복귀용으로 단독으로 쓰인 스타일 명령(예: \vspace{..}\bodyf\noindent)은 조용히 넘깁니다
      if (CMD_STYLE[name] !== undefined) continue
      if (name.startsWith('XeTeX')) {
        const nl = s.indexOf('\n', i)
        i = nl < 0 ? s.length : nl
        continue
      }
      if (SKIP_WITH_ARGS.has(name)) {
        for (let k = 0; k < SKIP_WITH_ARGS.get(name); k++) {
          while (i < s.length && /\s/.test(s[i])) i++
          if (s[i] === '{') i = readGroup(s, i).end
        }
        continue
      }
      warnOnce(ctx, `알 수 없는 명령 \\${name} — 명령 이름만 버림`)
      continue
    }

    if (c === '{') {
      const g = readGroup(s, i)
      i = g.end
      for (const r of parseInline(g.content, ctx, inheritedStyle)) runs.push(r)
      continue
    }
    if (c === '}') { i++; continue }
    if (c === '~') { push(' '); i++; continue }
    if (c === '$') {
      const end = s.indexOf('$', i + 1)
      const raw = end < 0 ? s.slice(i + 1) : s.slice(i + 1, end)
      warnOnce(ctx, '수식($…$)은 변환하지 않고 원문 글자로 둠')
      push(raw.replace(/\\/g, ''))
      i = end < 0 ? s.length : end + 1
      continue
    }
    if (c === '-' && s.startsWith('---', i)) { push('—'); i += 3; continue }
    if (c === '-' && s.startsWith('--', i)) { push('–'); i += 2; continue }
    if (/\s/.test(c)) { push(' '); i++; continue }
    push(c)
    i++
  }

  // 공백 정리: 연속 공백을 하나로
  const merged = mergeRuns(runs)
  for (const r of merged) r.text = r.text.replace(/[ \t\r\n]{2,}/g, ' ')
  return merged
}

function variantStyle(base, align) {
  return align === 'center' && CENTERABLE.has(base) ? `${base} Center` : base
}

// 문단 텍스트를 \par 또는 빈 줄 기준으로 나눠 블록을 만듭니다. 각주 문단은 뒤에 붙입니다.
function emitParagraphs(raw, styleName, opts, ctx) {
  const pieces = raw.split(/\\par(?![a-zA-Z])|\n\s*\n/)
  for (const piece of pieces) {
    const runs = parseInline(piece, ctx, null)
    const text = plainText(runs)
    if (!text.trim()) continue
    // 앞뒤 공백 제거
    if (runs.length) {
      runs[0].text = runs[0].text.replace(/^\s+/, '')
      runs[runs.length - 1].text = runs[runs.length - 1].text.replace(/\s+$/, '')
    }
    const clean = mergeRuns(runs)
    ctx.blocks.push({ type: 'paragraph', style: variantStyle(styleName, opts.align), runs: clean })
    while (ctx.pendingFootnotes.length) {
      const fn = ctx.pendingFootnotes.shift()
      ctx.usedNoteStyle = true
      ctx.blocks.push({
        type: 'paragraph',
        style: 'Footnote',
        runs: mergeRuns([{ text: `${fn.n}. ` }, ...fn.runs]),
      })
    }
  }
}

function handleGroup(content, opts, ctx) {
  // {\noindent\hone ...} 과 {\hone ...} 두 순서를 모두 받습니다
  const m = /^\s*(?:\\noindent(?![a-zA-Z])\s*)?\\(hone|htwo|hthree|bodyf|notef)(?![a-zA-Z])/.exec(content)
  if (m) {
    emitParagraphs(content.slice(m[0].length), CMD_STYLE[m[1]], opts, ctx)
  } else {
    emitParagraphs(content, opts.defaultStyle, opts, ctx)
  }
}

function handleEnv(env, opts, ctx) {
  const { name } = env
  if (name === 'center') return parseBlocks(env.inner, { ...opts, align: 'center' }, ctx)
  if (name === 'multicols' || name === 'multicols*') {
    const n = Number.parseInt(env.arg ?? '', 10)
    if (Number.isInteger(n) && n >= 1) {
      if (ctx.columns === null) ctx.columns = n
      else if (ctx.columns !== n) warnOnce(ctx, `단 수가 여러 종류(${ctx.columns}, ${n})입니다 — 첫 값만 씀`)
    }
    return parseBlocks(env.inner, opts, ctx)
  }
  if (name === 'imprintdialogue') return parseBlocks(env.inner, { ...opts, defaultStyle: 'Dialogue' }, ctx)
  if (name === 'imprintquote') return parseBlocks(env.inner, { ...opts, defaultStyle: 'Quote' }, ctx)
  if (SKIP_ENVS.has(name)) {
    warnOnce(ctx, `\\begin{${name}} (이미지·표) 는 변환하지 않음 — 건너뜀`)
    return undefined
  }
  if (name === 'paracol') warnOnce(ctx, '\\begin{paracol}: 두 단 구조를 한 흐름으로 옮김 — 주석 단 배치는 다시 확인 필요')
  else warnOnce(ctx, `지원하지 않는 환경 \\begin{${name}} — 내용만 본문 흐름으로 옮김`)
  return parseBlocks(env.inner, opts, ctx)
}

// 블록 수준 파서: 그룹, 환경, 명령, 일반 텍스트 구간을 처리합니다.
function parseBlocks(s, opts, ctx) {
  let i = 0
  while (i < s.length) {
    const c = s[i]
    if (/\s/.test(c)) { i++; continue }
    if (c === '{') {
      const g = readGroup(s, i)
      handleGroup(g.content, opts, ctx)
      i = g.end
      continue
    }
    if (c === '}') { i++; continue }
    if (s.startsWith('\\begin{', i)) {
      const env = readEnv(s, i)
      handleEnv(env, opts, ctx)
      i = env.end
      continue
    }
    if (s.startsWith('\\end{', i)) {
      const m = /^\\end\{[^}]*\}/.exec(s.slice(i, i + 80))
      i += m ? m[0].length : 1
      continue
    }
    if (c === '\\') {
      const m = /^\\([a-zA-Z]+\*?)/.exec(s.slice(i, i + 40))
      const name = m ? m[1] : null
      if (name && (name === 'renewcommand' || name === 'newcommand' || name === 'providecommand')) {
        let j = i + m[0].length
        while (j < s.length && /\s/.test(s[j])) j++
        if (s[j] === '{') {
          const g1 = readGroup(s, j)
          j = g1.end
          while (j < s.length && /\s/.test(s[j])) j++
          if (s[j] === '{') {
            const g2 = readGroup(s, j)
            j = g2.end
            if (g1.content.trim() === '\\imprintrunninghead') {
              ctx.runningHead = plainText(parseInline(g2.content, ctx, null)).trim()
            } else {
              warnOnce(ctx, `본문 안의 \\${name} 정의는 무시됨`)
            }
          }
        }
        i = j
        continue
      }
      if (name && name.startsWith('XeTeX')) {
        const nl = s.indexOf('\n', i)
        i = nl < 0 ? s.length : nl
        continue
      }
      if (name && (SKIP_NOARG.has(name) || name === 'par')) { i += m[0].length; continue }
      if (name && SKIP_WITH_ARGS.has(name)) {
        let j = i + m[0].length
        for (let k = 0; k < SKIP_WITH_ARGS.get(name); k++) {
          while (j < s.length && /\s/.test(s[j])) j++
          if (s[j] === '{') j = readGroup(s, j).end
        }
        if (name === 'includegraphics') warnOnce(ctx, '\\includegraphics (이미지) 는 변환하지 않음 — 건너뜀')
        i = j
        continue
      }
      // 그 밖의 명령은 아래 일반 텍스트 구간에서 parseInline이 처리합니다
    }

    // 일반 텍스트 구간: 다음 블록 경계까지 잘라 문단으로 만듭니다
    let j = i
    while (j < s.length) {
      const ch = s[j]
      if (ch === '{' || ch === '}') break
      if (s.startsWith('\\begin{', j) || s.startsWith('\\end{', j)) break
      if (ch === '\\') {
        const m = /^\\([a-zA-Z]+\*?)/.exec(s.slice(j, j + 40))
        if (m) {
          if (BLOCK_BREAK_CMDS.has(m[1]) || m[1].startsWith('XeTeX')) break
          if (INLINE_WITH_ARG.has(m[1])) {
            j += m[0].length
            while (j < s.length && /\s/.test(s[j])) j++
            if (s[j] === '{') j = readGroup(s, j).end
            continue
          }
          j += m[0].length
          continue
        }
        j += 2
        continue
      }
      j++
    }
    if (j === i) { j = i + 1 } // 진행 보장
    emitParagraphs(s.slice(i, j), opts.defaultStyle, opts, ctx)
    i = j
  }
}

// ---- 공개 API ----

// 본문 길이로 쪽 수를 추정합니다. 정확한 조판이 아니므로 결과는 참고치입니다.
function estimatePageCount(blocks, styles, page) {
  return paginate(blocks, styles, page).pageCount
}

/**
 * main.tex와 imprint-style.sty 텍스트를 문서 모델로 바꿉니다.
 * @returns {{ model: object, warnings: string[], stats: { paragraphs: number, footnotes: number, pages: number, columns: number } }}
 */
export function latexToModel(mainTex, styText) {
  const warnings = []
  const sty = parseStyle(styText ?? '', warnings)

  const cleaned = String(mainTex ?? '').replace(/(^|[^\\])%[^\n]*/g, '$1')
  const begin = cleaned.indexOf('\\begin{document}')
  const end = cleaned.lastIndexOf('\\end{document}')
  if (begin < 0 || end < 0 || end <= begin) {
    throw new Error('main.tex에서 \\begin{document} … \\end{document} 를 찾지 못했습니다')
  }
  const body = cleaned.slice(begin + '\\begin{document}'.length, end)

  const ctx = newContext()
  parseBlocks(body, { align: 'left', defaultStyle: 'Body' }, ctx)
  warnings.push(...ctx.warnings)

  const { sizes } = sty
  const family = sty.fontFamily
  const para = (fontStyle, s, extra = {}) => ({
    fontFamily: s.family ?? family,
    // 'Bold'/'Regular' 는 .sty 가 지정한 실제 굵기 이름(Light, SemiBold …)으로 바꿉니다
    fontStyle: fontStyle === 'Bold' ? (s.boldStyle ?? 'Bold') : (s.regularStyle ?? 'Regular'),
    sizePt: s.sizePt,
    leadingPt: s.leadingPt,
    justification: 'left',
    ...extra,
  })
  // 제목 뒤 간격: 제목→부제목은 \imprintheadinggap, 부제목·소제목→본문은 \imprintbodygap (main.tex가 쓸 때만)
  const usesBodyGap = /\\imprintbodygap/.test(cleaned) && sty.bodyGapPt > 0
  const headingBase = (key) =>
    para(sizes[key].bold ? 'Bold' : 'Regular', sizes[key], {
      spaceAfterPt: key !== 'hone' && usesBodyGap ? sty.bodyGapPt : sty.headingGapPt,
    })
  // main.tex가 \imprintparagap 을 쓸 때만 문단 사이 간격을 둡니다
  const usesParaGap = /\\imprintparagap/.test(cleaned) && sty.paraGapPt > 0
  const bodyStyle = para('Regular', sizes.body, {
    spaceBeforePt: 0,
    spaceAfterPt: usesParaGap ? sty.paraGapPt : 0,
    justification: sty.bodyJustify ? 'justify' : 'left',
  })
  const paragraphStyles = {
    Heading1: headingBase('hone'),
    Heading2: headingBase('htwo'),
    Heading3: headingBase('hthree'),
    Body: bodyStyle,
    Dialogue: { ...bodyStyle, leftIndentPt: sizes.body.sizePt, rightIndentPt: sizes.body.sizePt },
    Quote: { ...bodyStyle, leftIndentPt: sizes.body.sizePt * 1.5, rightIndentPt: sizes.body.sizePt * 1.5 },
    Footnote: para('Regular', sizes.note, { spaceAfterPt: 0 }),
    // 러닝헤드는 .sty의 makeoddfoot([r])에 맞춰 우측 정렬합니다 (단면 문서는 모두 홀수 쪽)
    'Running Head': para('Regular', sizes.runningHead, { justification: 'right' }),
    'Page Number': para('Regular', sizes.runningHead, { justification: 'right' }),
  }
  for (const base of CENTERABLE) {
    paragraphStyles[`${base} Center`] = { ...paragraphStyles[base], justification: 'center' }
  }

  const page = {
    widthPt: round(sty.widthPt),
    heightPt: round(sty.heightPt),
    marginsPt: {
      top: round(sty.topPt),
      bottom: round(sty.bottomPt),
      inside: round(sty.insidePt),
      outside: round(sty.outsidePt),
    },
    columns: { count: ctx.columns ?? 1, gutterPt: round(sty.gutterPt) },
    pageCount: 1,
  }
  if (ctx.runningHead) page.runningHead = ctx.runningHead

  const model = {
    schemaVersion: MODEL_SCHEMA_VERSION,
    page,
    styles: {
      paragraph: paragraphStyles,
      character: {
        Bold: { fontFamily: family, fontStyle: sty.fontBold ?? 'Bold' },
        Italic: { fontFamily: family, fontStyle: 'Italic' },
        Superscript: { position: 'superscript' },
      },
    },
    blocks: ctx.blocks,
  }
  // 블록에 쓰인 글자 스타일 이름이 모두 정의돼 있어야 검증을 통과합니다.
  model.page.pageCount = estimatePageCount(model.blocks, model.styles, model.page)

  const { ok, errors } = validateModel(model)
  if (!ok) {
    const err = new Error(`변환된 문서 모델이 검증을 통과하지 못했습니다:\n- ${errors.join('\n- ')}`)
    err.details = errors
    throw err
  }

  return {
    model,
    warnings,
    stats: {
      paragraphs: ctx.blocks.filter((b) => b.style !== 'Footnote').length,
      footnotes: ctx.footnoteCount,
      pages: page.pageCount,
      columns: page.columns.count,
    },
  }
}

function round(v) {
  return Math.round(v * 1000) / 1000
}
