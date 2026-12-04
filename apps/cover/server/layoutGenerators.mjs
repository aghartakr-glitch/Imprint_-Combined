/**
 * layoutGenerators.mjs
 * compositionMode별 레이아웃 생성기.
 * 좌표 계산은 코드가 담당 — LLM은 이 파일에서 사용하지 않는다.
 */

import { extractNumberTokens } from './intentAnalyzer.mjs'

const PAGE_W = 148
const PAGE_H = 210

// ─── 공통 유틸 ──────────────────────────────────────────────────────────────

function round1(n) { return Math.round(n * 10) / 10 }

// 결정론적 pseudo-random (시드 기반, 매 생성마다 다르게 하려면 Date.now() 섞음)
function seededRandom(seed) {
  let s = (seed ^ 0x5DEECE66D) >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 0xFFFFFFFF
  }
}

// 겹침 과다 방지 — 새 위치가 기존 배치와 너무 가까우면 다시 뽑는다
function pickScatterPos(existing, rnd, xMin, xMax, yMin, yMax, tries = 8) {
  for (let i = 0; i < tries; i++) {
    const x = round1(xMin + rnd() * (xMax - xMin))
    const y = round1(yMin + rnd() * (yMax - yMin))
    const tooClose = existing.some(e => Math.abs(e.x - x) < 18 && Math.abs(e.y - y) < 10)
    if (!tooClose) return { x, y }
  }
  // 8번 다 겹쳐도 그냥 사용 (실패보다 낫다)
  return { x: round1(xMin + rnd() * (xMax - xMin)), y: round1(yMin + rnd() * (yMax - yMin)) }
}

// ─── scatter intent 파싱 ────────────────────────────────────────────────────
// intent 텍스트에서 구체적인 디자인 지시를 직접 읽는다

function parseScatterIntent(info) {
  const text = [info.intent, info.reference_style, info.description].filter(Boolean).join(' ')

  // 앵커 위치: "우측 하단", "좌상단" 등
  const anchorPos = /우측?\s*하단|오른쪽\s*아래|bottom.?right|right.?bottom/i.test(text) ? 'bottom_right'
    : /좌측?\s*하단|왼쪽\s*아래|bottom.?left|left.?bottom/i.test(text) ? 'bottom_left'
    : /우측?\s*상단|오른쪽\s*위|top.?right|right.?top/i.test(text) ? 'top_right'
    : /좌측?\s*상단|왼쪽\s*위|top.?left|left.?top/i.test(text) ? 'top_left'
    : /중앙\s*하단|아래\s*중앙|bottom.?center/i.test(text) ? 'bottom_center'
    : 'top_left'  // 기본값

  // 커스텀 토큰: [괄호 기호], *기호, 숫자%, 시간형식, 알파벳+숫자 조합
  // 예: [00:00:00], *01, 99.9%, 404, 700, [RE]
  const customTokenMatches = [
    ...text.matchAll(/\[[\w:.\s*]+\]/g),      // [00:00:00], [RE], [ERROR]
    ...text.matchAll(/\*\d+/g),                // *01, *99
    ...text.matchAll(/\d+\.?\d*%/g),           // 99.9%, 100%
    ...text.matchAll(/\b\d{2,4}\b/g),          // 404, 700, 192
  ].map(m => m[0]).filter((v, i, a) => a.indexOf(v) === i)

  // 폰트: 모노스페이스 요청 감지
  const wantsMono = /모노스페이스|monospace|mono|등폭/i.test(text)

  // edge clip 방향: 상하좌우 모두 / 특정 방향
  const edgeClipAll = /상하좌우|사방|전체.*경계|경계.*전체|all.*edge|edge.*all/i.test(text)

  // 폰트 크기 명시: "9pt", "10포인트" 등
  const ptMatch = text.match(/(\d+)\s*pt|(\d+)\s*포인트/)
  const explicitPt = ptMatch ? parseInt(ptMatch[1] || ptMatch[2]) : null

  return { anchorPos, customTokens: customTokenMatches, wantsMono, edgeClipAll, explicitPt }
}

// ─── scatter_token_field ─────────────────────────────────────────────────────

