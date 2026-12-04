import { resolveParams, resolveParamsFromIntent, resolveBlocksLayout } from './resolveParams.js'
import { buildRun, latexEscape } from './generate.js'
import { matchReferences } from './referenceMatch.js'
import { validateFontFilesExist, validateGlyphCoverage } from './fontValidation.js'

const includesAny = (text, words) => words.some((w) => text.includes(w))
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

// 콘텐츠 타입 분류 규칙
const CONTENT_TYPE_RULES = {
  '시집': ['시집', '시 ', 'poem', 'poetry'],
  '소설': ['소설', 'fiction', 'novel'],
  '에세이': ['에세이', 'essay'],
  '백서': ['백서', 'white paper', '정책', '보고서'],
  '연구서': ['연구', '논문', '학술', '학회'],
  '전시 도록': ['도록', '전시', '작품', '아카이브'],
  '잡지': ['잡지', '매거진', '저널'],
  '데이터 리포트': ['데이터', '지표', '통계', '리포트'],
  '매뉴얼': ['매뉴얼', '가이드', '교육', '교재'],
  '비평집': ['비평', '평론'],
}

// 톤 분류 규칙
const TONE_RULES = {
  'calm': ['조용', '차분', '고요', '잔잔'],
  'experimental': ['실험', '낯선', '파격', '불안정'],
  'dry': ['건조', '중립', '객관'],
  'academic': ['학술', '연구', '논문'],
  'literary': ['문학', '서정', '소설', '시'],
  'informational': ['정보', '데이터', '정리', '체계'],
}

// 정보 밀도 임계값
const DENSITY_THRESHOLDS = {
  HIGH: 5000,
  LOW: 900,
}

const DENSITY_KEYWORDS = {
  high: ['많은 정보', '데이터', '통계', '자료집'],
  low: ['여백', '미니멀', '제목만'],
}

function textOf(info = {}) {
  return [
    info.title, info.subtitle, info.author, info.editor, info.publisher, info.project_name,
    info.description, info.summary, info.body_text, info.keywords,
    info.intent, info.avoid, info.reference_style,
  ].filter(Boolean).join('\n').toLowerCase()
}

export function analyzeBookContent(info = {}) {
  const text = textOf(info)
  const lengthScore = (info.body_text || '').length + (info.description || '').length + (info.summary || '').length

  // 콘텐츠 타입 판별
  let content_type = '기타'
  for (const [type, keywords] of Object.entries(CONTENT_TYPE_RULES)) {
    if (includesAny(text, keywords)) {
      content_type = type
      break
    }
  }

  // 톤 판별
  const tone = []
  for (const [toneType, keywords] of Object.entries(TONE_RULES)) {
    if (includesAny(text, keywords)) {
      tone.push(toneType)
    }
  }
  if (!tone.length) tone.push('neutral')

  // 정보 밀도 판별
  const information_density = lengthScore > DENSITY_THRESHOLDS.HIGH || includesAny(text, DENSITY_KEYWORDS.high)
    ? 'high'
    : lengthScore < DENSITY_THRESHOLDS.LOW || includesAny(text, DENSITY_KEYWORDS.low)
      ? 'low'
      : 'medium'

  // 피해야 할 스타일
  const avoid = [
    info.avoid,
    includesAny(text, ['잡지처럼 보이지', '너무 잡지']) ? 'too magazine-like' : '',
    includesAny(text, ['산만']) ? 'visual clutter' : '',
  ].filter(Boolean)

  return {
    content_type,
    genre: info.intent || info.keywords || content_type,
    tone,
    information_density,
    visual_density: information_density === 'high' ? 'dense' : information_density === 'low' ? 'sparse' : 'balanced',
    reading_mode: includesAny(text, ['자료', '데이터', '매뉴얼']) ? 'scan-and-reference' : 'cover-as-threshold',
    book_personality: [content_type, ...tone].join(' / '),
    design_needs: [
      information_density === 'high' ? 'clear hierarchy and modular grid' : 'controlled whitespace',
      tone.includes('literary') ? 'quiet typographic voice' : 'structural clarity',
      tone.includes('experimental') ? 'measured tension without imitation' : 'stable cover identity',
    ],
    avoid,
  }
}

export function contentAnalysisToNl(contentAnalysis = {}, info = {}) {
  const tone = new Set(contentAnalysis.tone || [])
  const density = contentAnalysis.information_density === 'high'
    ? '많은 정보'
    : contentAnalysis.information_density === 'low'
      ? '적은 정보'
      : '보통'

  const moods = []
  if (tone.has('calm')) moods.push('차분한')
  if (tone.has('experimental')) moods.push('실험적인')
  if (tone.has('dry')) moods.push('건조한')
  if (tone.has('academic')) moods.push('학술적인')
  if (tone.has('literary')) moods.push('문학적인')
  if (tone.has('informational')) moods.push('정보적인')
  if (!moods.length) moods.push('중립적인')
  if (contentAnalysis.information_density === 'low') moods.push('여백이 많은')
  if (contentAnalysis.information_density === 'high') moods.push('밀도가 높은')

  const title_treatments = []
  if (tone.has('calm') || tone.has('literary')) title_treatments.push('제목이 작고 조용하게')
  else if (tone.has('experimental')) title_treatments.push('제목이 페이지를 꽉 차게')
  else title_treatments.push('제목이 크게 보이게')

  const layout_directions = []
  if (tone.has('academic') || tone.has('informational')) layout_directions.push('정보 중심', '그리드가 보이게')
  else if (tone.has('experimental')) layout_directions.push('비대칭')
  else layout_directions.push('여백 중심')

  return {
    book_type: contentAnalysis.content_type || '기타',
    genre_nl: [info.intent, contentAnalysis.genre].filter(Boolean).join(' / '),
    density,
    moods: [...new Set(moods)],
    title_treatments,
    layout_directions: [...new Set(layout_directions)],
    reference_style: info.reference_style || '',
    free_texts: [info.intent, info.avoid].filter(Boolean),
  }
}