export function generateScatterTokenField(intent, info) {
  const { fontPolicy, marginPolicy } = intent

  // intent 텍스트 직접 파싱
  const parsed = parseScatterIntent(info)

  const fontSize  = parsed.explicitPt || 9
  const fontClass = parsed.wantsMono ? 'mono' : (fontPolicy.fontFamily === 'serif' ? 'serif' : 'sans')
  const needsEdgeClip = marginPolicy === 'edge_clipping_required' || parsed.edgeClipAll

  // 토큰 목록: 커스텀 토큰 우선, 없으면 숫자 추출
  let tokens = parsed.customTokens.length >= 5
    ? parsed.customTokens
    : extractNumberTokens(info)
  const minTokens = 20
  while (tokens.length < minTokens) tokens.push(...tokens.slice(0, minTokens - tokens.length))
  tokens = tokens.slice(0, 30)

  const rnd = seededRandom(tokens.join('').split('').reduce((a, c) => a + c.charCodeAt(0), 0) + Date.now() % 1000)

  const blocks = []
  const placed = []

  // ── 1. 앵커 블록 위치 결정 (intent에서 직접 읽음) ───────────────────────
  const anchorText = [info.title, info.subtitle, info.author].filter(Boolean).join('\n')

  // 앵커 영역 크기 추정 (행수 × 행높이)
  const anchorLines = anchorText.split('\n').length
  const anchorH = anchorLines * (fontSize * 1.3)
  const anchorW = 55  // mm 추정

  let anchorX, anchorY
  switch (parsed.anchorPos) {
    case 'bottom_right':
      anchorX = round1(PAGE_W - anchorW - 10 + rnd() * 5)
      anchorY = round1(PAGE_H - anchorH - 12 + rnd() * 4)
      break
    case 'bottom_left':
      anchorX = round1(10 + rnd() * 5)
      anchorY = round1(PAGE_H - anchorH - 12 + rnd() * 4)
      break
    case 'top_right':
      anchorX = round1(PAGE_W - anchorW - 10 + rnd() * 5)
      anchorY = round1(12 + rnd() * 6)
      break
    case 'bottom_center':
      anchorX = round1((PAGE_W - anchorW) / 2 + rnd() * 6 - 3)
      anchorY = round1(PAGE_H - anchorH - 12 + rnd() * 4)
      break
    default: // top_left
      anchorX = round1(10 + rnd() * 8)
      anchorY = round1(12 + rnd() * 8)
  }

  blocks.push({
    id: 'anchor_block',
    content_source: 'custom',
    custom_text: anchorText,
    column_start: 1, column_span: 6, row_start: 1, row_span: 3,
    text_align: 'left',
    font_size_pt: fontSize,
    bold: false,
    absolute_x_mm: anchorX,
    absolute_y_mm: anchorY,
  })
  placed.push({ x: anchorX, y: anchorY })

  // ── 2. 토큰 산포 ────────────────────────────────────────────────────────
  const edgeClipCount = needsEdgeClip ? Math.max(4, Math.floor(tokens.length * 0.2)) : 0
  // 상하좌우 골고루 클리핑
  const clipSlots = [
    ...Array(Math.ceil(edgeClipCount / 4)).fill('left'),
    ...Array(Math.ceil(edgeClipCount / 4)).fill('right'),
    ...Array(Math.floor(edgeClipCount / 4)).fill('top'),
    ...Array(Math.floor(edgeClipCount / 4)).fill('bottom'),
  ]

  tokens.forEach((tok, i) => {
    let x, y, edge_clip = false

    const clipSide = i < clipSlots.length ? clipSlots[i] : null
    if (clipSide === 'left') {
      x = round1(-(3 + rnd() * 7)); y = round1(20 + rnd() * (PAGE_H - 40)); edge_clip = true
    } else if (clipSide === 'right') {
      x = round1(PAGE_W - 2 + rnd() * 8); y = round1(20 + rnd() * (PAGE_H - 40)); edge_clip = true
    } else if (clipSide === 'top') {
      x = round1(10 + rnd() * (PAGE_W - 20)); y = round1(-(3 + rnd() * 6)); edge_clip = true
    } else if (clipSide === 'bottom') {
      x = round1(10 + rnd() * (PAGE_W - 20)); y = round1(PAGE_H - 2 + rnd() * 5); edge_clip = true
    } else {
      // 앵커 영역 회피 후 전면 산포
      const avoidAnchor = (px, py) =>
        Math.abs(px - anchorX) < anchorW + 10 && Math.abs(py - anchorY) < anchorH + 10
      let pos, attempt = 0
      do {
        pos = pickScatterPos(placed, rnd, 5, PAGE_W - 12, 8, PAGE_H - 10)
        attempt++
      } while (attempt < 8 && avoidAnchor(pos.x, pos.y))
      x = pos.x; y = pos.y
    }

    placed.push({ x, y })
    blocks.push({
      id: `tok_${i}`,
      content_source: 'custom',
      custom_text: String(tok),
      column_start: 1, column_span: 1, row_start: 1, row_span: 1,
      text_align: 'left',
      font_size_pt: fontSize,
      bold: false,
      absolute_x_mm: x,
      absolute_y_mm: y,
      ...(edge_clip ? { edge_clip: true } : {}),
    })
  })

  if (info.publisher) {
    const pubX = parsed.anchorPos === 'bottom_right' ? 10 : PAGE_W - 50
    blocks.push({
      id: 'publisher', content_source: 'publisher',
      column_start: 1, column_span: 4, row_start: 23, row_span: 1,
      text_align: 'left', font_size_pt: 7, bold: false,
      absolute_x_mm: pubX, absolute_y_mm: PAGE_H - 11,
    })
  }

  return {
    reference_calculation: `scatter intent 파싱: 앵커=${parsed.anchorPos}, 토큰=${tokens.length}개, mono=${parsed.wantsMono}`,
    genre: '데이터 리포트', composition_type: 'free_typographic_field',
    width_mm: PAGE_W, height_mm: PAGE_H,
    margin_top: 14, margin_bottom: 14, margin_left: 14, margin_right: 14,
    grid_columns: 12, grid_rows: 24, baseline_grid: 13,
    font_class: fontClass, letter_spacing: 0, font_strategy: fontClass,
    font_mix_pattern: 'all_same', keywords_separator: 'slash',
    title_effect: 'none', title_effect_intensity: 0,
    blocks,
    rationale: `scatter: 앵커(${parsed.anchorPos}) + 토큰 ${tokens.length}개 (edge-clip ${edgeClipCount}개) ${fontSize}pt${parsed.wantsMono ? ' mono' : ''}`,
  }
}

// ─── scale_hierarchy ─────────────────────────────────────────────────────────

export function generateScaleHierarchy(intent, info) {
  const blocks = []
  const titleFontSize = 120 + Math.floor(Math.random() * 80)  // 120~200pt
  const metaFontSize  = 8

  blocks.push({
    id: 'title_dominant',
    content_source: 'title',
    column_start: 1, column_span: 12, row_start: 1, row_span: 16,
    text_align: 'left', font_size_pt: titleFontSize, bold: false,
    absolute_x_mm: 14, absolute_y_mm: PAGE_H * 0.12,
  })
  if (info.author) {
    blocks.push({
      id: 'author', content_source: 'author',
      column_start: 1, column_span: 6, row_start: 22, row_span: 1,
      text_align: 'left', font_size_pt: metaFontSize, bold: false,
      absolute_x_mm: 14, absolute_y_mm: PAGE_H - 20,
    })
  }
  if (info.publisher) {
    blocks.push({
      id: 'publisher', content_source: 'publisher',
      column_start: 8, column_span: 4, row_start: 23, row_span: 1,
      text_align: 'right', font_size_pt: metaFontSize, bold: false,
      absolute_x_mm: PAGE_W - 50, absolute_y_mm: PAGE_H - 11,
    })
  }

  const fontClass = intent.fontPolicy.fontFamily === 'sans' ? 'sans' : 'serif'
  return {
    reference_calculation: 'scale_hierarchy 코드 생성',
    genre: '선언적', composition_type: 'type_dominant',
    width_mm: PAGE_W, height_mm: PAGE_H,
    margin_top: 14, margin_bottom: 14, margin_left: 14, margin_right: 14,
    grid_columns: 12, grid_rows: 24, baseline_grid: 13,
    font_class: fontClass, letter_spacing: 0, font_strategy: fontClass,
    font_mix_pattern: 'all_same', keywords_separator: 'slash',
    title_effect: 'none', title_effect_intensity: 0,
    blocks,
    rationale: `scale_hierarchy: 제목 ${titleFontSize}pt 지배, 메타 ${metaFontSize}pt`,
  }
}

// ─── dense_text_field ────────────────────────────────────────────────────────

export function generateDenseTextField(intent, info) {
  const fontSize = intent.fontPolicy.uniformFontSize ? 9 : 10
  const fontClass = intent.fontPolicy.fontFamily === 'sans' ? 'sans' : 'serif'
  const blocks = []
  const rnd = seededRandom(Date.now() % 9999)

  // 제목을 어절 단위로 쪼개 각각 독립 블록
  const titleWords = (info.title || '').split(/\s+/).filter(Boolean)
  const subtitleWords = (info.subtitle || '').split(/\s+/).filter(Boolean)
  const allWords = [...titleWords, ...subtitleWords]
  if (info.author) allWords.push(info.author)
  if (info.keywords) allWords.push(...String(info.keywords).split(/[,/]/).map(k => k.trim()).filter(Boolean))

  const cols = 12, rows = 24
  const colW = (PAGE_W - 28) / cols
  const rowH = (PAGE_H - 28) / rows
  let col = 0, row = 0

  allWords.forEach((word, i) => {
    if (col >= cols) { col = 0; row++ }
    if (row >= rows) return
    blocks.push({
      id: `word_${i}`,
      content_source: 'custom',
      custom_text: word,
      column_start: col + 1, column_span: Math.min(3, cols - col),
      row_start: row + 1, row_span: 1,
      text_align: 'left',
      font_size_pt: fontSize,
      bold: false,
      absolute_x_mm: round1(14 + col * colW + rnd() * colW * 0.3),
      absolute_y_mm: round1(14 + row * rowH + rnd() * rowH * 0.2),
    })
    col += Math.ceil(word.length / 3) + 1
  })

  return {
    reference_calculation: 'dense_text_field 코드 생성',
    genre: '정보 밀도', composition_type: 'dense_text_block',
    width_mm: PAGE_W, height_mm: PAGE_H,
    margin_top: 14, margin_bottom: 14, margin_left: 14, margin_right: 14,
    grid_columns: cols, grid_rows: rows, baseline_grid: 13,
    font_class: fontClass, letter_spacing: 0, font_strategy: fontClass,
    font_mix_pattern: 'all_same', keywords_separator: 'slash',
    title_effect: 'none', title_effect_intensity: 0,
    blocks,
    rationale: `dense_text_field: ${blocks.length}개 어절 블록 ${fontSize}pt`,
  }
}

// ─── minimal_anchor ──────────────────────────────────────────────────────────

export function generateMinimalAnchor(intent, info) {
  const fontClass = intent.fontPolicy.fontFamily === 'sans' ? 'sans' : 'serif'
  const rnd = seededRandom(Date.now() % 9999)
  const x = round1(14 + rnd() * 40)
  const y = round1(14 + rnd() * 60)

  const blocks = [
    {
      id: 'title', content_source: 'title',
      column_start: 1, column_span: 8, row_start: 2, row_span: 3,
      text_align: 'left', font_size_pt: 12, bold: false,
      absolute_x_mm: x, absolute_y_mm: y,
    },
  ]
  if (info.author) blocks.push({
    id: 'author', content_source: 'author',
    column_start: 1, column_span: 6, row_start: 22, row_span: 1,
    text_align: 'left', font_size_pt: 8, bold: false,
    absolute_x_mm: x, absolute_y_mm: PAGE_H - 22,
  })
  if (info.publisher) blocks.push({
    id: 'publisher', content_source: 'publisher',
    column_start: 8, column_span: 4, row_start: 23, row_span: 1,
    text_align: 'right', font_size_pt: 7, bold: false,
    absolute_x_mm: PAGE_W - 50, absolute_y_mm: PAGE_H - 11,
  })

  return {
    reference_calculation: 'minimal_anchor 코드 생성',
    genre: '미니멀', composition_type: 'quiet_minimal',
    width_mm: PAGE_W, height_mm: PAGE_H,
    margin_top: 18, margin_bottom: 20, margin_left: 16, margin_right: 16,
    grid_columns: 6, grid_rows: 12, baseline_grid: 13,
    font_class: fontClass, letter_spacing: 0, font_strategy: fontClass,
    font_mix_pattern: 'all_same', keywords_separator: 'slash',
    title_effect: 'none', title_effect_intensity: 0,
    blocks,
    rationale: 'minimal_anchor: 큰 여백, 조용한 제목',
  }
}