export function createDesignDirection({ contentAnalysis, referenceKnowledge = {}, info = {} }) {
  const rules = referenceKnowledge.rules || []
  const matchedRule = rules.find((r) => {
    const c = `${r.condition || ''}`.toLowerCase()
    return c.includes('text-heavy') && contentAnalysis.information_density === 'high'
      || c.includes('literary') && (contentAnalysis.tone || []).includes('literary')
      || c.includes('square') && textOf(info).includes('정사각')
  }) || rules[0] || {}

  return {
    design_concept: `${contentAnalysis.content_type || '책'}의 성격을 판형, 여백, 그리드의 긴장으로 번역`,
    format_reason: matchedRule.recommended_format || '내용의 정보량과 독서 속도에 맞춰 기본 판형을 선택',
    grid_reason: matchedRule.recommended_grid || '여백 안 안전 영역을 균등 컬럼과 기준선으로 구성',
    typography_reason: matchedRule.recommended_typography || '제목, 부제, 저자의 위계를 책의 톤에 맞춰 조절',
    layout_reason: '참고자료는 복제하지 않고 여백 비율, 정보 위계, 정렬 방식만 구조적으로 참고',
    style_summary: `${contentAnalysis.visual_density} density / ${contentAnalysis.reading_mode}`,
  }
}

export function toDesignParameters(params = {}, direction = {}) {
  return {
    page: {
      width_mm: params.width_mm,
      height_mm: params.height_mm,
      format_name: params.page_size,
      format_reason: direction.format_reason,
    },
    margins: {
      top_mm: params.margin_top,
      bottom_mm: params.margin_bottom,
      left_mm: params.margin_left,
      right_mm: params.margin_right,
      reason: direction.layout_reason,
    },
    grid: {
      columns: params.grid_columns,
      rows: Math.max(1, Math.floor((params.height_mm - params.margin_top - params.margin_bottom) / (params.baseline_grid * 0.3528))),
      column_gap_mm: params._derived?.grid?.gutter_mm || 0,
      row_gap_mm: Math.round(params.baseline_grid * 0.3528 * 10) / 10,
      baseline_grid_pt: params.baseline_grid,
      reason: direction.grid_reason,
    },
    typography: {
      title_font: params.font_family,
      body_font: params.font_family,
      title_size_pt: params.title_font_size,
      subtitle_size_pt: params.subtitle_font_size,
      author_size_pt: params.author_font_size,
      title_line_height_pt: params.title_line_height,
      subtitle_line_height_pt: params.subtitle_line_height,
      letter_spacing: params.letter_spacing,
      font_weight: `${params._derived?.title_weight || 500}`,
      reason: direction.typography_reason,
    },
    placement: {
      title_x_mm: params.title_position_x,
      title_y_mm: params.title_position_y,
      subtitle_x_mm: params.subtitle_position_x,
      subtitle_y_mm: params.subtitle_position_y,
      author_x_mm: params.author_position_x,
      author_y_mm: params.author_position_y,
      metadata_x_mm: params.author_position_x,
      metadata_y_mm: params.author_position_y,
      reason: direction.layout_reason,
    },
  }
}

// blocks 모드(2026-06-30~)에서는 title_position_x 같은 고정 슬롯 필드가 없으므로
// toDesignParameters 대신 이걸 쓴다 — placement는 블록 목록 요약으로 대체.
export function toDesignParametersBlocks(params = {}, direction = {}) {
  return {
    page: { width_mm: params.width_mm, height_mm: params.height_mm, format_reason: direction.format_reason },
    margins: {
      top_mm: params.margin_top, bottom_mm: params.margin_bottom,
      left_mm: params.margin_left, right_mm: params.margin_right, reason: direction.layout_reason,
    },
    grid: {
      columns: params.grid_columns, rows: params.grid_rows,
      baseline_grid_pt: params.baseline_grid, reason: direction.grid_reason,
    },
    typography: { letter_spacing: params.letter_spacing, font_class: params.font_class, reason: direction.typography_reason },
    blocks: (params.blocks || []).map((b) => ({
      id: b.id, role: b.role, x_mm: b.x, y_mm: b.y, width_mm: b.width, height_mm: b.height,
      font_size_pt: b.font_size_pt, bold: b.bold, text_align: b.text_align,
      layout_mode: b.layout_mode || 'text', glyph_unit: b.glyph_unit, glyph_columns: b.glyph_columns, glyph_stair: b.glyph_stair,
    })),
  }
}