// ─── formal_editorial ────────────────────────────────────────────────────────
// 포멀 편집디자인: 제목/부제/저자가 위계를 가지며 그리드 기반으로 배치

export function generateFormalEditorialLayout(intent, info) {
  const fontClass = intent.fontPolicy.fontFamily === 'sans' ? 'sans' : 'serif'
  const rnd = seededRandom(Date.now() % 9999)

  // 레이아웃 변주 (매번 다르게)
  const variant = Math.floor(rnd() * 4)  // 0=왼쪽상단, 1=오른쪽, 2=중앙, 3=비대칭
  const titleX = variant === 1 ? round1(PAGE_W * 0.42) : variant === 2 ? round1(PAGE_W * 0.1) : round1(14 + rnd() * 30)
  const titleY = round1(20 + rnd() * 40)
  const titleSpan = variant === 1 ? 5 : 8
  const titleSize = Math.round(18 + rnd() * 24)  // 18~42pt
  const subtitleSize = Math.round(titleSize * 0.45)
  const authorSize = 8

  const blocks = []

  // 제목
  blocks.push({
    id: 'title', content_source: 'title',
    column_start: variant === 1 ? 7 : 1, column_span: titleSpan,
    row_start: 2, row_span: 4,
    text_align: variant === 2 ? 'center' : 'left',
    font_size_pt: titleSize, bold: false,
    absolute_x_mm: titleX, absolute_y_mm: titleY,
  })

  // 부제
  if (info.subtitle) {
    const subtitleY = round1(titleY + titleSize * 0.9 + 8 + rnd() * 15)
    const subtitleX = variant === 3 ? round1(titleX + 20) : titleX
    blocks.push({
      id: 'subtitle', content_source: 'subtitle',
      column_start: 1, column_span: 6,
      row_start: 6, row_span: 3,
      text_align: 'left', font_size_pt: subtitleSize, bold: false,
      absolute_x_mm: subtitleX, absolute_y_mm: subtitleY,
    })
  }

  // 저자
  if (info.author) {
    const authorY = variant === 3 ? round1(PAGE_H * 0.45 + rnd() * 30) : round1(PAGE_H - 28)
    blocks.push({
      id: 'author', content_source: 'author',
      column_start: 1, column_span: 5, row_start: 20, row_span: 1,
      text_align: 'left', font_size_pt: authorSize, bold: false,
      absolute_x_mm: titleX, absolute_y_mm: authorY,
    })
  }

  // 출판사
  if (info.publisher) {
    blocks.push({
      id: 'publisher', content_source: 'publisher',
      column_start: 8, column_span: 4, row_start: 23, row_span: 1,
      text_align: 'right', font_size_pt: 7, bold: false,
      absolute_x_mm: PAGE_W - 50, absolute_y_mm: PAGE_H - 11,
    })
  }

  return {
    reference_calculation: 'formal_editorial 코드 생성',
    genre: '편집 디자인', composition_type: 'formal_editorial',
    width_mm: PAGE_W, height_mm: PAGE_H,
    margin_top: 16, margin_bottom: 18, margin_left: 16, margin_right: 16,
    grid_columns: 12, grid_rows: 24, baseline_grid: 13,
    font_class: fontClass, letter_spacing: 0,
    font_strategy: fontClass, font_mix_pattern: 'all_same', keywords_separator: 'slash',
    title_effect: 'none', title_effect_intensity: 0,
    blocks,
    rationale: `formal_editorial variant=${variant}: 제목 ${titleSize}pt, 부제 ${subtitleSize}pt`,
  }
}

// ─── exhibition_poster ───────────────────────────────────────────────────────
// 상단 정보(아티스트, 날짜) + 중앙 초대형 제목/부제 + 하단 상세정보
// 참고: Galerie Ralph "Figures of Silence" 포스터 스타일

// generate.js의 wrapByWordLines와 완전히 동일한 문자수 기반 계산식을 써서 줄 수를 예측한다.
// 예측식과 실제 렌더링식이 다르면(예전 0.52mm 근사 vs 실제 0.5*fontSizePt 문자폭) 어긋나서
// 겹침/잘림이 재발하므로, 반드시 같은 공식을 공유해야 한다.
function estimatePosterLines(text, fontSizePt, widthMm) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return 1
  const charWidthPt = fontSizePt * 0.5
  const widthPt = widthMm / 0.3528
  const charsPerLine = Math.max(1, Math.floor(widthPt / charWidthPt))
  let lines = 1
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (candidate.length > charsPerLine && current) {
      lines++
      current = word
    } else {
      current = candidate
    }
  }
  return Math.max(1, lines)
}

function estimatePosterHeightMm(text, fontSizePt, widthMm, lineHeightPt) {
  return estimatePosterLines(text, fontSizePt, widthMm) * lineHeightPt * 0.3528
}

export function generateExhibitionPoster(intent, info) {
  const fontClass = 'serif'
  const blocks = []
  const BLOCK_W = 120
  const BLOCK_X = 14
  const GAP_MM = 12  // 블록 사이 최소 여백

  let cursorY = 14

  // ── 상단: 전시 정보 (작은 글씨) ─────────────────────────────────────
  if (info.description) {
    const fs = 7, lh = 13
    blocks.push({
      id: 'exhibition_info_top',
      content_source: 'custom',
      custom_text: info.description,
      column_start: 1, column_span: 12, row_start: 1, row_span: 2,
      text_align: 'center',
      font_size_pt: fs,
      bold: false,
      absolute_x_mm: BLOCK_X,
      absolute_y_mm: cursorY,
    })
    cursorY += estimatePosterHeightMm(info.description, fs, BLOCK_W, lh) + GAP_MM * 1.5
  }

  // ── 중앙 상단: 갤러리명 (초대형 serif) ─────────────────────────────
  // title — 초대형, 텍스트가 길면 줄바꿈에 밀리지 않도록 자동 축소
  if (info.title) {
    const longestWord = Math.max(1, ...info.title.split(/\s+/).map((w) => w.length))
    let fs = 54
    // 가장 긴 어절이 폭을 넘지 않도록 상한선 축소 (2~3줄 정도는 허용)
    while (fs > 24 && longestWord * fs * 0.5 * 0.3528 > BLOCK_W) fs -= 2
    // 대형 디스플레이 타입은 좁은 행간(1.1~1.2배)이 적절 — 1.45배는 위계상 소제목에나 맞는
    // 값이라 큰 글자에 쓰면 줄 사이가 과하게 벌어져 보인다("행간 너무 넓어" 원인).
    const lh = Math.round(fs * 1.15 / 13) * 13
    blocks.push({
      id: 'exhibition_title',
      content_source: 'title',
      column_start: 1, column_span: 12, row_start: 5, row_span: 6,
      text_align: 'center',
      font_size_pt: fs,
      bold: false,
      absolute_x_mm: BLOCK_X,
      absolute_y_mm: cursorY,
    })
    cursorY += estimatePosterHeightMm(info.title, fs, BLOCK_W, lh) + GAP_MM
  }

  // ── 중앙 중간: 전시명 (대형 serif) ──────────────────────────────────
  // subtitle — 대형, 마찬가지로 자동 축소
  if (info.subtitle) {
    const longestWord = Math.max(1, ...info.subtitle.split(/\s+/).map((w) => w.length))
    let fs = 42
    while (fs > 18 && longestWord * fs * 0.5 * 0.3528 > BLOCK_W) fs -= 2
    const lh = Math.round(fs * 1.15 / 13) * 13
    blocks.push({
      id: 'exhibition_subtitle',
      content_source: 'subtitle',
      column_start: 1, column_span: 12, row_start: 11, row_span: 4,
      text_align: 'center',
      font_size_pt: fs,
      bold: false,
      absolute_x_mm: BLOCK_X,
      absolute_y_mm: cursorY,
    })
    cursorY += estimatePosterHeightMm(info.subtitle, fs, BLOCK_W, lh) + GAP_MM * 1.5
  }

  // ── 중앙 하단: 오픈 시간/상세 정보 ──────────────────────────────────
  if (info.body_text) {
    const fs = 8, lh = 13
    blocks.push({
      id: 'exhibition_info_bottom',
      content_source: 'custom',
      custom_text: info.body_text,
      column_start: 1, column_span: 12, row_start: 16, row_span: 2,
      text_align: 'center',
      font_size_pt: fs,
      bold: false,
      absolute_x_mm: BLOCK_X,
      absolute_y_mm: cursorY,
    })
    cursorY += estimatePosterHeightMm(info.body_text, fs, BLOCK_W, lh) + GAP_MM
  }

  // ── 하단 양측: 저자/출판사 정보 ──────────────────────────────────────
  if (info.author) {
    blocks.push({
      id: 'exhibition_author',
      content_source: 'author',
      column_start: 1, column_span: 6, row_start: 21, row_span: 1,
      text_align: 'left',
      font_size_pt: 7,
      bold: false,
      absolute_x_mm: 14,
      absolute_y_mm: PAGE_H - 16,
    })
  }

  if (info.publisher) {
    blocks.push({
      id: 'exhibition_publisher',
      content_source: 'publisher',
      column_start: 7, column_span: 6, row_start: 21, row_span: 1,
      text_align: 'right',
      font_size_pt: 7,
      bold: false,
      absolute_x_mm: PAGE_W - 14,
      absolute_y_mm: PAGE_H - 16,
    })
  }

  return {
    reference_calculation: 'exhibition_poster 코드 생성',
    genre: '갤러리/전시', composition_type: 'exhibition_poster',
    width_mm: PAGE_W, height_mm: PAGE_H,
    margin_top: 14, margin_bottom: 20, margin_left: 14, margin_right: 14,
    grid_columns: 12, grid_rows: 24, baseline_grid: 13,
    font_class: fontClass, letter_spacing: 0, font_strategy: fontClass,
    font_mix_pattern: 'all_same', keywords_separator: 'slash',
    title_effect: 'none', title_effect_intensity: 0,
    blocks,
    rationale: `exhibition_poster: 상단 정보(${blocks[0]?.font_size_pt}pt) + 중앙 초대형 serif 제목(52pt/40pt) + 하단 정보`,
  }
}