export function StyleSupervisorAI({ params, styleCode }) {
  const issues = []
  const warnings = []
  const has = (s) => styleCode.includes(String(s))
  const isBlocksMode = Array.isArray(params.blocks)

  if (!has(`paperwidth=${params.width_mm}mm`)) issues.push('판형 width_mm가 .sty geometry에 반영되지 않았습니다.')
  if (!has(`paperheight=${params.height_mm}mm`)) issues.push('판형 height_mm가 .sty geometry에 반영되지 않았습니다.')
  for (const key of ['margin_top', 'margin_bottom', 'margin_left', 'margin_right']) {
    if (!has(params[key])) issues.push(`${key} 값이 .sty에 명확히 보이지 않습니다.`)
  }
  if (!styleCode.includes('\\RequirePackage{fontspec}')) issues.push('XeLaTeX fontspec 패키지가 누락되었습니다.')
  if (!styleCode.includes('\\RequirePackage{xeCJK}')) warnings.push('한글 안전 조판을 위한 xeCJK 확인이 필요합니다.')
  if (!styleCode.includes('\\setmainfont') || !styleCode.includes('\\setCJKmainfont')) issues.push('영문/CJK 폰트 지정이 누락되었습니다.')

  if (isBlocksMode) {
    if (params.grid_columns < 2 || params.grid_rows < 2) issues.push('blocks 모드 그리드 행/열 정보가 부족합니다.')
    const safeW = params.width_mm - params.margin_left - params.margin_right
    const safeH = params.height_mm - params.margin_top - params.margin_bottom
    if (safeW <= 0 || safeH <= 0) issues.push('여백이 판형보다 커서 안전 영역이 없습니다.')
    if (!params.blocks.length) issues.push('렌더링할 blocks 배열이 비어 있습니다.')
    for (const b of params.blocks) {
      if (b.edge_clip) continue  // 의도적 가장자리 클리핑 — 경계 초과 허용
      if (b.x < -0.2 || b.y < -0.2 || b.x + b.width > params.width_mm + 0.2 || b.y + b.height > params.height_mm + 0.2) {
        warnings.push(`${b.id} 블록이 페이지 경계를 벗어날 가능성이 있습니다.`)
      }
    }
    if (params.blocks.some((b) => b.layout_mode === 'glyph_matrix') && !styleCode.includes('\\RequirePackage{tikz}')) {
      issues.push('glyph_matrix 렌더링에 필요한 tikz 패키지가 누락되었습니다.')
    }
  } else {
    if (!params._derived?.grid || params.grid_columns < 2) issues.push('안전 영역 기준 컬럼 그리드 정보가 부족합니다.')
    const safeW = params.width_mm - params.margin_left - params.margin_right
    if (safeW <= 0) issues.push('좌우 여백이 판형보다 커서 안전 영역이 없습니다.')
    if (params.title_position_x < params.margin_left - 0.2) warnings.push('제목 x 위치가 좌측 여백보다 앞설 가능성이 있습니다.')
  }

  return { pass: issues.length === 0, issues, required_fixes: issues, warnings, fixed_style_code: '' }
}
export function LatexContentSupervisorAI({ info, texCode, params = {} }) {
  const issues = []
  const warnings = []
  const blocks = Array.isArray(params.blocks) ? params.blocks : []
  const glyphTitle = blocks.some((b) => b.layout_mode === 'glyph_matrix' && (b.role === 'title' || /^title/i.test(String(b.id || ''))))

  if (!texCode.includes('\\documentclass')) issues.push('LaTeX documentclass가 없습니다.')
  if (!texCode.includes('\\usepackage{cover_style}')) issues.push('cover_style.sty 로드가 없습니다.')
  if (info.title) {
    if (glyphTitle) {
      const firstGlyph = [...String(info.title).replace(/\s+/g, '')][0]
      const expected = firstGlyph ? latexEscape(`【${firstGlyph}】`) : ''
      if (!texCode.includes('glyph_matrix') || (expected && !texCode.includes(expected))) {
        issues.push('glyph_matrix 제목이 cover.tex에 대괄호 음절 노드로 반영되지 않았습니다.')
      }
    } else if (!texCode.includes(latexEscape(info.title))) {
      issues.push('제목이 cover.tex에 반영되지 않았습니다.')
    }
  }
  if ((info.author || info.editor) && !texCode.includes(latexEscape([info.author, info.editor].filter(Boolean).join(' · ')))) warnings.push('저자/편집자 표기가 예상과 다를 수 있습니다.')
  if ((info.body_text || '').length > 1000 && texCode.includes(info.body_text.slice(0, 80))) issues.push('표지에 장문 본문이 직접 들어갔습니다.')
  if (/[&%$#_{}]/.test(info.title || '') && texCode.includes(info.title)) warnings.push('특수문자 이스케이프를 재확인하세요.')
  return { pass: issues.length === 0, issues, required_fixes: issues, warnings, fixed_tex_code: '' }
}
// 표준 표지 최소 기준(창의적 자유배치와 별개로 항상 지켜야 할 기본 완성도) 검증.
// 7개 프로그램적 검증 항목으로 구성 — 각 항목은 독립적으로 pass/fail과 근거를 남긴다.
// (page_boundary/safe_margin/bbox_overlap/minimum_font_size/minimum_gap/
//  alignment_consistency/title_hierarchy)
export function BaselineQualitySupervisor({ params }) {
  const blocks = Array.isArray(params.blocks) ? params.blocks : []
  const checks = {}
  const TOL = 0.5

  if (!blocks.length) {
    return { pass: true, checks, issues: [], warnings: [], required_fixes: [] }
  }

  // 0. block_count_check — 블록이 너무 많으면(프롬프트 상한 100) 렌더링/가독성 문제로
  // 이어진다. 다른 체크(특히 O(n²) 겹침 검사)보다 먼저 둬서 과도한 블록 수 자체를
  // 조기에 알린다.
  {
    const detail = []
    if (blocks.length > 100) detail.push(`블록 수(${blocks.length}개)가 상한 100개를 초과했습니다.`)
    else if (blocks.length > 60) detail.push(`블록 수(${blocks.length}개)가 60개를 넘어 렌더링/가독성에 영향을 줄 수 있습니다.`)
    checks.block_count_check = { pass: blocks.length <= 100, detail }
  }

  // 1. page_boundary_check — bbox가 물리적 페이지(0~W, 0~H) 안에 있는가.
  {
    const detail = []
    blocks.forEach((b) => {
      if (b.edge_clip) return // scatter 의도적 클리핑은 예외
      if (b.x < -TOL || b.y < -TOL || b.x + b.width > params.width_mm + TOL || b.y + b.height > params.height_mm + TOL) {
        detail.push(`${b.id} 블록이 페이지 경계를 벗어났습니다.`)
      }
    })
    checks.page_boundary_check = { pass: detail.length === 0, detail }
  }

  // 2. safe_margin_check — bbox가 여백 안(인쇄 가능 범위) 안에 있는가.
  // 예전엔 "물리적 페이지"만 봐서, 여백 위에 얹힌 텍스트(page_boundary는 통과하지만
  // margin은 침범)를 못 잡았다 — page_boundary_check와 분리된 별도 항목으로 둔다.
  {
    const contentLeft = params.margin_left
    const contentRight = params.width_mm - params.margin_right
    const contentTop = params.margin_top
    const contentBottom = params.height_mm - params.margin_bottom
    const detail = []
    blocks.forEach((b) => {
      if (b.edge_clip) return
      if (b.x < contentLeft - TOL || b.x + b.width > contentRight + TOL
        || b.y < contentTop - TOL || b.y + b.height > contentBottom + TOL) {
        detail.push(`${b.id} 블록이 안전 여백(margin) 안쪽 인쇄 가능 범위를 벗어났습니다.`)
      }
    })
    checks.safe_margin_check = { pass: detail.length === 0, detail }
  }

  const textBlocks = blocks.filter((b) => b.layout_mode === 'text' && !b.edge_clip)

  // 3. bbox_overlap_check — 텍스트 블록끼리 실제로 겹치는가.
  {
    const detail = []
    for (let i = 0; i < textBlocks.length; i++) {
      for (let j = i + 1; j < textBlocks.length; j++) {
        const a = textBlocks[i]; const c = textBlocks[j]
        const overlapX = a.x < c.x + c.width - TOL && c.x < a.x + a.width - TOL
        const overlapY = a.y < c.y + c.height - TOL && c.y < a.y + a.height - TOL
        if (overlapX && overlapY) detail.push(`${a.id} 블록과 ${c.id} 블록이 서로 겹칩니다.`)
      }
    }
    checks.bbox_overlap_check = { pass: detail.length === 0, detail }
  }

  // 4. minimum_font_size_check — 6pt 미만은 사실상 인쇄물에서 안 읽힘.
  {
    const MIN_READABLE_PT = 6
    const detail = []
    blocks.forEach((b) => {
      if (b.layout_mode !== 'text') return
      if (Number(b.font_size_pt) < MIN_READABLE_PT) {
        detail.push(`${b.id} 글자 크기(${b.font_size_pt}pt)가 ${MIN_READABLE_PT}pt 미만입니다.`)
      }
    })
    checks.minimum_font_size_check = { pass: detail.length === 0, detail }
  }

  // 5. minimum_gap_check — 안 겹쳐도 서로 거의 붙어있으면(간격 1mm 미만) 시각적으로
  // 붙어 보인다. 같은 행/열에 있는(한 축 범위가 겹치는) 블록 쌍만 검사 대상 —
  // 대각선으로 떨어진 블록은 애초에 "같은 줄"이 아니라 간격 개념이 안 맞는다.
  {
    const MIN_GAP_MM = 1
    const detail = []
    for (let i = 0; i < textBlocks.length; i++) {
      for (let j = i + 1; j < textBlocks.length; j++) {
        const a = textBlocks[i]; const c = textBlocks[j]
        const overlapXRange = a.x < c.x + c.width && c.x < a.x + a.width
        const overlapYRange = a.y < c.y + c.height && c.y < a.y + a.height
        if (overlapXRange && !overlapYRange) {
          const gapY = a.y < c.y ? c.y - (a.y + a.height) : a.y - (c.y + c.height)
          if (gapY >= 0 && gapY < MIN_GAP_MM) detail.push(`${a.id}와 ${c.id} 사이 세로 간격(${gapY.toFixed(2)}mm)이 ${MIN_GAP_MM}mm 미만입니다.`)
        } else if (overlapYRange && !overlapXRange) {
          const gapX = a.x < c.x ? c.x - (a.x + a.width) : a.x - (c.x + c.width)
          if (gapX >= 0 && gapX < MIN_GAP_MM) detail.push(`${a.id}와 ${c.id} 사이 가로 간격(${gapX.toFixed(2)}mm)이 ${MIN_GAP_MM}mm 미만입니다.`)
        }
      }
    }
    checks.minimum_gap_check = { pass: detail.length === 0, detail }
  }

  // 6. alignment_consistency_check — 휴리스틱, 경고 성격. absolute_x_mm/edge_clip(성좌형/
  // scatter 의도 배치)은 제외하고, 그리드 기반 블록들이 공유하는 x축 정렬 라인이 있는지
  // 본다. 블록 대부분이 서로 다른 x를 쓰면(공유 축이 거의 없으면) 정렬 기준이 불명확할
  // 수 있다는 신호 — 단, scatter/free_typographic_field처럼 의도적인 경우도 있어 항상
  // "실패"로 보지 않고 pass는 유지하되 detail로만 남긴다(정보성 항목).
  {
    const gridBlocks = blocks.filter((b) => b.layout_mode === 'text' && !b.edge_clip)
    const xCounts = new Map()
    gridBlocks.forEach((b) => {
      const key = Math.round(b.x)
      xCounts.set(key, (xCounts.get(key) || 0) + 1)
    })
    const sharedAxisBlocks = gridBlocks.filter((b) => xCounts.get(Math.round(b.x)) > 1).length
    const ratio = gridBlocks.length ? sharedAxisBlocks / gridBlocks.length : 1
    const detail = []
    if (gridBlocks.length >= 3 && ratio < 0.3) {
      detail.push(`텍스트 블록 ${gridBlocks.length}개 중 같은 x축을 공유하는 블록이 ${sharedAxisBlocks}개뿐입니다(정렬 기준이 불명확할 수 있음, 의도적 scatter 배치라면 무시 가능).`)
    }
    checks.alignment_consistency_check = { pass: true, detail } // 정보성 — 실패로 취급 안 함
  }

  // 7. title_hierarchy_check — 제목이 존재하고, 부제/저자보다 커서 가장 먼저 읽히는가.
  {
    const detail = []
    const titleBlock = blocks.find((b) => b.role === 'title')
    if (!titleBlock) {
      detail.push('제목 역할(role=title) 블록을 찾을 수 없습니다.')
    } else {
      blocks.filter((b) => b.role === 'subtitle' || b.role === 'author').forEach((b) => {
        if (Number(b.font_size_pt) > Number(titleBlock.font_size_pt)) {
          detail.push(`${b.role} 블록(${b.font_size_pt}pt)이 제목(${titleBlock.font_size_pt}pt)보다 커서 위계가 뒤바뀝니다.`)
        }
      })
    }
    checks.title_hierarchy_check = { pass: detail.length === 0, detail }
  }

  // 8. author_position_check — 저자 폰트 크기가 제목보다 작아도, 위치가 페이지 상단
  // 30% 안(그리드 로직상 제목이 놓이는 자리)에 배치되면 시각적으로 제목처럼 인식된다
  // (실측: 저자명이 중앙 최상단에 배치되어 어떤 것이 제목인지 파악 불가). 크기 비교만
  // 하는 title_hierarchy_check로는 못 잡는 "역할-위치 불일치"를 별도로 검사한다.
  {
    const detail = []
    const contentTop = params.margin_top
    const contentBottom = params.height_mm - params.margin_bottom
    const contentHeight = Math.max(1, contentBottom - contentTop)
    const topZoneLimit = contentTop + contentHeight * 0.3
    blocks.filter((b) => b.role === 'author' && !b.edge_clip).forEach((b) => {
      if (b.y < topZoneLimit) {
        detail.push(`author 블록(${b.id})이 상단 30% 영역(y=${b.y}mm < ${Math.round(topZoneLimit * 10) / 10}mm)에 배치되어 제목처럼 인식될 수 있습니다.`)
      }
    })
    checks.author_position_check = { pass: detail.length === 0, detail }
  }

  // 9. aspect_ratio_check — width_mm/height_mm은 이미 데이터셋 기반 범위로 각각
  // 클램프되지만(resolveParams.js hBounds/wBounds), 개별 클램프라 "최소 폭 + 최대 높이"
  // 같은 극단적 조합은 여전히 나올 수 있다(예: 90×320mm, 비율 0.28 — 실제 도서 판형으로
  // 보기 어려움). 최종 비율만 별도로 한 번 더 검사한다.
  {
    const detail = []
    const ratio = params.width_mm / params.height_mm
    if (ratio < 0.35 || ratio > 2.5) {
      detail.push(`판형 비율(${Math.round(ratio * 100) / 100}, ${params.width_mm}×${params.height_mm}mm)이 일반적인 도서 판형 범위(0.35~2.5)를 벗어났습니다.`)
    }
    checks.aspect_ratio_check = { pass: detail.length === 0, detail }
  }

  // 10. font_consistency_check — 같은 role(예: 제목이 여러 조각 블록으로 분리된 경우)
  // 안에서 font_class(sans/serif/mono)가 섞이면 우연한 혼용으로 보인다. font_strategy가
  // 'mixed'로 명시된 경우는 의도된 혼용이므로 검사에서 제외한다.
  {
    const detail = []
    if (params.font_strategy !== 'mixed') {
      const byRole = new Map()
      blocks.filter((b) => b.layout_mode === 'text').forEach((b) => {
        if (!byRole.has(b.role)) byRole.set(b.role, new Set())
        byRole.get(b.role).add(b.font_class)
      })
      byRole.forEach((classes, role) => {
        if (classes.size > 1) {
          detail.push(`role=${role} 블록들 사이에 서로 다른 폰트 클래스(${[...classes].join(', ')})가 섞여 있습니다.`)
        }
      })
    }
    checks.font_consistency_check = { pass: detail.length === 0, detail }
  }

  // 11. orphan_text_check — 워드랩 결과 마지막 줄에 단어 하나만 남아 고립되는 경우
  // (원문이 실제로 여러 단어일 때만 해당 — 원래 한 단어짜리 짧은 텍스트는 제외).
  {
    const detail = []
    blocks.filter((b) => b.layout_mode === 'text' && !b.rotate_deg).forEach((b) => {
      const totalWords = String(b.raw_text || '').trim().split(/\s+/).filter(Boolean).length
      if (totalWords < 3) return
      const renderedLines = String(b.text || '').split(' \\\\ ')
      if (renderedLines.length < 2) return
      const lastLineWords = renderedLines[renderedLines.length - 1].trim().split(/\s+/).filter(Boolean).length
      if (lastLineWords === 1) {
        detail.push(`${b.id} 블록의 마지막 줄에 단어 1개만 남아 고아줄이 발생했습니다.`)
      }
    })
    checks.orphan_text_check = { pass: true, detail } // 정보성 — alignment_consistency_check와 동일하게 경고만
  }

  // 하위 호환: 기존 generation_log/output.json이 issues/warnings 배열을 참조하므로 유지.
  // 실패(issues)는 겹침/제목없음처럼 명백한 결함, 경고(warnings)는 그 외 항목.
  const issues = [...checks.bbox_overlap_check.detail, ...(checks.title_hierarchy_check.detail.some((d) => d.includes('찾을 수 없')) ? ['표지에 제목 블록이 없습니다.'] : [])]
  const warnings = [
    ...checks.block_count_check.detail,
    ...checks.page_boundary_check.detail,
    ...checks.safe_margin_check.detail,
    ...checks.minimum_font_size_check.detail,
    ...checks.minimum_gap_check.detail,
    ...checks.alignment_consistency_check.detail,
    ...checks.title_hierarchy_check.detail.filter((d) => !d.includes('찾을 수 없')),
    ...checks.author_position_check.detail,
    ...checks.aspect_ratio_check.detail,
    ...checks.font_consistency_check.detail,
    ...checks.orphan_text_check.detail,
  ]
  const pass = Object.values(checks).every((c) => c.pass)

  return { pass, checks, issues, warnings, required_fixes: issues }
}

export function DesignReviewAI({ contentAnalysis, params, referencePatterns = [] }) {
  const issues = []
  const revision_direction = []
  let score = 84
  const blocks = Array.isArray(params.blocks) ? params.blocks : []
  const isBlocksMode = blocks.length > 0

  if (contentAnalysis.information_density === 'high' && params.grid_columns < 6) {
    issues.push('정보량 대비 그리드가 성글 수 있습니다.')
    revision_direction.push('컬럼 수와 기준선을 더 촘촘하게 조정')
    score -= 12
  }
  if (contentAnalysis.information_density === 'low' && params.margin_top < 12) {
    issues.push('낮은 정보 밀도에 비해 여백이 좁습니다.')
    revision_direction.push('상하 여백을 넓혀 조용한 인상 강화')
    score -= 10
  }
  if ((contentAnalysis.tone || []).includes('literary')) {
    const hasSerif = isBlocksMode ? blocks.some((b) => b.font_class === 'serif') : String(params.font_family).includes('Batang')
    if (!hasSerif) {
      revision_direction.push('문학적 성격에는 세리프/CJK 명조 계열 검토')
      score -= 4
    }
  }
  if (!referencePatterns.length) {
    issues.push('참고자료 구조 패턴이 연결되지 않았습니다.')
    score -= 8
  }

  const typographyQuality = isBlocksMode
    ? `${blocks.length}개 독립 블록과 최대 ${Math.max(...blocks.map((b) => b.font_size_pt || 0))}pt 타이포그래피 위계가 생성되었습니다.`
    : `${params.title_font_size}pt 제목과 ${params.subtitle_font_size}pt 부제 위계가 생성되었습니다.`

  return {
    pass: score >= 70 && issues.length <= 2,
    score: clamp(score, 0, 100),
    content_match: '책 내용 분석 결과와 판형/여백/타이포그래피 판단이 연결되어 있습니다.',
    layout_quality: params.grid_columns >= 2 ? '여백 안 안전 영역 기준의 컬럼 구성이 확인됩니다.' : '그리드 구성이 약합니다.',
    typography_quality: typographyQuality,
    issues,
    revision_direction,
    needs_regeneration: score < 70,
  }
}
export function buildGenerationLog({ runId, info, contentAnalysis, designDirection, designParameters, referencePatterns, supervisors, autoRevisionCount, fontSelectionError = null, colorAnalysisError = null, blockColorError = null }) {
  return [
    `# Generation Log - ${runId}`,
    '',
    '## 사용자 입력',
    `- title: ${info.title || '-'}`,
    `- subtitle: ${info.subtitle || '-'}`,
    `- intent: ${info.intent || '-'}`,
    `- avoid: ${info.avoid || '-'}`,
    `- reference_style: ${info.reference_style || '-'}`,
    '',
    // 2026-07-21~: selectCoverFonts/selectCoverColors 실패는 표지 생성 자체를 막지 않고
    // 기본값(sans/serif 기본 서체, 흑백)으로 조용히 폴백한다 — 그래서 실패 사유가 서버
    // 콘솔에만 찍히고 서버 재시작과 함께 사라지는 사고가 실측됨(원인 불명인 채로
    // role_font_overrides가 항상 {}였던 사고). 실패 시 여기 남긴다.
    ...(fontSelectionError || colorAnalysisError || blockColorError ? [
      '## ⚠ AI 서체/색상 선택 호출 실패',
      fontSelectionError ? `- selectCoverFonts 실패 (기본 서체로 폴백): ${fontSelectionError}` : '',
      colorAnalysisError ? `- selectCoverColors 실패 (흑백으로 폴백): ${colorAnalysisError}` : '',
      blockColorError ? `- selectBlockColors 실패 (블록별 색상 없이 기본 글자색으로 폴백): ${blockColorError}` : '',
      '',
    ].filter(Boolean) : []),
    '## 책 내용 분석 결과',
    '```json',
    JSON.stringify(contentAnalysis, null, 2),
    '```',
    '',
    '## 참고자료 분석 버전',
    `- ${referencePatterns.version || 'local-reference-knowledge-v1'}`,
    '',
    '## 사용된 구조 패턴',
    '```json',
    JSON.stringify(referencePatterns.items || referencePatterns || [], null, 2),
    '```',
    '',
    '## 디자인 판단',
    `- 판형 결정 이유: ${designDirection.format_reason}`,
    `- 여백/레이아웃 결정 이유: ${designDirection.layout_reason}`,
    `- 그리드 결정 이유: ${designDirection.grid_reason}`,
    `- 타이포그래피 결정 이유: ${designDirection.typography_reason}`,
    '',
    '## 디자인 파라미터',
    '```json',
    JSON.stringify(designParameters, null, 2),
    '```',
    '',
    '## 감독관 AI 결과',
    `- StyleSupervisorAI: ${supervisors.style.pass ? 'pass' : 'fail'}`,
    `- LatexContentSupervisorAI: ${supervisors.latex.pass ? 'pass' : 'fail'}`,
    `- DesignReviewAI: ${supervisors.design.pass ? 'pass' : 'fail'} / score ${supervisors.design.score}`,
    `- BaselineQualitySupervisor(표준 표지 최소 기준): ${supervisors.baseline?.pass ? 'pass' : 'fail'}${supervisors.baseline?.warnings?.length ? ` (경고 ${supervisors.baseline.warnings.length}건)` : ''}`,
    `- auto_revision_count: ${autoRevisionCount}`,
    '',
    '## 최종 성공/실패',
    supervisors.style.pass && supervisors.latex.pass && supervisors.design.pass && (supervisors.baseline?.pass !== false) ? '- success' : '- needs_review',
    '',
  ].join('\n')
}

export function generateCoverPipeline({
  runId,
  info = {},
  referenceKnowledge = {},
  referenceCatalog = [],
  styTemplate,
  texTemplate,
  fontsDir = '.',
  fontsDirAbs = null, // 폰트 사전검증(validateFontFilesExist)용 절대경로. fontsDir는 LaTeX Path=
                       // 지시어에 쓰이는 상대경로(outputs/runId/ 기준)라 fs 존재 확인엔 못 씀.
  aiDesign = null, // 실제 LLM이 책 내용을 읽고 직접 정한 연속값 수치(있으면 버킷 규칙보다 우선)
}) {
  const contentAnalysis = analyzeBookContent(info)
  const nl = contentAnalysisToNl(contentAnalysis, info)
  // 2026-06-30: AI가 blocks[]를 주면(새 자유배치 스키마) resolveBlocksLayout을 쓴다 —
  // "같은 축이면 자동으로 세로 스택" 같은 보정이 없는 새 경로다. blocks가 없으면(스키마
  // 위반이거나 AI 호출 자체가 실패해 규칙 기반 폴백으로 떨어진 경우) 기존 경로를 그대로 쓴다.
  const isBlocksMode = !!(aiDesign && Array.isArray(aiDesign.blocks) && aiDesign.blocks.length > 0)
  const designDirection = aiDesign
    ? {
        design_concept: `AI가 책 내용을 직접 읽고 ${aiDesign.genre || contentAnalysis.content_type} 장르의 실제 편집 데이터를 근거로 ${isBlocksMode ? '독립 텍스트 블록을' : '수치를'} 결정`,
        format_reason: aiDesign.rationale,
        grid_reason: aiDesign.rationale,
        typography_reason: aiDesign.rationale,
        layout_reason: aiDesign.rationale,
        style_summary: isBlocksMode
          ? `genre=${aiDesign.genre} / composition_type=${aiDesign.composition_type} / blocks=${aiDesign.blocks.length}`
          : `genre=${aiDesign.genre} / title_scale=${aiDesign.title_scale} / density_scale=${aiDesign.density_scale}`,
      }
    : createDesignDirection({ contentAnalysis, referenceKnowledge, info })
  const params = isBlocksMode ? resolveBlocksLayout(aiDesign, info)
    : aiDesign ? resolveParamsFromIntent(aiDesign, info) : resolveParams(nl)
  const referenceMatches = matchReferences(referenceCatalog, {
    moodKeys: params._derived?.moodKeys,
    fontClass: params._derived?.fontClass,
    density: params._derived?.density,
    gridStrict: params._derived?.gridStrict,
    whitespace: params._derived?.whitespace,
    composition: params._derived?.composition,
  }, 5)
  params.fonts_dir = fontsDir
  // 폰트 사전검증(2026-07-21~) — LaTeX을 만들기 전에 실제로 선택된 폰트 파일이 디스크에
  // 있는지 확인한다. 실패하면 여기서 즉시 throw해 buildRun/파일 쓰기까지 가지 않는다.
  if (fontsDirAbs) validateFontFilesExist(params, fontsDirAbs)
  // 글리프 커버리지 사전검증(2026-07-23~) — 파일은 있어도 그 서체가 실제 텍스트의 일부
  // 글자를 지원 안 하면 빈 칸으로 렌더링된다(실측: sharp-point 260자 한글 서체에 10글자
  // 제목을 배정해 8글자가 빈 칸으로 사라짐). 파일 존재 검증과 별개로 반드시 필요하다.
  if (fontsDirAbs) validateGlyphCoverage(params, fontsDirAbs)
  const designParameters = isBlocksMode ? toDesignParametersBlocks(params, designDirection) : toDesignParameters(params, designDirection)
  const built = buildRun({ runId, info, nl, params, styTemplate, texTemplate })

  const style = StyleSupervisorAI({ params, styleCode: built.files['cover_style.sty'] })
  const latex = LatexContentSupervisorAI({ info, texCode: built.files['cover.tex'], params })
  const design = DesignReviewAI({ contentAnalysis, params, referencePatterns: referenceMatches })
  const baseline = BaselineQualitySupervisor({ params })
  const supervisors = { style, latex, design, baseline }
  const autoRevisionCount = 0
  const generationLog = buildGenerationLog({
    runId,
    info,
    contentAnalysis,
    designDirection,
    designParameters,
    referencePatterns: { version: referenceKnowledge.version, items: referenceMatches },
    supervisors,
    autoRevisionCount,
    fontSelectionError: aiDesign?._fontSelectionError || null,
    colorAnalysisError: aiDesign?._colorAnalysisError || null,
    blockColorError: aiDesign?._blockColorError || null,
  })

  const files = {
    'cover.tex': built.files['cover.tex'],
    'cover_style.sty': built.files['cover_style.sty'],
    'cover_content.txt': built.files['cover_content.txt'],
    'design_parameters.json': JSON.stringify(designParameters, null, 2),
    'content_analysis.json': JSON.stringify(contentAnalysis, null, 2),
    'design_review.json': JSON.stringify(design, null, 2),
    'style_supervisor_report.json': JSON.stringify(style, null, 2),
    'latex_supervisor_report.json': JSON.stringify(latex, null, 2),
    'baseline_quality_report.json': JSON.stringify(baseline, null, 2),
    'reference_patterns_used.json': JSON.stringify(referenceMatches, null, 2),
    'generation_log.md': generationLog,
    'input.json': JSON.stringify({ run_id: runId, info }, null, 2),
    'output.json': JSON.stringify({ run_id: runId, nl, params, designDirection }, null, 2),
  }

  return {
    runId,
    info,
    nl,
    params,
    contentAnalysis,
    designDirection,
    designParameters,
    referenceMatches,
    supervisors,
    autoRevisionCount,
    files,
  }
}

export default generateCoverPipeline