// ─── academic_conference_poster ──────────────────────────────────────────────
// 학회/컨퍼런스 포스터: 상단 이탤릭 대형 기관명 + 소속 라인, 중앙에 큰 질문형
// 헤드라인(여러 줄), 우측 하단에 대형 날짜 숫자, 하단 3단 본문(연사/CFP/제출안내).
// 참고: "Is There Some Method?" (Academy of Performing Arts, Prague) 컨퍼런스 포스터.
// 매핑: title=기관명(마스트헤드), subtitle=소속/주소, author=날짜, description=1단(연사),
//       summary=2단(제출요강 서술), body_text=3단(제출안내/위원회).

export function generateAcademicConferencePoster(intent, info) {
  const blocks = []
  const BLOCK_W = 120
  const BLOCK_X = 14
  const GAP_MM = 8

  let cursorY = 14

  // ── 마스트헤드: 기관명 (초대형 이탤릭 serif) ────────────────────────
  if (info.title) {
    const fs = 44
    const lh = Math.round(fs * 1.05 / 13) * 13
    blocks.push({
      id: 'masthead_title', content_source: 'title',
      column_start: 1, column_span: 12, row_start: 1, row_span: 4,
      text_align: 'center', font_size_pt: fs, bold: false,
      absolute_x_mm: BLOCK_X, absolute_y_mm: cursorY,
    })
    cursorY += estimatePosterHeightMm(info.title, fs, BLOCK_W, lh) + GAP_MM * 0.6
  }

  // ── 소속/주소 라인 (소형 대문자) ─────────────────────────────────────
  if (info.subtitle) {
    const fs = 7, lh = 13
    blocks.push({
      id: 'masthead_sub', content_source: 'subtitle',
      column_start: 1, column_span: 12, row_start: 5, row_span: 1,
      text_align: 'center', font_size_pt: fs, bold: false,
      absolute_x_mm: BLOCK_X, absolute_y_mm: cursorY,
    })
    cursorY += estimatePosterHeightMm(info.subtitle, fs, BLOCK_W, lh) + GAP_MM * 3
  }

  // ── 헤드라인 질문 (대형 serif, 좌측 정렬, 여러 줄 허용) ──────────────
  if (info.description) {
    const longestWord = Math.max(1, ...info.description.split(/\s+/).map((w) => w.length))
    let fs = 34
    while (fs > 18 && longestWord * fs * 0.5 * 0.3528 > BLOCK_W) fs -= 2
    const lh = Math.round(fs * 1.05 / 13) * 13
    blocks.push({
      id: 'headline_question', content_source: 'custom', custom_text: info.description,
      column_start: 1, column_span: 12, row_start: 7, row_span: 6,
      text_align: 'left', font_size_pt: fs, bold: false,
      absolute_x_mm: BLOCK_X, absolute_y_mm: cursorY,
    })
    cursorY += estimatePosterHeightMm(info.description, fs, BLOCK_W, lh) + GAP_MM * 0.5
  }

  // ── 날짜 (대형 숫자, 우측 정렬) ───────────────────────────────────────
  if (info.author) {
    const fs = 26, lh = Math.round(fs * 1.05 / 13) * 13
    blocks.push({
      id: 'date_block', content_source: 'author', custom_text: info.author,
      column_start: 1, column_span: 12, row_start: 13, row_span: 2,
      text_align: 'right', font_size_pt: fs, bold: false,
      absolute_x_mm: BLOCK_X, absolute_y_mm: cursorY,
    })
    cursorY += estimatePosterHeightMm(info.author, fs, BLOCK_W, lh) + GAP_MM * 2.5
  }

  // ── 하단 3단 본문 (연사 목록 / CFP 서술 / 제출안내) ──────────────────
  const colW = round1((BLOCK_W - GAP_MM * 2) / 3)
  const colXs = [BLOCK_X, round1(BLOCK_X + colW + GAP_MM), round1(BLOCK_X + (colW + GAP_MM) * 2)]
  const bodyY = cursorY

  if (info.summary) {
    blocks.push({
      id: 'col_speakers', content_source: 'custom', custom_text: info.summary,
      column_start: 1, column_span: 4, row_start: 18, row_span: 6,
      text_align: 'left', font_size_pt: 7, bold: false,
      absolute_x_mm: colXs[0], absolute_y_mm: bodyY,
    })
  }
  if (info.body_text) {
    blocks.push({
      id: 'col_cfp', content_source: 'custom', custom_text: info.body_text,
      column_start: 5, column_span: 4, row_start: 18, row_span: 6,
      text_align: 'left', font_size_pt: 7, bold: false,
      absolute_x_mm: colXs[1], absolute_y_mm: bodyY,
    })
  }
  if (info.reference_style) {
    blocks.push({
      id: 'col_submissions', content_source: 'custom', custom_text: info.reference_style,
      column_start: 9, column_span: 4, row_start: 18, row_span: 6,
      text_align: 'left', font_size_pt: 7, bold: false,
      absolute_x_mm: colXs[2], absolute_y_mm: bodyY,
    })
  }

  if (info.publisher) {
    blocks.push({
      id: 'footer_publisher', content_source: 'publisher',
      column_start: 1, column_span: 12, row_start: 24, row_span: 1,
      text_align: 'center', font_size_pt: 6, bold: false,
      absolute_x_mm: BLOCK_X, absolute_y_mm: PAGE_H - 10,
    })
  }

  // 강한 대비 배색: 크림 바탕 + 보라 글자 (참고 포스터 팔레트)
  const wantsHighContrast = /노란|보라|violet|purple|yellow.*bg|강한\s*대비|색상\s*강조|cream|보색/i.test(
    [intent?.rationale, info.intent, info.reference_style].filter(Boolean).join(' ')
  )

  return {
    reference_calculation: 'academic_conference_poster 코드 생성',
    genre: '학회/컨퍼런스', composition_type: 'academic_conference_poster',
    width_mm: PAGE_W, height_mm: PAGE_H,
    margin_top: 14, margin_bottom: 14, margin_left: 14, margin_right: 14,
    grid_columns: 12, grid_rows: 24, baseline_grid: 13,
    font_class: 'serif', letter_spacing: 0, font_strategy: 'serif',
    font_mix_pattern: 'all_same', keywords_separator: 'slash',
    title_effect: 'none', title_effect_intensity: 0,
    ...(wantsHighContrast ? { paper_color_hex: '#F7F1DC', text_color_hex: '#5B3DF5' } : {}),
    blocks,
    rationale: `academic_conference_poster: 마스트헤드(${blocks[0]?.font_size_pt}pt 이탤릭) + 헤드라인 질문 + 대형 날짜 + 3단 본문`,
  }
}

// ─── editorial_two_column ────────────────────────────────────────────────────
// 좌측 1/4 소형 정보 컬럼 + 우측 3/4 대형 본문 텍스트
// 참고 스타일: 임영주 상영회 포스터 같은 도록/안내물 편집 디자인

export function generateEditorialTwoColumn(intent, info) {
  const fontClass = intent?.fontPolicy?.fontFamily === 'serif' ? 'serif' : 'sans'
  const blocks = []

  const LEFT_X = 10
  const LEFT_W = 30      // 좌측 컬럼 너비 (mm) — 페이지의 약 1/4
  const RIGHT_X = 44    // 우측 컬럼 시작 (mm)
  const RIGHT_W = 96    // 우측 컬럼 너비 (mm)

  // ── 우측: 대형 본문 텍스트 ────────────────────────────────────────────────
  // body_text가 있으면 그걸 쓰고, 없으면 제목+부제를 큰 글씨로
  const bodyText = info.body_text || info.description || info.summary || info.title || ''
  const bodyFontSize = bodyText.length > 80 ? 22 : bodyText.length > 40 ? 28 : 36

  blocks.push({
    id: 'body_main',
    content_source: 'custom',
    custom_text: bodyText,
    column_start: 5, column_span: 8, row_start: 1, row_span: 20,
    text_align: 'left',
    font_size_pt: bodyFontSize,
    bold: false,
    absolute_x_mm: RIGHT_X,
    absolute_y_mm: 14,
  })

  // ── 좌측: 소형 정보 목록 ─────────────────────────────────────────────────
  // 제목 (소형)
  if (info.title) {
    blocks.push({
      id: 'title_small',
      content_source: 'title',
      column_start: 1, column_span: 3, row_start: 1, row_span: 2,
      text_align: 'left',
      font_size_pt: 7,
      bold: false,
      absolute_x_mm: LEFT_X,
      absolute_y_mm: 14,
    })
  }

  // 부제 (소형)
  if (info.subtitle) {
    blocks.push({
      id: 'subtitle_small',
      content_source: 'subtitle',
      column_start: 1, column_span: 3, row_start: 3, row_span: 2,
      text_align: 'left',
      font_size_pt: 6,
      bold: false,
      absolute_x_mm: LEFT_X,
      absolute_y_mm: 26,
    })
  }

  // 저자 (소형)
  if (info.author) {
    blocks.push({
      id: 'author_small',
      content_source: 'author',
      column_start: 1, column_span: 3, row_start: 5, row_span: 1,
      text_align: 'left',
      font_size_pt: 6,
      bold: false,
      absolute_x_mm: LEFT_X,
      absolute_y_mm: 42,
    })
  }

  // 책 설명 (소형, 좌측 중간)
  if (info.description || info.summary) {
    const descText = info.description || info.summary
    blocks.push({
      id: 'desc_small',
      content_source: 'custom',
      custom_text: descText,
      column_start: 1, column_span: 3, row_start: 8, row_span: 8,
      text_align: 'left',
      font_size_pt: 6,
      bold: false,
      absolute_x_mm: LEFT_X,
      absolute_y_mm: 70,
    })
  }

  // 출판사 (좌측 하단)
  if (info.publisher) {
    blocks.push({
      id: 'publisher_small',
      content_source: 'publisher',
      column_start: 1, column_span: 3, row_start: 23, row_span: 1,
      text_align: 'left',
      font_size_pt: 6,
      bold: false,
      absolute_x_mm: LEFT_X,
      absolute_y_mm: PAGE_H - 14,
    })
  }

  return {
    reference_calculation: 'editorial_two_column 코드 생성',
    genre: '도록/안내물', composition_type: 'editorial_two_column',
    width_mm: PAGE_W, height_mm: PAGE_H,
    margin_top: 14, margin_bottom: 14, margin_left: 10, margin_right: 10,
    grid_columns: 12, grid_rows: 24, baseline_grid: 13,
    font_class: fontClass, letter_spacing: 0, font_strategy: fontClass,
    font_mix_pattern: 'all_same', keywords_separator: 'slash',
    title_effect: 'none', title_effect_intensity: 0,
    blocks,
    rationale: `editorial_two_column: 좌측 소형 정보 컬럼(${LEFT_W}mm) + 우측 대형 본문 ${bodyFontSize}pt`,
  }
}

// ─── safe_local_fallback ─────────────────────────────────────────────────────
// intent 분석 실패(null/unknown) → 비대칭 자유 배치 기본값

export function generateSafeLocalFallback(intent, info) {
  const fontClass = (intent?.fontPolicy?.fontFamily === 'sans') ? 'sans' : 'serif'
  const rnd = seededRandom(Date.now() % 9999)
  const blocks = []

  // 제목 — 좌우 중 하나에 비대칭으로
  const titleX = round1(14 + rnd() * 60)
  const titleY = round1(25 + rnd() * 35)
  const titleSize = Math.round(14 + rnd() * 20)
  blocks.push({
    id: 'title', content_source: 'title',
    column_start: 1, column_span: 8, row_start: 2, row_span: 3,
    text_align: 'left', font_size_pt: titleSize, bold: false,
    absolute_x_mm: titleX, absolute_y_mm: titleY,
  })

  if (info.subtitle) {
    blocks.push({
      id: 'subtitle', content_source: 'subtitle',
      column_start: 1, column_span: 7, row_start: 6, row_span: 2,
      text_align: 'left', font_size_pt: Math.round(titleSize * 0.5), bold: false,
      absolute_x_mm: round1(titleX + rnd() * 25), absolute_y_mm: round1(titleY + titleSize + 6),
    })
  }
  if (info.author) {
    blocks.push({
      id: 'author', content_source: 'author',
      column_start: 1, column_span: 5, row_start: 21, row_span: 1,
      text_align: 'left', font_size_pt: 8, bold: false,
      absolute_x_mm: 14, absolute_y_mm: PAGE_H - 25,
    })
  }
  if (info.publisher) {
    blocks.push({
      id: 'publisher', content_source: 'publisher',
      column_start: 8, column_span: 4, row_start: 23, row_span: 1,
      text_align: 'right', font_size_pt: 7, bold: false,
      absolute_x_mm: PAGE_W - 50, absolute_y_mm: PAGE_H - 11,
    })
  }

  return {
    reference_calculation: 'safe_local_fallback 코드 생성 (LLM 없음)',
    genre: '기본', composition_type: 'asymmetric_minimal',
    width_mm: PAGE_W, height_mm: PAGE_H,
    margin_top: 16, margin_bottom: 18, margin_left: 14, margin_right: 14,
    grid_columns: 8, grid_rows: 24, baseline_grid: 13,
    font_class: fontClass, letter_spacing: 0,
    font_strategy: fontClass, font_mix_pattern: 'all_same', keywords_separator: 'slash',
    title_effect: 'none', title_effect_intensity: 0,
    blocks,
    rationale: `safe_local_fallback: 제목 ${titleSize}pt 비대칭 배치 (LLM 없음)`,
  }
}

// ─── free_typographic_field ──────────────────────────────────────────────────
// 비포멀 + 비산포 케이스: 어절을 비대칭 자유 배치

export function generateFreeTypographicField(intent, info) {
  const fontClass = intent.fontPolicy.fontFamily === 'sans' ? 'sans' : 'serif'
  const uniformSize = intent.fontPolicy.uniformFontSize
  const rnd = seededRandom(Date.now() % 9999)

  const words = [
    ...(info.title || '').split(/\s+/).filter(Boolean),
    ...(info.subtitle || '').split(/\s+/).filter(Boolean).slice(0, 3),
  ]
  const blocks = []

  words.forEach((word, i) => {
    const fontSize = uniformSize ? 11 : Math.round(8 + rnd() * 24)
    const x = round1(10 + rnd() * (PAGE_W - 40))
    const y = round1(20 + (i / words.length) * (PAGE_H - 40) + rnd() * 20 - 10)
    blocks.push({
      id: `word_${i}`,
      content_source: 'custom',
      custom_text: word,
      column_start: 1, column_span: 4, row_start: 1, row_span: 1,
      text_align: ['left', 'center', 'right'][Math.floor(rnd() * 3)],
      font_size_pt: fontSize,
      bold: rnd() > 0.7,
      absolute_x_mm: x,
      absolute_y_mm: y,
    })
  })
  if (info.author) blocks.push({
    id: 'author', content_source: 'author',
    column_start: 1, column_span: 6, row_start: 22, row_span: 1,
    text_align: 'left', font_size_pt: 8, bold: false,
    absolute_x_mm: 14, absolute_y_mm: PAGE_H - 22,
  })

  return {
    reference_calculation: 'free_typographic_field 코드 생성',
    genre: '실험 타이포그래피', composition_type: 'free_typographic_field',
    width_mm: PAGE_W, height_mm: PAGE_H,
    margin_top: 14, margin_bottom: 14, margin_left: 14, margin_right: 14,
    grid_columns: 12, grid_rows: 24, baseline_grid: 13,
    font_class: fontClass, letter_spacing: 0, font_strategy: fontClass,
    font_mix_pattern: 'all_same', keywords_separator: 'slash',
    title_effect: 'none', title_effect_intensity: 0,
    blocks,
    rationale: `free_typographic_field: ${blocks.length}개 어절 자유 배치`,
  }
}
