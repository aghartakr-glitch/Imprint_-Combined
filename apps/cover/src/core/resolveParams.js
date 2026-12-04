// =====================================================================
// Imprint(Cover) — 자연어/카테고리 입력 → 내부 수치 파라미터 산출
// 결정론적 룰 기반 변환(오프라인, 테스트 가능). LLM 추론은 이후 단계.
//
// resolveParams(inputs) → { page_size, width_mm, height_mm, margin_*,
//   grid_columns, baseline_grid, *_position_x/y, *_font_size,
//   *_line_height, letter_spacing, text_align, font_family, style_keywords,
//   _derived: { ...해석 근거 } }
// =====================================================================

import {
  BOOK_TYPES, FORMAT_SENSE, FORMAT_TO_PAGESIZE, DENSITY, MOOD,
  TITLE_TREATMENT, LAYOUT_DIRECTION, FONT_FAMILY, REFERENCE_HINTS, PANTONE_COLORS,
} from './mappings.js'
import { buildColumnGrid, columnsToBox, snapXToColumn, snapWidthToSpan, snapYToBaseline, buildRowGrid, rowsToBox } from './grid.js'
import { latexEscape, buildTitleCharEffect, wrapByWordLines } from './generate.js'
import { FONT_CHOICES_EN, FONT_CHOICES_KR, FONT_REGISTRY } from './fontRegistry.js'
import { pickBestColorSet } from './colorPaletteRegistry.js'

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const round1 = (v) => Math.round(v * 10) / 10
const PT_PER_MM = 1 / 0.3528

// 분위기 델타들의 평균
function averageMoods(moodKeys) {
  const validKeys = moodKeys.filter((key) => MOOD[key])
  if (!validKeys.length) return { ...MOOD['중립적인'] }
  const acc = { typoScale: 0, marginScale: 0, weight: 0, whitespace: 0, gridStrict: 0, tracking: 0, contrast: 0, tension: 0 }
  for (const key of validKeys) {
    for (const field of Object.keys(acc)) {
      acc[field] += MOOD[key][field]
    }
  }
  for (const field of Object.keys(acc)) acc[field] /= validKeys.length
  return acc
}

// 제목 처리(복수 선택) 병합
function mergeTitleTreatment(keys) {
  const out = { titleScale: 1, yRule: null, align: null, fill: false, float: false, subEqual: false }
  for (const key of keys) {
    const treatment = TITLE_TREATMENT[key]
    if (!treatment) continue
    if (treatment.titleScale != null) out.titleScale *= treatment.titleScale
    if (treatment.yRule) out.yRule = treatment.yRule
    if (treatment.align) out.align = treatment.align
    if (treatment.fill) out.fill = true
    if (treatment.float) out.float = true
    if (treatment.subEqual) out.subEqual = true
  }
  return out
}

// custom 블록의 role 보정(2026-07-20~) — 실측 사고(run_20260720_174237/174419): AI가
// 제목/저자 등을 여러 content_source: 'custom' 조각으로 쪼개 보내면, role이 content_source를
// 그대로 따를 경우 이 조각들이 'custom'으로 남아 role_font_overrides가 적용 안 된다.
// 블록의 실제 텍스트가 info.title/subtitle/author/publisher와 겹치면 그 역할로 인식한다.
const RECONCILABLE_ROLES = ['title', 'subtitle', 'author', 'publisher']
// 장식용 문장부호(괄호/따옴표) 제거 후 비교용 — 2026-07-24~: 실측 사고. AI가 스타일링을
// 위해 제목 조각을 "(OTHER)"처럼 괄호로 감싸면, 원문 info.title("OTHER / SIGNALS")과
// 정확한 substring 비교가 괄호 문자 때문에 실패해 role이 'custom'으로 남고, 그 결과
// validateTitleCompleteness의 title 전용 스캔에서 그 조각이 통째로 빠져 "OTHER"가
// 누락된 것처럼 오탐 차단되는 사고가 반복 재현됨(같은 제목으로 2회 연속 실패).
const stripDecoration = (s) => s.replace(/[()[\]{}'"“”‘’]/g, '').trim()
function reconcileCustomBlockRole(b, rawText, info) {
  if (b.content_source !== 'custom') return b.content_source
  const text = String(rawText || '').trim()
  if (!text) return b.content_source
  const normalizedText = stripDecoration(text)
  for (const role of RECONCILABLE_ROLES) {
    const infoValue = String(info?.[role] || '').trim()
    if (!infoValue) continue
    if (text === infoValue || infoValue.includes(text) || text.includes(infoValue)) return role
    const normalizedInfo = stripDecoration(infoValue)
    if (normalizedText && (normalizedText === normalizedInfo || normalizedInfo.includes(normalizedText) || normalizedText.includes(normalizedInfo))) return role
  }
  return b.content_source
}

// 서체 패밀리 개수 자동 교정(2026-07-20~) — 지시문 1.1절 "표지 하나에 최대 2개 패밀리"
// 규칙을 코드에서 강제한다. 한글/영문을 독립적으로 센다(제목의 한글 서체와 영문 서체는
// 이미 스크립트가 달라 별개 판단 대상). 제목(title)은 항상 그대로 두고, 위반 시
// 부제/저자/출판사만 그 중 가장 많이 겹치는 font_id 하나로 통일한다(동률이면 먼저
// 나열된 역할 — subtitle > author > publisher 순 — 의 값을 우선).
const OVERRIDE_ROLE_ORDER = ['title', 'subtitle', 'author', 'publisher']
const OVERRIDE_SECONDARY_ROLES = ['subtitle', 'author', 'publisher']
export function enforceFontFamilyLimit(roleFontOverrides) {
  const result = {}
  for (const role of OVERRIDE_ROLE_ORDER) {
    if (roleFontOverrides[role]) result[role] = { ...roleFontOverrides[role] }
  }
  for (const script of ['kr', 'en']) {
    const ids = OVERRIDE_ROLE_ORDER.map((role) => result[role]?.[script]?.font_id).filter(Boolean)
    const uniqueIds = [...new Set(ids)]
    if (uniqueIds.length <= 2) continue
    const otherIds = OVERRIDE_SECONDARY_ROLES.map((role) => result[role]?.[script]?.font_id).filter(Boolean)
    const counts = {}
    for (const id of otherIds) counts[id] = (counts[id] || 0) + 1
    let secondaryId = otherIds[0]
    let bestCount = 0
    for (const id of otherIds) {
      if (counts[id] > bestCount) { bestCount = counts[id]; secondaryId = id }
    }
    const secondaryEntry = secondaryId ? FONT_REGISTRY[secondaryId] : null
    for (const role of OVERRIDE_SECONDARY_ROLES) {
      if (!result[role]) result[role] = {}
      result[role][script] = secondaryEntry
    }
  }
  for (const role of OVERRIDE_ROLE_ORDER) {
    if (result[role] && !result[role].kr && !result[role].en) delete result[role]
  }
  return result
}

// 제목 완전성 검증(2026-07-21~) — AI가 제목을 여러 블록으로 쪼갤 때 어절 하나를 통째로
// 빠뜨리는 사고가 실측됨(예: "다시 쓰는 물건들의 수명" → "물건들의"+"수명"만 생성, "다시
// 쓰는"이 사라짐). role=title 블록들의 raw_text를 전부 합쳐 원본 제목의 모든 글자(공백
// 제외)가 그 안에 있는지 문자 단위(멀티셋)로 검사한다 — 블록 배열 순서는 실제 시각적
// 읽기 순서와 다를 수 있어(좌표가 순서를 결정) 순서는 보지 않고 "글자가 하나도 안
// 빠졌는가"만 확인한다. 실패하면 컴파일 진행 없이 즉시 에러를 던진다(추가 LLM 재호출 없음
// — 사용자가 크레딧 낭비를 명시적으로 지적함).
export function validateTitleCompleteness(title, blocks) {
  const titleChars = String(title || '').replace(/\s+/g, '')
  if (!titleChars) return // 제목이 비어있으면(테스트/편집 중) 검사 생략
  const titleBlocks = (blocks || []).filter((b) => b.role === 'title')
  const combinedText = titleBlocks.map((b) => String(b.raw_text ?? b.text ?? '')).join('')
  const combinedChars = combinedText.replace(/\s+/g, '')

  const need = new Map()
  for (const ch of titleChars) need.set(ch, (need.get(ch) || 0) + 1)
  const have = new Map()
  for (const ch of combinedChars) have.set(ch, (have.get(ch) || 0) + 1)

  const missing = []
  for (const [ch, count] of need) {
    if ((have.get(ch) || 0) < count) missing.push(ch)
  }
  if (missing.length) {
    // 2026-07-24~: 진단 강화 — "TENDER MACHINES & SMALL ERRORS" 같은 제목에서 같은 실패가
    // 반복 재현됐는데, 실패 시점엔 output.json이 아직 저장되지 않아(검증에서 막혀 조기
    // 종료) 어느 블록이 누락분을 담고 있는지(혹은 아예 없는지) 알 방법이 없었다. role !=
    // 'title'인 다른 블록 중 누락된 글자를 상당수 담고 있는 블록이 있으면 에러 메시지에
    // 바로 노출해, 다음 재현 때는 output.json 없이도 원인(AI가 role을 잘못 붙였는지,
    // 아니면 정말 통째로 안 만들었는지)을 즉시 알 수 있게 한다.
    const missingSet = new Set(missing)
    const suspects = (blocks || [])
      .filter((b) => b.role !== 'title')
      .map((b) => {
        const text = String(b.raw_text ?? b.text ?? '')
        const hitCount = [...text].filter((ch) => missingSet.has(ch)).length
        return { b, text, hitCount }
      })
      .filter((s) => s.hitCount >= Math.max(2, Math.ceil(missing.length * 0.5)))
      .sort((a, c) => c.hitCount - a.hitCount)
    const suspectNote = suspects.length
      ? `\n다른 역할에 잘못 들어있을 가능성: ${suspects.map((s) => `role="${s.b.role}" id="${s.b.id}" text="${s.text}"`).join(' / ')}`
      : '\n다른 블록에서도 해당 글자를 찾지 못함 — AI가 이 부분을 아예 생성하지 않았을 가능성이 높음.'
    throw new Error(
      `TITLE_INCOMPLETE: 생성된 title 블록에 원본 제목의 글자가 누락되었습니다.\n` +
      `원본 제목: "${title}"\n` +
      `생성된 title 블록: ${titleBlocks.map((b) => `"${b.raw_text ?? b.text ?? ''}"`).join(', ') || '(없음)'}\n` +
      `누락된 글자: ${missing.join(', ')}` +
      suspectNote,
    )
  }
}

// 한글+영문 혼합 단일 블록 검증/수정(2026-07-21~) — author/title/subtitle/publisher처럼
// "한 블록 = 한 스크립트"가 원칙인 역할에서 AI가 "박지안 Jian Park"처럼 두 스크립트를
// 한 블록에 섞어 넣는 사고가 실측됨(그것도 모자라 영문만 담은 형제 블록과 내용이
// 중복됨). 추가 LLM 호출 없이 결정론적으로: 같은 role의 다른 블록이 이 블록에 섞여있는
// 이질적 스크립트 부분과 텍스트가 겹치면(하위 문자열) 그 부분을 잘라낸다.
const HANGUL_RE = /[가-힣]/
const LATIN_RE = /[A-Za-z]/
function scriptOf(text) {
  const hasHangul = HANGUL_RE.test(text)
  const hasLatin = LATIN_RE.test(text)
  if (hasHangul && hasLatin) return 'mixed'
  if (hasHangul) return 'kr'
  if (hasLatin) return 'en'
  return 'neutral' // 숫자/기호만 있는 블록(예: "No.04") — 스크립트 검사 대상 아님
}
const SCRIPT_SENSITIVE_ROLES = new Set(['title', 'subtitle', 'author', 'publisher'])
// 각 블록에 최종 script('kr'/'en'/'neutral'/'mixed')를 태그로 붙인다. generate.js의
// buildOneBlockLatex가 이 값을 보고 TitleOverrideKRFontSet처럼 스크립트 전용 명령을
// 직접 고를 수 있다(요청서 4번: role+script 기반 폰트 선택) — xeCJK의 암묵적 자동
// 라우팅에만 기대지 않고 어떤 face가 실제로 쓰였는지 명시적으로 결정한다.
export function fixMixedScriptBlocks(blocks) {
  const list = blocks || []
  return list.map((b) => {
    const rawText = String(b.raw_text ?? b.text ?? '')
    if (!SCRIPT_SENSITIVE_ROLES.has(b.role)) return { ...b, script: scriptOf(rawText) }
    if (scriptOf(rawText) !== 'mixed') return { ...b, script: scriptOf(rawText) }

    // 같은 role의 다른 블록 중 "순수한 반대 스크립트" 블록을 찾아, 그 텍스트가 이 블록
    // 안에 부분 문자열로 포함돼 있으면 잘라낸다(트림 후 앞/뒤 어느 쪽이든).
    const siblings = list.filter((o) => o !== b && o.role === b.role)
    let cleaned = rawText
    for (const sib of siblings) {
      const sibText = String(sib.raw_text ?? sib.text ?? '').trim()
      const sibScript = scriptOf(sibText)
      if ((sibScript === 'kr' || sibScript === 'en') && sibText && cleaned.includes(sibText)) {
        cleaned = cleaned.replace(sibText, '').trim()
      }
    }
    if (cleaned === rawText || !cleaned || scriptOf(cleaned) === 'mixed') {
      // 결정론적으로 안전하게 분리할 수 없으면(겹치는 형제 블록이 없거나, 잘라내도
      // 여전히 혼합) 원본을 그대로 둔다 — 잘못된 추측으로 텍스트를 망가뜨리지 않는다.
      // script는 'mixed'로 남겨 generate.js가 결합 FontSet(EN+KR 둘 다 로드)으로 폴백하게 한다.
      return { ...b, script: 'mixed' }
    }
    return { ...b, raw_text: cleaned, text: cleaned, script: scriptOf(cleaned) }
  })
}

// 배경색/글자색 명도 대비 검증 + 보정(2026-07-20~) — WCAG 상대 휘도 공식으로 대비비를
// 계산해 4.5:1 미만이면 글자색의 밝기(HSL L)만 배경과 멀어지는 방향으로 5%씩 밀어
// 올리거나 내린다. 색조(H)/채도(S)는 유지하고 배경색은 건드리지 않는다 — "같은 색을
// 조금 더 밝게/어둡게 조정해서 살린다"는 지시를 그대로 반영. 새 3번째 색을 만들지 않는다.

// 레이아웃 방향(복수 선택) 병합
function mergeLayout(keys) {
  const out = { align: null, cluster: null, composition: null, gridStrict: null, gridColumns: null, whitespace: null }
  for (const key of keys) {
    const layout = LAYOUT_DIRECTION[key]
    if (!layout) continue
    for (const field of Object.keys(out)) {
      if (layout[field] != null) out[field] = layout[field]
    }
  }
  return out
}

// 참고 스타일 자유 입력 → 분위기/서체 보정 플래그
function parseReference(text) {
  const extraMoods = []
  let font = null
  let titleHint = null
  if (text) {
    for (const rule of REFERENCE_HINTS) {
      if (rule.match.some((m) => text.includes(m))) {
        if (rule.mood) extraMoods.push(...rule.mood)
        if (rule.font) font = rule.font
        if (rule.title) titleHint = rule.title
      }
    }
  }
  return { extraMoods, font, titleHint }
}

export function resolveParams(inputs = {}) {
  const {
    book_type = '기타',
    genre_nl = '',
    format_sense = '',
    moods = [],
    title_treatments = [],
    layout_directions = [],
    density = '',
    reference_style = '',
    free_texts = [],
    paper_color = 'PANTONE White',          // 흰색 — 기본 종이색(현재 선택 UI 없음, 고정)
    text_color_hex: text_color_hex_input = '#323232', // 기본 글자색(현재 선택 UI 없음, 고정)
  } = inputs

  const bt = BOOK_TYPES[book_type] || BOOK_TYPES['기타']
  // 자유 입력(참고 스타일 + 장르 + 각 "기타" 텍스트)을 키워드로 해석해 분위기/서체 보정
  const ref = parseReference([reference_style, genre_nl, ...(free_texts || [])].filter(Boolean).join(' '))

  // ── 분위기/밀도/판형: 사용자 선택 우선, 없으면 책 종류 기본값 ──────
  // (드롭다운의 "기타: ..." 같은 비표준 값은 무시하고 기본값으로 graceful fallback)
  const knownMoods = (moods || []).filter((key) => MOOD[key])
  const moodKeys = (knownMoods.length ? knownMoods : bt.mood).concat(ref.extraMoods)
  const moodDeltas = averageMoods(moodKeys)
  const densityKey = DENSITY[density] ? density : bt.density
  const densityConfig = DENSITY[densityKey] || DENSITY['보통']
  const formatKey = FORMAT_SENSE[format_sense] ? format_sense : bt.format
  const formatSpec = FORMAT_SENSE[formatKey] || FORMAT_SENSE['중간 크기 책']

  const titleTreatment = mergeTitleTreatment(title_treatments.length ? title_treatments : [])
  if (ref.titleHint && !title_treatments.length) Object.assign(titleTreatment, mergeTitleTreatment([ref.titleHint]))
  const layoutConfig = mergeLayout(layout_directions)

  // ── 판형 ─────────────────────────────────────────────────────────
  const pageWidth = formatSpec.w
  const pageHeight = formatSpec.h
  const page_size = FORMAT_TO_PAGESIZE[formatKey] || `${pageWidth}×${pageHeight}`

  // ── 여백 ─────────────────────────────────────────────────────────
  const whitespace = layoutConfig.whitespace != null ? layoutConfig.whitespace : moodDeltas.whitespace
  const marginScale = formatSpec.marginScale * densityConfig.marginScale * moodDeltas.marginScale * (0.7 + whitespace * 0.6)
  const baseMargin = Math.min(pageWidth, pageHeight) * 0.085 * marginScale
  const margin_top = round1(clamp(baseMargin, 8, 60))
  const margin_bottom = round1(clamp(baseMargin * 1.15, 8, 70))
  const margin_left = round1(clamp(baseMargin, 8, 55))
  const margin_right = round1(clamp(baseMargin, 8, 55))

  const contentLeft = margin_left
  const contentRight = pageWidth - margin_right
  const contentTop = margin_top
  const contentBottom = pageHeight - margin_bottom
  const contentW = contentRight - contentLeft

  // ── 그리드 ───────────────────────────────────────────────────────
  const gridByDensity = { low: 4, mid: 6, high: 9 }[formatSpec.gridDensity] || 6
  const grid_columns = clamp(Math.round(layoutConfig.gridColumns != null ? layoutConfig.gridColumns : gridByDensity), 2, 12)
  const rowsByDensity = { low: 2, mid: 3, high: 4 }[formatSpec.gridDensity] || 3
  const grid_rows = clamp(rowsByDensity, 1, 10)
  const baseline_grid = Math.round(clamp(12 * densityConfig.leadingScale, 9, 18))  // 정수 그리드

  // ── 정렬 ─────────────────────────────────────────────────────────
  const text_align = titleTreatment.align || layoutConfig.align || (moodKeys.includes('고전적인') ? 'center' : 'left')

  // ── 타이포 크기(pt) ──────────────────────────────────────────────
  const titleBaseByWidth = pageWidth * 0.30           // A5(148) ≈ 44pt 기준
  let title_font_size = titleBaseByWidth * titleTreatment.titleScale * densityConfig.sizeScale * moodDeltas.typoScale
  if (titleTreatment.fill) title_font_size = Math.max(title_font_size, contentW * PT_PER_MM * 0.55)
  title_font_size = round1(clamp(title_font_size, 14, 160))

  const subtitle_font_size = round1(clamp(
    titleTreatment.subEqual ? title_font_size * 0.85 : title_font_size * 0.40, 9, title_font_size * 0.9))
  const author_font_size = round1(clamp(title_font_size * 0.26, 9, 22))

  const title_line_height = round1(title_font_size * (1.04 + (densityConfig.leadingScale - 1) * 0.5))
  const subtitle_line_height = round1(subtitle_font_size * 1.25)

  // ── 자간 ─────────────────────────────────────────────────────────
  // -10 이하에서는 한글 폰트의 어절 공백이 렌더링상 0으로 붕괴되는 결함이 실측되어 안전 범위로 제한
  const letter_spacing = Math.round(clamp(moodDeltas.tracking, -10, 20))

  // ── 위치(mm) ─────────────────────────────────────────────────────
  // 제목 수직 위치: title_treatment yRule > layout cluster > 기본(상단 1/3)
  const yRule = titleTreatment.yRule || (layoutConfig.cluster === 'bottom' ? 'bottom' : layoutConfig.cluster === 'top' ? 'top' : 'top')
  const titleH = title_font_size * PT_PER_MM * 0.001 + title_font_size * 0.3528  // 대략 1행 높이(mm)
  let title_position_y
  if (yRule === 'center') title_position_y = round1(pageHeight * 0.42)
  else if (yRule === 'bottom') title_position_y = round1(contentBottom - titleH * 2.4)
  else title_position_y = round1(contentTop + Math.min(contentBottom - contentTop, pageHeight * 0.10))

  // 띄움(float): 여백 안으로 살짝 들여쓰기
  const xInset = titleTreatment.float ? contentW * 0.12 : 0
  let title_position_x = round1(contentLeft + xInset)

  const gap1 = title_line_height * 0.3528 * 1.1
  let subtitle_position_x = round1(contentLeft + xInset)
  let subtitle_position_y = round1(clamp(title_position_y + Math.max(gap1, titleH * 1.3), contentTop, contentBottom - 10))

  // 저자: 아래쪽에 모으기가 아니면 하단 고정, 맞으면 부제 바로 아래
  let author_position_x = round1(contentLeft + xInset)
  let author_position_y = layoutConfig.cluster === 'top'
    ? round1(subtitle_position_y + 12)
    : round1(contentBottom - author_font_size * 0.3528 * 1.5)

  // ── 모듈러 컬럼 그리드 스냅 ──────────────────────────────────────────
  // 연속 좌표/폭을 grid_columns 개의 컬럼 격자에 맞춰 스냅(블록 단위 배치).
  // y 좌표는 baseline_grid 배수에 스냅 — 베이스라인 정렬.
  const grid = buildColumnGrid({ contentLeft, contentWidth: contentW, columns: grid_columns })
  const fullSpan = titleTreatment.fill ? grid.columns : Math.max(1, Math.round(grid.columns * 0.82))
  const subAuthorSpan = Math.max(1, Math.round(grid.columns * 0.6))

  const titleColStart = snapXToColumn(grid, title_position_x)
  const titleBox = columnsToBox(grid, titleColStart, snapWidthToSpan(grid, fullSpan * grid.colWidth))
  title_position_x = titleBox.x
  const title_block_width = titleBox.width

  const subColStart = snapXToColumn(grid, subtitle_position_x)
  const subBox = columnsToBox(grid, subColStart, snapWidthToSpan(grid, subAuthorSpan * grid.colWidth))
  subtitle_position_x = subBox.x
  const subtitle_block_width = subBox.width

  const authColStart = snapXToColumn(grid, author_position_x)
  const authBox = columnsToBox(grid, authColStart, snapWidthToSpan(grid, subAuthorSpan * grid.colWidth))
  author_position_x = authBox.x
  const author_block_width = authBox.width

  title_position_y = snapYToBaseline(title_position_y, baseline_grid)
  subtitle_position_y = snapYToBaseline(subtitle_position_y, baseline_grid)
  author_position_y = snapYToBaseline(author_position_y, baseline_grid)

  // ── 서체 ─────────────────────────────────────────────────────────
  const fontClass = ref.font || bt.font || 'sans'
  const fontPick = FONT_FAMILY[fontClass] || FONT_FAMILY.sans
  const font_family_kr = fontPick.kr
  const font_family_en = fontPick.en
  const font_family = `${fontPick.kr} / ${fontPick.en}`
  const font_file_kr = fontPick.krFile
  const font_file_kr_bold = fontPick.krBold
  const font_file_kr_ext = fontPick.krExt
  const font_file_en = fontPick.enFile
  const font_file_en_bold = fontPick.enBold
  const font_file_en_ext = fontPick.enExt

  // ── 스타일 키워드(기록용) ────────────────────────────────────────
  const style_keywords = [...new Set([...(knownMoods.length ? knownMoods : bt.mood), ...ref.extraMoods])].join(', ')

  // ── 색 ───────────────────────────────────────────────────────────
  // 종이색은 팬톤에서 선택(현재는 선택 UI 없이 아이보리로 고정).
  // 글자색은 고정 hex(323232) — 선택 UI는 추후 필요해지면 추가.
  const paper_color_pantone = PANTONE_COLORS[paper_color] ? paper_color : 'PANTONE White'
  const paper_color_hex = PANTONE_COLORS[paper_color_pantone]
  const text_color_hex = text_color_hex_input

  return {
    page_size, width_mm: pageWidth, height_mm: pageHeight,
    margin_top, margin_bottom, margin_left, margin_right,
    grid_columns, grid_rows, baseline_grid,
    title_position_x, title_position_y,
    subtitle_position_x, subtitle_position_y,
    author_position_x, author_position_y,
    title_block_width, subtitle_block_width, author_block_width,
    title_font_size, subtitle_font_size, author_font_size,
    title_line_height, subtitle_line_height,
    letter_spacing, text_align, font_family, font_family_kr, font_family_en, style_keywords,
    font_file_kr, font_file_kr_bold, font_file_kr_ext,
    font_file_en, font_file_en_bold, font_file_en_ext,
    paper_color_pantone, paper_color_hex, text_color_hex, author_color_hex: '#5C5C5C',
    _derived: {
      moodKeys, density: densityKey, format_sense: formatKey,
      whitespace: round1(whitespace), marginScale: round1(marginScale),
      titleScale: round1(titleTreatment.titleScale), yRule, fontClass,
      metadata: densityConfig.metadata, gridStrict: round1(layoutConfig.gridStrict != null ? layoutConfig.gridStrict : moodDeltas.gridStrict),
      title_weight: Math.round(moodDeltas.weight), contrast: round1(moodDeltas.contrast), tension: round1(moodDeltas.tension),
      composition: layoutConfig.composition || (moodKeys.includes('실험적인') ? 'asymmetric' : null),
      grid: { columns: grid.columns, gutter_mm: grid.gutter, col_width_mm: grid.colWidth, col_starts_mm: grid.starts,
        title_col_start: titleColStart, title_col_span: titleBox.colSpan,
        sub_col_start: subColStart, sub_col_span: subBox.colSpan,
        author_col_start: authColStart, author_col_span: authBox.colSpan },
    },
  }
}

// =====================================================================
// resolveParamsFromIntent — AI(타이포그래피 디자이너 역할)가 책 내용을 읽고
// 직접 결정한 "연속값" 구조적 의도를 받아, 동일한 그리드/스냅 기하학을 적용해
// 최종 표지 파라미터를 산출한다. 드롭다운 버킷(분위기/밀도 평균)을 거치지 않고
// AI가 고른 값이 그대로 판형·여백·그리드·타이포에 반영된다.
//
// intent = { width_mm, height_mm, margin_top, margin_bottom, margin_left, margin_right,
//   grid_columns, baseline_grid, font_class('serif'|'sans'), text_align,
//   title_scale, title_zone('top'|'center'|'bottom'), letter_spacing,
//   density_scale(0.6~1.3, 타이포 크기 비율) }
// =====================================================================
export function resolveParamsFromIntent(intent = {}, info = {}) {
  const W = clamp(Number(intent.width_mm) || 148, 80, 320)
  const H = clamp(Number(intent.height_mm) || 210, 100, 420)
  const page_size = `${W}×${H}`

  const margin_top = round1(clamp(Number(intent.margin_top) || 16, 6, 90))
  const margin_bottom = round1(clamp(Number(intent.margin_bottom) || 18, 6, 90))
  const margin_left = round1(clamp(Number(intent.margin_left) || 16, 6, 60))
  const margin_right = round1(clamp(Number(intent.margin_right) || 16, 6, 60))

  const contentLeft = margin_left
  const contentRight = W - margin_right
  const contentTop = margin_top
  const contentBottom = H - margin_bottom
  const contentW = contentRight - contentLeft

  const grid_columns = clamp(Math.round(Number(intent.grid_columns) || 6), 1, 17)
  // grid_rows: 표지를 가로지르는 굵은 구조적 행 모듈(열×행). baseline_grid(타이포 행간 단위)와는
  // 별개로, "이 책은 3행 구조" 같은 굵은 분할을 미리보기 그리드와 AI 프롬프트 어휘로 쓴다.
  const grid_rows = clamp(Math.round(Number(intent.grid_rows) || 3), 1, 10)
  const baseline_grid = Math.round(clamp(Number(intent.baseline_grid) || 13, 8, 24))

  const text_align = ['left', 'center', 'right'].includes(intent.text_align) ? intent.text_align : 'left'
  // 예전엔 \CoverAlign 하나로 모든 요소가 같은 정렬(보통 left)만 썼다 — 제목은 왼쪽,
  // 저자는 오른쪽처럼 요소마다 다른 정렬을 섞어 쓸 수가 없었다. 요소별로 따로 받는다.
  const ALIGN_VALUES = ['left', 'center', 'right']
  const subtitle_text_align = ALIGN_VALUES.includes(intent.subtitle_text_align) ? intent.subtitle_text_align : text_align
  // 저자/출판사는 같은 하단 줄에 나란히 배치되므로 정렬도 하나로 같이 받는다(API 스키마
  // 복잡도를 줄이려고 author_text_align/publisher_text_align 둘을 하나로 합침).
  const bottom_row_text_align = ALIGN_VALUES.includes(intent.bottom_row_text_align) ? intent.bottom_row_text_align : text_align
  const author_text_align = bottom_row_text_align
  const summary_text_align = text_align
  const keywords_text_align = text_align
  const publisher_text_align = bottom_row_text_align
  // 글자 굵기도 요소별로 — 예전엔 전부 기본(regular) 굵기 고정이었다(굵게 할 방법 자체가
  // 템플릿에 없었음). 폰트 패밀리 선언에 BoldFont는 이미 있으니 \bfseries만 켜면 된다.
  // author/publisher_bold는 스키마 복잡도를 줄이려고 뺐다(항상 false).
  const title_bold = intent.title_bold === true
  const subtitle_bold = intent.subtitle_bold === true
  const author_bold = false
  const summary_bold = false
  const keywords_bold = false
  const publisher_bold = false
  const titleScale = clamp(Number(intent.title_scale) || 1, 0.4, 2.2)
  const densityScale = clamp(Number(intent.density_scale) || 1, 0.6, 1.4)

  // 제목 블록의 실제 폭(titleBox)은 글자 크기와 무관하게 grid_columns/title_span_columns/
  // contentW로만 결정된다 — 폰트 크기를 정하기 전에 먼저 폭을 알아야 "폭에 맞는 크기"를 고를 수 있다.
  const title_span_columns = clamp(Number(intent.title_span_columns) || grid_columns, 1, grid_columns)
  const title_align_left = clamp(Number(intent.title_align_left) || 0, 0, contentW * 0.8)
  const subtitle_span_columns = clamp(Number(intent.subtitle_span_columns) || Math.max(1, Math.round(grid_columns * 0.6)), 1, grid_columns)
  const subtitle_align_left = clamp(Number(intent.subtitle_align_left) || 0, 0, contentW * 0.8)
  const author_span_columns = clamp(Number(intent.author_span_columns) || Math.max(1, Math.round(grid_columns * 0.6)), 1, grid_columns)
  const author_align_left = clamp(Number(intent.author_align_left) || 0, 0, contentW * 0.8)

  // === 칸 폭/스팬은 grid_columns 기준 그리드로 계산하지만, x 위치는 그 그리드 선에
  // 강제로 스냅하지 않는다 ===
  // 한 번 시도했던 "위치도 그리드 선에 스냅"은 grid_columns가 작을 때(특히 1열 —
  // 실측 표지에 실제로 흔한 미니멀 단행 구조) 스냅할 수 있는 자리가 margin_left
  // 단 하나뿐이라, AI가 실측 데이터로 계산한 3.8mm 같은 미세한 들여쓰기가 전부 0으로
  // 뭉개졌다. 더 곱게 나눈 보조 그리드(12분할)로도 마찬가지였다 — 1열 구조에서
  // "약간 들여쓴 정도"는 칸 경계선이 아니라 타이포그래피적 들여쓰기 결정이라
  // 애초에 그리드 선 스냅의 대상이 아니다. 그래서 위치는 AI가 실측 좌표로 계산한
  // mm 값을 그대로 쓰고, 그리드는 너비/스팬 구조에만 적용한다.
  const grid = buildColumnGrid({ contentLeft, contentWidth: contentW, columns: grid_columns })

  const titleBox = columnsToBox(grid, 0, snapWidthToSpan(grid, title_span_columns * grid.colWidth))
  const subBox = columnsToBox(grid, 0, snapWidthToSpan(grid, subtitle_span_columns * grid.colWidth))
  const authBox = columnsToBox(grid, 0, snapWidthToSpan(grid, author_span_columns * grid.colWidth))

  const title_position_x = round1(contentLeft + title_align_left)
  const subtitle_position_x = round1(contentLeft + subtitle_align_left)
  const author_position_x = round1(contentLeft + author_align_left)

  const titleBaseByWidth = W * 0.30
  let title_font_size = round1(clamp(titleBaseByWidth * titleScale * densityScale, 12, 180))

  // 타이포 규칙(한 줄에 최소 두 어절)을 강제로 지키게 자동 축소하던 부분은 풀었다 —
  // 제목이 큰 글자로 한 단어씩 쪼개져 쌓이는 실험적/해체적 타이포그래피도 의도된 선택일
  // 수 있다. 다만 "어절 하나당 한 줄"과 "어절 하나가 칸보다 커서 그 어절 자체가 음절
  // 단위로 쪼개지는 것"은 다르다 — 후자는 wrapByWord()가 아니라 LaTeX(xeCJK)이 줄
  // 끝에서 강제로 또 끊어서 "다이나믹"이 "다이나"/"믹"으로 갈라지는, 이전에 고쳤던
  // 그 사고 그대로다. 그래서 최소 보장 글자 수는 "가장 긴 어절의 글자 수"로 잡는다 —
  // 그보다 작게 잡을 이유가 없고(어차피 그 어절은 한 줄을 통째로 차지해야 하니), 그
  // 이상 작아지면 그 어절 자체가 줄 안에 못 들어가 음절이 쪼개진다.
  const titleWordsForFit = latexEscape(String(info.title || '')).trim().split(/\s+/).filter(Boolean)
  const longestTitleWordChars = Math.max(1, ...titleWordsForFit.map((w) => w.length))
  {
    const titleBoxWidthPtForFit = titleBox.width / 0.3528
    const minCharWidthPt = titleBoxWidthPtForFit / longestTitleWordChars
    const maxFontSizeForFit = minCharWidthPt / 0.95
    if (title_font_size > maxFontSizeForFit) {
      console.warn(`⚠️ 제목 폰트(${title_font_size}pt)가 블록 폭(${titleBox.width}mm)에 비해 커서 ${round1(maxFontSizeForFit)}pt로 자동 축소`)
      title_font_size = round1(clamp(maxFontSizeForFit, 12, 180))
    }
  }

  // 예전엔 부제=제목×0.40 으로 고정해서 모든 책이 항상 똑같은 비율로 나왔다(실측: 서로
  // 다른 3권에서 전부 0.399 동일). 게다가 위쪽 한계를 0.95로 막아둬서 "제목=부제 크기"도
  // 구조적으로 불가능했다 — 제목보다 부제/저자가 크거나 같은 표지도 실측 데이터에 있다.
  // 위쪽 한계를 1.3까지 열어 AI가 진짜 자유롭게(위계를 일부러 깨는 디자인도) 고르게 한다.
  const subtitle_scale = clamp(Number(intent.subtitle_scale) || 0.40, 0.1, 1.3)
  const subtitle_font_size = round1(clamp(title_font_size * subtitle_scale, 7, 200))

  // author_display로 hide 여부만 결정하고, 실제 크기는 author_scale(AI가 책마다 직접 정함)을
  // 쓴다 — 예전엔 small/medium/large 3단계 고정 배수(0.18/0.26/0.35)뿐이라 사실상 3종류
  // 크기만 가능했고, 위쪽 한계도 0.5로 막혀 "저자명을 제목만큼 크게" 같은 디자인이 불가능했다.
  const author_display = ['hide', 'small', 'medium', 'large'].includes(intent.author_display)
    ? intent.author_display
    : 'medium'
  const author_scale = clamp(Number(intent.author_scale) || 0.26, 0.05, 1.2)
  const author_font_size = round1(clamp(title_font_size * author_scale, author_display === 'hide' ? 0 : 6, 200))

  // summary, keywords 폰트 크기
  // publisher는 저자와 같은 하단 줄(같은 baseline)에 나란히 배치되므로
  // 크기가 서로 다르면 한 줄 안에서 글자 위계가 어긋나 보인다 — author와 동일 크기로 맞춘다.
  const publisher_font_size = author_font_size
  const summary_font_size = round1(clamp(title_font_size * 0.28, 8, 20))
  const keywords_font_size = round1(clamp(title_font_size * 0.20, 6, 16))
  // 행간(leading)과 글자 크기는 반비례 관계다 — 큰 디스플레이 글자(제목)는 상대적으로
  // 타이트한 행간(1.3배 안팎)이어야 자신감 있게 보이고, 작은 보조 텍스트(저자/키워드 등)는
  // 줄 사이를 더 띄워야(1.5배 이상) 눈이 줄을 잃지 않고 편하게 읽힌다. 지금까지는 이 관계가
  // 거꾸로(제목 1.5배 > 보조요소 1.35배)였다 — 글자가 큰데도 더 헐렁한 행간을 쓰고 있었다.
  // 다만 한글은 받침 때문에 줄 사이가 너무 좁으면 실제로 글자가 겹치는 사고가 났던 적이
  // 있어(이전 버그), 1.3배 밑으로는 절대 내려가지 않게 안전선을 둔다.
  const leadingRatio = (fontSizePt) => clamp(1.6 - fontSizePt * 0.003, 1.3, 1.55)

  // 진짜 베이스라인 그리드는 모든 텍스트의 행간이 기준선(baseline_grid)의 정수배여야
  // 어느 블록의 줄이든 같은 격자선 위에 정확히 앉는다. 행간을 폰트 크기에서 독립적으로
  // 계산하면(예: font_size*1.08) 격자와 미세하게 어긋나 "그리드가 장식"처럼 보인다.
  const snapToBaselineMultiple = (v) => Math.max(baseline_grid, Math.round(v / baseline_grid) * baseline_grid)
  let title_line_height = snapToBaselineMultiple(title_font_size * leadingRatio(title_font_size))
  const subtitle_line_height = snapToBaselineMultiple(subtitle_font_size * leadingRatio(subtitle_font_size))
  const author_line_height = round1(author_font_size * leadingRatio(author_font_size))
  const summary_line_height = round1(summary_font_size * leadingRatio(summary_font_size))
  const keywords_line_height = round1(keywords_font_size * leadingRatio(keywords_font_size))
  const publisher_line_height = round1(publisher_font_size * leadingRatio(publisher_font_size))

  // 자간(tracking)도 글자 크기에 반비례한다 — 큰 디스플레이 글자일수록 글자 사이가
  // 시각적으로 더 벌어져 보이므로 더 좁게(음수 쪽으로) 조여야 하고, 작은 글자는 거의
  // 0에 가깝게 둬야 가독성이 산다("the bigger the type, the tighter the tracking" 원칙).
  // AI가 고른 letter_spacing(기준 크기 24pt 기준 값)을 각 요소의 실제 폰트 크기에 비례해
  // 스케일하고, 한글 어절 공백 붕괴가 실측된 -10 밑으로는 내려가지 않게 자른다.
  const LETTER_SPACING_REFERENCE_SIZE = 24
  const baseTracking = clamp(Number(intent.letter_spacing) || 0, -10, 10)
  const trackingFor = (fontSizePt) => Math.round(clamp(baseTracking * (fontSizePt / LETTER_SPACING_REFERENCE_SIZE), -10, 10))
  const letter_spacing = baseTracking
  const title_letter_spacing = trackingFor(title_font_size)
  const subtitle_letter_spacing = trackingFor(subtitle_font_size)
  const author_letter_spacing = trackingFor(author_font_size)
  const summary_letter_spacing = trackingFor(summary_font_size)
  const keywords_letter_spacing = trackingFor(keywords_font_size)
  const publisher_letter_spacing = trackingFor(publisher_font_size)

  // 제목이 줄바꿈될 경우(좁은 블록 폭 + 큰 글자) 부제가 겹치지 않도록 실제 줄 수를 추정.
  // generate.js의 wrapByWord()와 동일한 어절(단어) 단위 줄바꿈으로 계산해야 일치한다 —
  // 음절 단위 글자수 나누기로 추정하면 실제 어절 단위 줄바꿈보다 줄 수가 적게 잡혀
  // 부제가 제목 마지막 줄과 겹칠 수 있다.
  // generate.js는 실제 렌더링 전에 latexEscape를 거친다 — "&"가 "\&"(2자)로 늘어나는 식으로
  // 글자수가 바뀌므로, 줄 수 추정도 이스케이프된 텍스트로 해야 실제 줄바꿈과 일치한다.
  // 안 그러면 추정은 2줄인데 실제로는 3줄이 나와 아래 요소가 그만큼 덜 내려가 겹친다.
  const titleText = latexEscape(String(info.title || '제목'))
  const titleCharWidthPt = title_font_size * 0.95
  const titleBoxWidthPt = titleBox.width / 0.3528
  const charsPerLine = Math.max(1, Math.floor(titleBoxWidthPt / titleCharWidthPt))
  const titleWords = titleText.trim().split(/\s+/).filter(Boolean)
  let titleLines = 1
  {
    let current = ''
    let lines = 0
    for (const word of titleWords) {
      const candidate = current ? `${current} ${word}` : word
      if (candidate.length > charsPerLine && current) {
        lines += 1
        current = word
      } else {
        current = candidate
      }
    }
    if (current) lines += 1
    titleLines = Math.max(1, lines)
  }

  // 제목을 자유롭게 크게 키우는 건 허용하지만(어절 하나씩 쌓이는 실험적 타이포 포함),
  // 그 결과 제목 혼자서 페이지 높이의 대부분을 먹어버리면 부제/요약이 들어갈 자리가
  // 원천적으로 없어진다 — "자유"의 대가가 "글자가 서로 겹쳐서 안 보임"이 되면 자유가
  // 아니라 고장이다. 부제나 요약을 보여줘야 하면 제목 높이를 콘텐츠 영역의 55%로
  // 제한하고, 그래도 안 맞으면(긴 어절 때문에) 폰트를 점진적으로 줄여 다시 줄 수를 잰다.
  if ((intent.subtitle_align_left !== undefined || true) && (info.subtitle || (intent.summary_display === true && info.summary))) {
    const contentH = contentBottom - contentTop
    const titleHeightBudget = contentH * 0.4
    let guard = 0
    while (title_line_height * 0.3528 * titleLines > titleHeightBudget && title_font_size > 12 && guard < 40) {
      title_font_size = round1(Math.max(12, title_font_size * 0.95))
      title_line_height = snapToBaselineMultiple(title_font_size * leadingRatio(title_font_size))
      const cw = Math.max(1, Math.floor((titleBox.width / 0.3528) / (title_font_size * 0.95)))
      let cur = '', ln = 0
      for (const word of titleWords) {
        const cand = cur ? `${cur} ${word}` : word
        if (cand.length > cw && cur) { ln += 1; cur = word } else { cur = cand }
      }
      if (cur) ln += 1
      titleLines = Math.max(1, ln)
      guard += 1
    }
  }

  const zone = ['top', 'center', 'bottom'].includes(intent.title_zone) ? intent.title_zone : 'top'
  let title_position_y
  if (zone === 'center') title_position_y = round1(H * 0.42)
  else if (zone === 'bottom') title_position_y = round1(contentBottom - title_line_height * 0.3528 * (titleLines + 1.6))
  else title_position_y = round1(contentTop + Math.min(contentBottom - contentTop, H * 0.10))

  // 텍스트 요소 활성화 (위치 계산 전에 먼저 정의)
  const publisher_display = intent.publisher_display === true
  const summary_display = intent.summary_display === true
  const keywords_display = intent.keywords_display === true
  const keywords_separator = ['slash', 'comma', 'dot', 'linebreak'].includes(intent.keywords_separator)
    ? intent.keywords_separator
    : 'slash'

  // 서체: 기본값은 font_class, mixed 전략이면 font_mix_pattern으로 결정.
  // 예전엔 요소 6개를 각각 고르는 중첩 객체(font_details)였는데, API 스키마가 너무
  // 복잡해져 "Grammar compilation timed out" 오류가 났다 — 흔한 조합 4가지의 enum
  // 하나로 압축했다(개별 미세 조정은 포기, 안정성 우선).
  const font_strategy = intent.font_strategy === 'mixed' ? 'mixed' : 'default'
  const font_mix_pattern = ['title_serif', 'title_sans', 'subtitle_serif', 'all_same'].includes(intent.font_mix_pattern)
    ? intent.font_mix_pattern : 'all_same'

  const docDefaultFontClass = intent.font_class === 'sans' ? 'sans' : 'serif'
  const getFontClass = (element) => {
    if (font_strategy !== 'mixed' || font_mix_pattern === 'all_same') return docDefaultFontClass
    if (font_mix_pattern === 'title_serif') return element === 'title' ? 'serif' : 'sans'
    if (font_mix_pattern === 'title_sans') return element === 'title' ? 'sans' : 'serif'
    if (font_mix_pattern === 'subtitle_serif') return element === 'subtitle' ? 'serif' : docDefaultFontClass
    return docDefaultFontClass
  }

  // 각 요소의 폰트 클래스 (mixed일 때는 다를 수 있음)
  const font_class_title = getFontClass('title')
  const font_class_subtitle = getFontClass('subtitle')
  const font_class_author = getFontClass('author')
  const font_class_publisher = getFontClass('publisher')
  const font_class_summary = getFontClass('summary')
  const font_class_keywords = getFontClass('keywords')

  // 기본 폰트는 title의 것
  const font_class = font_class_title
  const fontPick = FONT_FAMILY[font_class] || FONT_FAMILY.serif

  const paper_color_pantone = 'PANTONE White'
  const paper_color_hex = PANTONE_COLORS[paper_color_pantone]

  // title_effect(글자단위 효과)가 켜져 있으면 일반 줄바꿈 기반 높이 추정이 안 맞는다
  // (세로로 늘어나거나 흩뿌려지면 실제 차지하는 높이가 줄 수×행간과 다르다) — 같은 함수를
  // generate.js의 실제 렌더링과 공유해서 추정 높이와 실제 렌더링이 어긋나지 않게 한다.
  const title_effect = ['none', 'gradient_tracking', 'vertical_stretch', 'baseline_jitter', 'scatter'].includes(intent.title_effect)
    ? intent.title_effect : 'none'
  const title_effect_intensity = clamp(Number(intent.title_effect_intensity) || 0.5, 0, 1)
  // 글자단위 효과는 줄바꿈을 하지 않고 한 줄로 죽 이어 그리므로(자간이 벌어지는 효과는
  // 특히), 폭이 블록을 넘으면 글자가 페이지 밖으로 잘려나간다(실측 확인됨) — 일반 제목의
  // "최소 글자수 보장"과 같은 이유로, 여기서도 실제로 차지할 폭을 미리 재서 안 맞으면
  // 폰트를 줄인다.
  let titleEffectResult = null
  if (title_effect !== 'none') {
    let guard = 0
    while (guard < 30) {
      titleEffectResult = buildTitleCharEffect(info.title || '제목', { effect: title_effect, intensity: title_effect_intensity, fontSizePt: title_font_size })
      if (titleEffectResult.widthMm <= titleBox.width || title_font_size <= 12) break
      title_font_size = round1(Math.max(12, title_font_size * 0.93))
      guard += 1
    }
  }
  const titleBlockH = title_effect !== 'none'
    ? titleEffectResult.heightMm
    : title_line_height * 0.3528 * titleLines
  const gap1 = baseline_grid * 0.3528

  // === 정렬축 기반 요소 배치 (비대칭 레이아웃 핵심) ===
  // 같은 x축(좌측 또는 우측)에 있는 요소끼리는 y좌표를 겹치지 않게 스택해야 함.
  // 축 분류: contentW의 40% 미만=좌측축, 60% 초과=우측축, 그 사이=중앙(독립)
  const LEFT_THRESHOLD = contentW * 0.4
  const RIGHT_THRESHOLD = contentW * 0.6

  const getAxis = (align_left_value) => {
    if (align_left_value < LEFT_THRESHOLD) return 'left'
    if (align_left_value > RIGHT_THRESHOLD) return 'right'
    return 'center'
  }

  const titleAxis = getAxis(title_align_left)
  const subtitleAxis = getAxis(subtitle_align_left)

  // 부제는 제목과 같은 축에 있으면 제목 아래에 스택
  // 부제 실제 줄 수를 제목과 같은 방식(어절 기준 줄바꿈)으로 추정 — 1줄로 고정하면
  // 부제가 2줄 이상으로 꺾일 때 다음 요소(요약 등)가 부제 위에 겹쳐 그려진다.
  const subtitleText = latexEscape(String(info.subtitle || ''))
  const subtitleCharWidthPt = subtitle_font_size * 0.95
  const subtitleBoxWidthPt = subBox.width / 0.3528
  const subtitleCharsPerLine = Math.max(1, Math.floor(subtitleBoxWidthPt / subtitleCharWidthPt))
  const subtitleWords = subtitleText.trim().split(/\s+/).filter(Boolean)
  let subtitleLines = 1
  {
    let current = ''
    let lines = 0
    for (const word of subtitleWords) {
      const candidate = current ? `${current} ${word}` : word
      if (candidate.length > subtitleCharsPerLine && current) {
        lines += 1
        current = word
      } else {
        current = candidate
      }
    }
    if (current) lines += 1
    subtitleLines = Math.max(1, lines)
  }
  const subtitleBlockH = subtitle_line_height * 0.3528 * subtitleLines
  let subtitle_position_y
  if (subtitleAxis === titleAxis && titleAxis !== 'center') {
    // 같은 축(좌측 또는 우측): 제목 아래에 스택
    subtitle_position_y = round1(clamp(
      title_position_y + titleBlockH + gap1,
      contentTop,
      contentBottom - 20
    ))
  } else {
    // 다른 축(다른 그리드 칸): 제목과 "나란히" — 다단(2단/3단 등) 레이아웃에서 부제가
    // 제목 옆 칸에 같은 높이로 앉을 수 있어야 하는데, 예전엔 칸이 달라도 무조건
    // 제목 높이만큼 아래로 내려서 배치해 "항상 제목 밑에만" 가는 것처럼 보였다.
    // 이제 다른 칸이면 제목과 같은 y에서 시작한다(진짜 나란히 배치).
    subtitle_position_y = round1(clamp(title_position_y, contentTop, contentBottom - 10))
  }

  // 레이아웃 블록들 (grid 스냅) — y 위치 추정에 너비가 필요하므로 먼저 계산
  const summaryColStart = snapXToColumn(grid, contentLeft)
  const summaryBox = columnsToBox(grid, summaryColStart, snapWidthToSpan(grid, grid_columns * grid.colWidth))
  const keywordsColStart = snapXToColumn(grid, contentLeft)
  const keywordsBox = columnsToBox(grid, keywordsColStart, snapWidthToSpan(grid, Math.max(1, Math.round(grid_columns * 0.4)) * grid.colWidth))
  const publisherColStart = snapXToColumn(grid, contentRight - (contentW * 0.35))
  const publisherBox = columnsToBox(grid, publisherColStart, snapWidthToSpan(grid, Math.max(1, Math.round(grid_columns * 0.4)) * grid.colWidth))

  // 텍스트가 박스 폭 안에서 몇 줄로 줄바꿈될지 추정(한글/영문 전각 0.95 기준, 보수적으로 넓게 잡음)
  const estimateLines = (text, fontSize, boxWidthMm) => {
    const charWidthPt = fontSize * 0.95
    const boxWidthPt = boxWidthMm / 0.3528
    const charsPerLine = Math.max(1, Math.floor(boxWidthPt / charWidthPt))
    return Math.max(1, Math.ceil(String(text || '').length / charsPerLine))
  }

  // 저자/출판사는 같은 하단 줄(같은 baseline)에 좌/우로 배치 — 더 긴 쪽 기준으로 행 높이를 잡는다.
  const authorText = latexEscape([info.author, info.editor].filter(Boolean).join(' · '))
  const publisherText = latexEscape(info.publisher || '')
  const authorLines = author_display === 'hide' ? 0 : estimateLines(authorText, author_font_size, authBox.width)
  const publisherLines = publisher_display ? estimateLines(publisherText, publisher_font_size, publisherBox.width) : 0
  const bottomRowHeightMm = Math.max(
    authorLines * author_line_height * 0.3528,
    publisherLines * publisher_line_height * 0.3528,
  )

  // 저자/출판사가 항상 맨 아래에만 있을 이유는 없다 — 실측 표지 중에는 저자가 제목과
  // 같은 줄(그리드 칸만 다르게)에 나란히 있는 경우도 흔하다. author_zone을 AI가
  // 고를 수 있게 하고, 기본값(bottom)일 때만 예전처럼 맨 아래에 둔다.
  const author_zone = ['top', 'middle', 'bottom'].includes(intent.author_zone) ? intent.author_zone : 'bottom'
  const author_position_y = author_display === 'hide'
    ? contentBottom
    : author_zone === 'top' ? round1(clamp(title_position_y, contentTop, contentBottom - bottomRowHeightMm))
    : author_zone === 'middle' ? round1(clamp(H * 0.5, contentTop, contentBottom - bottomRowHeightMm))
    : round1(contentBottom - bottomRowHeightMm)
  const publisher_position_y = publisher_display
    ? (author_zone === 'top' || author_zone === 'middle' ? author_position_y : round1(contentBottom - bottomRowHeightMm))
    : contentBottom

  // keywords: 저자/출판사 행 위로, 실제 줄바꿈 줄 수만큼 공간을 띄워 겹치지 않게 쌓는다.
  // 구분자가 linebreak면 키워드 개수 = 줄 수이고, 그 외(slash/comma/dot)는 한 줄에서
  // 자동으로 꺾이므로 generate.js와 같은 구분자로 합쳐 폭 기준 줄바꿈을 추정해야 한다.
  const keywordsItems = (Array.isArray(info.keywords)
    ? info.keywords.map((k) => String(k).trim()).filter(Boolean)
    : String(info.keywords || '').split(',').map((k) => k.trim()).filter(Boolean)).map((k) => latexEscape(k))
  const KEYWORDS_JOIN_FOR_ESTIMATE = { slash: ' / ', comma: ', ', dot: ' · ' }[keywords_separator] || ' / '
  const keywordsLines = !keywords_display ? 0
    : keywords_separator === 'linebreak' ? Math.max(1, keywordsItems.length)
    : estimateLines(keywordsItems.join(KEYWORDS_JOIN_FOR_ESTIMATE), keywords_font_size, keywordsBox.width)
  const keywordsHeightMm = keywordsLines * keywords_line_height * 0.3528
  const bottomStackFloorY = (author_display !== 'hide' || publisher_display)
    ? Math.min(author_position_y, publisher_position_y)
    : contentBottom
  const keywords_position_y = keywords_display
    ? round1(bottomStackFloorY - keywordsHeightMm - gap1)
    : contentBottom

  // summary: 항상 좌측 축(title과 같은 축)으로 간주 — title 아래에 스택해서 겹침 방지
  const summaryText = latexEscape(info.summary || '')
  const summaryLines = summary_display ? estimateLines(summaryText, summary_font_size, summaryBox.width) : 0
  const summaryHeightMm = summaryLines * summary_line_height * 0.3528

  let summary_position_y
  if (summary_display) {
    // summary는 항상 좌측 축이므로 title 바로 아래에 와야 함
    // subtitle이 어디 있든 상관없이 title 기준으로 스택
    const titleAndSubtitleBlockH = titleBlockH + subtitleBlockH + gap1
    // 상단에서 내려오는 title/subtitle/summary 스택과 하단에서 올라오는
    // author/publisher/keywords 스택은 서로 독립적으로 계산되기 때문에, 시작점(top)만
    // keywords 위로 clamp해서는 부족하다 — summary 자신의 높이(summaryHeightMm)까지
    // 더한 "끝점"이 keywords 시작점을 넘지 않도록 상한에서 높이를 미리 빼야 한다.
    const summaryCeiling = keywords_display
      ? keywords_position_y - gap1 - summaryHeightMm
      : contentBottom - 20 - summaryHeightMm
    summary_position_y = round1(clamp(
      title_position_y + titleAndSubtitleBlockH + gap1,
      contentTop,
      Math.max(contentTop, summaryCeiling)
    ))
  } else {
    summary_position_y = contentBottom
  }

  return {
    page_size, width_mm: W, height_mm: H,
    margin_top, margin_bottom, margin_left, margin_right,
    grid_columns, grid_rows, baseline_grid,
    title_position_x: title_position_x, title_position_y: snapYToBaseline(title_position_y, baseline_grid),
    subtitle_position_x: subtitle_position_x, subtitle_position_y: snapYToBaseline(subtitle_position_y, baseline_grid),
    author_position_x: author_position_x, author_position_y: snapYToBaseline(author_position_y, baseline_grid),
    summary_position_x: summaryBox.x, summary_position_y: snapYToBaseline(summary_position_y, baseline_grid),
    keywords_position_x: keywordsBox.x, keywords_position_y: snapYToBaseline(keywords_position_y, baseline_grid),
    publisher_position_x: publisherBox.x, publisher_position_y: snapYToBaseline(publisher_position_y, baseline_grid),
    title_block_width: titleBox.width, subtitle_block_width: subBox.width, author_block_width: authBox.width,
    summary_block_width: summaryBox.width, keywords_block_width: keywordsBox.width, publisher_block_width: publisherBox.width,
    title_font_size, subtitle_font_size, author_font_size, summary_font_size, keywords_font_size, publisher_font_size,
    title_line_height, subtitle_line_height, author_line_height, summary_line_height, keywords_line_height, publisher_line_height,
    letter_spacing, text_align,
    title_letter_spacing, subtitle_letter_spacing, author_letter_spacing,
    summary_letter_spacing, keywords_letter_spacing, publisher_letter_spacing,
    title_effect, title_effect_intensity,
    author_zone,
    subtitle_text_align, author_text_align, summary_text_align, keywords_text_align, publisher_text_align,
    title_bold, subtitle_bold, author_bold, summary_bold, keywords_bold, publisher_bold,
    font_family: `${fontPick.kr} / ${fontPick.en}`, font_family_kr: fontPick.kr, font_family_en: fontPick.en,
    font_file_kr: fontPick.krFile, font_file_kr_bold: fontPick.krBold, font_file_kr_ext: fontPick.krExt,
    font_file_en: fontPick.enFile, font_file_en_bold: fontPick.enBold, font_file_en_ext: fontPick.enExt,
    paper_color_pantone, paper_color_hex, text_color_hex: '#323232',
    author_color_hex: '#5C5C5C',
    style_keywords: intent.genre || '',
    title_span_columns, title_align_left, subtitle_span_columns, subtitle_align_left, author_span_columns, author_align_left,
    author_display, publisher_display, summary_display, keywords_display, keywords_separator, font_strategy,
    font_class_title, font_class_subtitle, font_class_author, font_class_publisher, font_class_summary, font_class_keywords,
    _derived: {
      moodKeys: [], density: null, format_sense: null,
      whitespace: round1((margin_top + margin_bottom + margin_left + margin_right) / (W + H)),
      titleScale: round1(titleScale), yRule: zone, fontClass: font_class,
      gridStrict: round1(grid_columns / 12), title_weight: null, contrast: null, tension: null,
      composition: null, rationale: intent.rationale || '',
      grid: {
        columns: grid.columns, gutter_mm: grid.gutter, col_width_mm: grid.colWidth, col_starts_mm: grid.starts,
        title_col_span: title_span_columns, subtitle_col_span: subtitle_span_columns, author_col_span: author_span_columns,
      },
    },
  }
}

// =====================================================================
// resolveBlocksLayout — 2026-06-30 전면 개편: 슬롯형(title_align_left 등) 대신
// AI가 직접 만든 blocks[] 배열을 그리드 칸/행 좌표로 환산해 mm 단위로 배치한다.
// resolveParamsFromIntent와 달리:
//  - "같은 축이면 자동으로 세로 스택" 같은 보정을 하지 않는다 — AI가 그리드 좌표로
//    정한 위치를 그대로 믿는다(다단/나란히 배치가 코드에 의해 깨지지 않게).
//  - 글자 크기도 요소별 고정 비율이 아니라 블록마다 AI가 직접 정한 pt 값을 쓴다.
//  - 보정은 "페이지 밖으로 완전히 벗어나는 것" 방지 정도로만 최소화한다.
// =====================================================================
export function resolveBlocksLayout(aiDesign = {}, info = {}) {
  // 장르 매칭된 실측 데이터셋 판형 범위(server/index.mjs의 computeTrimBounds)가 있으면
  // 그걸 최우선으로 쓴다 — 범용 상한(90~230/120~320)은 LLM이 뭘 고르든 "책이 아닌"
  // 판형(148×320mm 등)을 걸러내지 못한 실측 사고가 있었다. 실제 289건 데이터셋 중
  // 이 책과 장르가 가까운 항목들의 실측 판형만 허용 범위로 삼는다.
  const tb = aiDesign._trimBounds
  const wBounds = tb?.width ? [tb.width.min, tb.width.max] : [90, 230]
  const hBounds = tb?.height ? [tb.height.min, tb.height.max] : [120, 320]
  const W = clamp(Number(aiDesign.width_mm) || 148, wBounds[0], wBounds[1])
  // let로 바꿈 — 충돌 방지 로직이 밀어낸 블록이 페이지 밖으로 나가면, 아래 "페이지 밖
  // 보정"이 그 블록을 다시 페이지 안으로 당겨서 충돌이 그대로 재발하던 사고가 있었다
  // (콘텐츠가 페이지보다 큰데 억지로 구겨넣음). 그 전에 실제 필요한 높이만큼 페이지를
  // 늘리는 게 먼저다.
  let H = clamp(Number(aiDesign.height_mm) || 210, hBounds[0], hBounds[1])
  const margin_top = clamp(Number(aiDesign.margin_top) || 16, 0, 40)
  const margin_bottom = clamp(Number(aiDesign.margin_bottom) || 18, 0, 40)
  const margin_left = clamp(Number(aiDesign.margin_left) || 16, 0, 40)
  const margin_right = clamp(Number(aiDesign.margin_right) || 16, 0, 40)
  const grid_columns = clamp(Math.round(Number(aiDesign.grid_columns) || 6), 2, 12)
  // 24로 자르던 예전 상한 — 번호 매트릭스(25행)+메뉴 13항목+헤딩+wifi/notice처럼 세로 위치가
  // 80~90개 필요한 밀도 높은 표 레이아웃에서, LLM이 grid_rows를 크게 잡아도 여기서 24로
  // 잘려 초과분 row_start가 전부 마지막 행(24)으로 뭉개지는 사고가 실측됨(71번/회전주소/
  // 하단 rule/wifi/notice가 전부 같은 y에 겹쳐 나왔다). 블록 상한(24→100)과 같은 원인의
  // 버그라 같이 올린다.
  //
  // 상한만 올려도 소용없었다 — LLM이 프롬프트 안내("밀도 높으면 60~90으로")를 무시하고
  // grid_rows를 작게(예: 12) 잡으면 여전히 블록 15개가 마지막 행 하나에 뭉개지는 사고가
  // 재현됨(실측). 그래서 LLM의 선택을 신뢰하지 않고, 블록들이 실제로 요청한 row_start+
  // row_span의 최댓값을 코드가 직접 보고 grid_rows를 그 이상으로 강제 확장한다 — 이러면
  // LLM이 grid_rows를 뭘로 잡든 row가 부족해서 겹치는 사고 자체가 구조적으로 불가능해진다.
  const declaredGridRows = clamp(Math.round(Number(aiDesign.grid_rows) || 8), 2, 120)
  const maxRequestedRowEnd = Array.isArray(aiDesign.blocks)
    ? aiDesign.blocks.reduce((max, b) => {
      if (typeof b.absolute_y_mm === 'number') return max // 절대좌표 블록은 grid_rows 계산에서 제외
      const end = (Math.round(Number(b.row_start)) || 1) + (Math.round(Number(b.row_span)) || 1) - 1
      return Number.isFinite(end) ? Math.max(max, end) : max
    }, 0)
    : 0
  const grid_rows = clamp(Math.max(declaredGridRows, maxRequestedRowEnd), 2, 200)
  const baseline_grid = Math.round(clamp(Number(aiDesign.baseline_grid) || 13, 8, 24))
  const font_class = aiDesign.font_class === 'sans' ? 'sans' : 'serif'
  const letter_spacing = clamp(Math.round(Number(aiDesign.letter_spacing) || 0), -10, 20)
  const font_strategy = aiDesign.font_strategy === 'mixed' ? 'mixed' : 'default'
  const font_mix_pattern = ['title_serif', 'title_sans', 'subtitle_serif', 'all_same'].includes(aiDesign.font_mix_pattern)
    ? aiDesign.font_mix_pattern : 'all_same'
  const keywords_separator = ['slash', 'comma', 'dot', 'linebreak'].includes(aiDesign.keywords_separator)
    ? aiDesign.keywords_separator : 'slash'
  const title_effect = ['none', 'gradient_tracking', 'vertical_stretch', 'baseline_jitter', 'scatter'].includes(aiDesign.title_effect)
    ? aiDesign.title_effect : 'none'
  const title_effect_intensity = clamp(Number(aiDesign.title_effect_intensity) || 0.5, 0, 1)

  const contentTop = margin_top
  const contentBottom = H - margin_bottom
  const contentLeft = margin_left
  const contentWidth = W - margin_left - margin_right
  const contentHeight = contentBottom - contentTop

  const colGrid = buildColumnGrid({ contentLeft, contentWidth, columns: grid_columns })
  const rowGrid = buildRowGrid({ contentTop, contentHeight, rows: grid_rows })

  const KEYWORDS_JOIN = { slash: ' / ', comma: ', ', dot: ' · ', linebreak: ' \\\\ ' }[keywords_separator] || ' / '

  const getContentText = (block) => {
    switch (block.content_source) {
      case 'title': return info.title || '제목'
      case 'subtitle': return info.subtitle || ''
      case 'author': return [info.author, info.editor].filter(Boolean).join(' · ')
      case 'publisher': return info.publisher || ''
      case 'summary': return info.summary || ''
      case 'keywords': {
        const items = Array.isArray(info.keywords)
          ? info.keywords.map((k) => String(k).trim()).filter(Boolean)
          : String(info.keywords || '').split(',').map((k) => k.trim()).filter(Boolean)
        return items.join(KEYWORDS_JOIN)
      }
      case 'custom': return block.custom_text || ''
      default: return ''
    }
  }

  // 24개로 자르던 예전 상한 — 번호 매트릭스(01~71)·요일 반복 컬럼·메뉴 3섹션처럼
  // 블록이 40~80개 필요한 밀도 높은 표/카탈로그 레이아웃에서 뒷부분이 통째로 잘려나가는
  // 사고가 실측됨(사용자가 준 8행짜리 메뉴도 24개 상한에 걸려 마지막 항목이 잘렸다).
  // 100으로 올린다 — 그 이상은 사실상 요구하지 않는 규모.
  let rawBlocks = Array.isArray(aiDesign.blocks) ? aiDesign.blocks.slice(0, 100) : []
  // aiDesign.rationale(LLM이 자기 설계를 설명하는 자유 텍스트)은 절대 포함하지 않는다 —
  // 포함했더니 LLM이 자기가 만든 결과물을 설명하며 "대괄호"/"매트릭스" 같은 단어를 스스로
  // 쓰면, 그 설명 텍스트가 자기 결과물을 삭제하고 title_bracket_matrix로 갈아치우는
  // 자기파괴적 사고가 실측됨(메뉴 전체가 사라지고 【제】【목】만 남았다). 오직 사용자가
  // 실제로 입력한 필드만 트리거 판정에 쓴다.
  const intentText = [info.title, info.subtitle, info.description, info.summary, info.body_text, info.keywords, info.intent, info.avoid, info.reference_style]
    .filter(Boolean).join(' ')
  // 예전엔 단독 "매트릭스"만으로도 이 모드가 켜졌다 — "숫자 매트릭스", "그리드 매트릭스"처럼
  // 평범한 디자인 설명에도 흔히 쓰이는 단어라, 이 단어 하나 때문에 title/custom 블록이 전부
  // 지워지고 제목(비어있으면 플레이스홀더 "제목")만 【제】【목】로 강제 분해되는 사고가 실측됨
  // (사용자가 "번호 매트릭스"라고만 썼는데 메뉴 전체가 사라지고 이 글자만 남았다). "기호 매트릭스"
  // 처럼 더 구체적인 복합어이거나 대괄호/bracket 자체를 언급할 때만 켜지도록 좁힌다.
  const wantsGlyphMatrix = /대괄호|【|】|bracket|glyph\s*matrix|기호\s*매트릭스|타일\s*시스템|음절\s*해체|텍스트\s*장벽/i.test(intentText)
  const hasGlyphMatrix = rawBlocks.some((b) => b.layout_mode === 'glyph_matrix')

  // bracket/glyph matrix 요청을 AI가 title_1/title_2 지그재그 조각으로 타협하면,
  // 코드가 다시 전용 glyph_matrix 블록으로 승격한다. 이게 없으면 프롬프트가 아무리 강해도
  // 기존 textblock 렌더러의 가장 가까운 기능(제목 조각 배치)으로 계속 축소된다.
  if (wantsGlyphMatrix && !hasGlyphMatrix) {
    rawBlocks = rawBlocks.filter((b) => !(b.content_source === 'title' || /^title/i.test(String(b.id || '')) || b.content_source === 'custom'))
    rawBlocks.unshift({
      id: 'title_bracket_matrix', content_source: 'title', layout_mode: 'glyph_matrix', glyph_unit: 'syllable',
      glyph_columns: Math.min(12, Math.max(6, grid_columns)), glyph_stair: true,
      column_start: 1, column_span: grid_columns, row_start: 1, row_span: Math.min(6, Math.max(3, Math.round(grid_rows * 0.42))),
      text_align: 'left', font_size_pt: 10, bold: false,
    })
  }

  // 실측 사고: AI가 제목을 'custom' 조각(title_1/title_2)으로 쪼개면서, 동시에 전체
  // 제목을 담은 'title' 블록도 같이 내놓는 경우가 있다. 단, glyph_matrix title은
  // 전체 제목을 의도적으로 쓰는 전용 모드이므로 이 제거 규칙에서 제외한다.
  const hasCustomTitleFragments = rawBlocks.some((b) => b.content_source === 'custom' && /^title/i.test(String(b.id || '')))
  if (hasCustomTitleFragments) {
    rawBlocks = rawBlocks.filter((b) => !(b.content_source === 'title' && b.layout_mode !== 'glyph_matrix'))
  }
  // 안전망: 스키마를 어겨 제목 블록이 아예 없으면 기본 제목 블록을 강제로 추가한다.
  // 단, 피라미드/데칼코마니처럼 제목이 custom 조각들 속에 분산 배치된 경우(블록이 8개
  // 이상이고 절반 이상이 custom) 강제 주입을 건너뛴다 — 36pt bold fallback이 디자인을
  // 덮어버리는 것을 막기 위해.
  const hasTitle = rawBlocks.some((b) =>
    b.content_source === 'title' ||
    (b.content_source === 'custom' && /^title/i.test(String(b.id || ''))) ||
    (b.content_source === 'custom' && /anchor/i.test(String(b.id || '')))
  )
  const customCount = rawBlocks.filter((b) => b.content_source === 'custom').length
  // 2026-07-24~: 실측 사고("A Manual of Waiting" 전체 누락, "생성된 title 블록: (없음)").
  // 목록/인덱스형 표지처럼 custom 블록이 많으면(챕터 목록 등) 이 카운트-비율 조건이 항상
  // 참이 되어 "제목이 어딘가 분산 배치돼 있겠지"라고 무조건 넘겨짚고 안전망 자체를
  // 건너뛰었다 — 실제로는 목록만 있고 제목이 어디에도 없는 경우까지 놓쳤다. 블록 개수
  // 비율만 보지 말고, 제목의 문자 멀티셋이 raw 블록 전체 텍스트에 실제로 전부 들어있는지
  // (validateTitleCompleteness와 같은 방식) 직접 확인한 뒤에만 "분산 배치됨"으로 판단한다
  // — 글자 하나만 겹쳐도 통과되는 느슨한 검사로는 이 사고를 못 잡는다(예: "a"/"n" 같은
  // 흔한 글자는 목록 텍스트 어디에나 있음).
  const titleChars = String(info?.title || '').replace(/\s+/g, '')
  const allRawText = rawBlocks.map((b) => String(b.custom_text ?? b.raw_text ?? '')).join('').replace(/\s+/g, '')
  const titleFullyCoveredByRawBlocks = (() => {
    if (!titleChars) return false
    const need = new Map()
    for (const ch of titleChars) need.set(ch, (need.get(ch) || 0) + 1)
    const have = new Map()
    for (const ch of allRawText) have.set(ch, (have.get(ch) || 0) + 1)
    for (const [ch, count] of need) if ((have.get(ch) || 0) < count) return false
    return true
  })()
  const titleEmbeddedInCustom = rawBlocks.length >= 8 && customCount >= rawBlocks.length * 0.5 && titleFullyCoveredByRawBlocks
  const safeBlocks = (hasTitle || titleEmbeddedInCustom) ? rawBlocks : [
    { id: 'title_fallback', content_source: 'title', column_start: 1, column_span: grid_columns, row_start: 1, row_span: 2, text_align: 'left', font_size_pt: 36, bold: true },
    ...rawBlocks,
  ]

  const fontPick = FONT_FAMILY[font_class] || FONT_FAMILY.serif

  const blocks = safeBlocks.map((b, i) => {
    const layoutMode = b.layout_mode === 'glyph_matrix' ? 'glyph_matrix' : b.layout_mode === 'rule' ? 'rule' : 'text'
    const sourceText = getContentText(b)
    // custom_text에 \n이 있으면(앵커 블록, 여러 줄 목록 등) 사용자가 의도한 "단락 경계"다.
    // 예전엔 이걸 곧바로 리터럴 " \\\\ " 문자열로 바꿔서 rawText에 박아 넣었는데, 그 문자열이
    // 다시 wrapByWordLines(폭 기준 단어 줄바꿈)를 거치면서 "\\\\"를 평범한 단어처럼 취급해
    // 줄 끝에 걸리면 그 위에 또 \\\\가 붙어 "\\ \\"(빈 줄)이 되어 LaTeX이 크래시했다(실측).
    // 그래서 \n 단락을 먼저 분리해 각 단락을 "따로" 워드랩한 뒤 결과를 이어붙인다 — 이러면
    // \\\\ 마커가 절대 wrapByWordLines의 입력 문자열 안에 섞이지 않는다.
    const paragraphs = layoutMode === 'glyph_matrix' || layoutMode === 'rule'
      ? [sourceText]
      : sourceText.split('\n').map((p) => p.trim()).filter(Boolean).map((p) => latexEscape(p))
    const rawText = paragraphs.join(' ')
    // 90도 회전 텍스트(세로로 눕는 라벨) — 예전엔 별도 rotate_deg 스키마 필드였는데,
    // 이 필드를 추가한 채로 실제 생성을 돌리자 Anthropic 구조화 출력이 "Schema is too
    // complex"로 확정 거부하는 사고가 실측됨(2026-07-03). 스키마에 필드를 하나도 안 늘리고
    // 이미 있는 자유문자열 id에 "rotate_" 접두사를 쓰는 규칙으로 대체 — 회전 축은 항상
    // -90(아래로 흐름, 페이지 위 경계 밖으로 잘리던 +90 사고 방지 위해 이렇게 고정).
    // 회전 후엔 원래 폭 기준 줄바꿈이 의미가 없으므로(폭/높이가 서로 바뀜) 한 줄로 둔다.
    const rotateDeg = /^rotate[_-]/i.test(String(b.id || '')) ? -90 : 0
    const colStart0 = clamp(Math.round(b.column_start) - 1 || 0, 0, colGrid.columns - 1)
    const colSpan = clamp(Math.round(b.column_span) || 1, 1, colGrid.columns - colStart0)
    const rowStart0 = clamp(Math.round(b.row_start) - 1 || 0, 0, rowGrid.rows - 1)
    const rowSpan = clamp(Math.round(b.row_span) || 1, 1, rowGrid.rows - rowStart0)

    const box = columnsToBox(colGrid, colStart0, colSpan)
    const rowBox = rowsToBox(rowGrid, rowStart0, rowSpan)
    // absolute_x_mm/absolute_y_mm가 있으면 그리드 계산 결과를 덮어쓴다 (scatter 배치).
    if (typeof b.absolute_x_mm === 'number') box.x = b.absolute_x_mm
    if (typeof b.absolute_y_mm === 'number') rowBox.y = b.absolute_y_mm
    // rule 블록(구분선)은 항상 전체 폭에 걸쳐야 여백을 꽉 채운다(2026-07-21~).
    // 들여쓰기되지 않도록 margin_left/margin_right를 포함한 전체 폭을 사용.
    if (layoutMode === 'rule') {
      box.x = 0
      box.width = W
    }

    let fontSizePt = clamp(Number(b.font_size_pt) || 24, 7, 400)
    // 2026-07-24~: 실측 사고 — 자동 축소가 "가장 긴 어절이 블록 폭의 5배 이상 넘을 때만"
    // 개입해서, REMEMBERS 같은 단어가 페이지 폭을 1.3~2배 정도만 넘치는(흔한) 경우는
    // 문턱을 못 넘어 그대로 방치되고 페이지 밖으로 잘려 나갔다. 필기체/스크립트 서체는
    // 이어지는 획 때문에 폭 추정치(고정 0.55em)보다 실제로 더 넓게 렌더링되는 경향까지
    // 겹쳐 더 쉽게 넘친다. type_dominant처럼 의도적으로 큰 폰트를 쓰는 레이아웃을 존중하되
    // "단어 하나가 폭을 실제로 못 넘게" 하는 게 우선이므로, 여유 배수(5배)를 없애고 폭에
    // 맞을 때까지 바로 줄인다. 안전 여백도 5%→15%로 늘려 폭 추정 오차(볼드/스크립트 등)를
    // 흡수한다. glyph_matrix는 셀 단위 렌더링이므로 적용 안 함.
    if (layoutMode === 'text') {
      const longestWordChars = Math.max(1, ...(rawText.split(/\s+/).filter(Boolean).map((w) => w.length)))
      const boxWidthPt = box.width / 0.3528
      const maxFontForFit = (boxWidthPt / longestWordChars) / 0.85
      if (fontSizePt > maxFontForFit) fontSizePt = Math.max(7, round1(maxFontForFit))
    }

    // 단락(paragraphs) 각각을 독립적으로 워드랩한 뒤 이어붙인다 — \\\\ 마커가 워드랩
    // 입력에 섞이는 것을 막기 위해 paragraphs를 미리 나눠뒀다(위 rawText 주석 참고).
    const lines = layoutMode === 'text' && !rotateDeg
      ? paragraphs.flatMap((p) => wrapByWordLines(p, fontSizePt, box.width, letter_spacing, b.bold === true))
      : layoutMode === 'text' ? [rawText] : []
    // baseline_grid 전체 단위(예: 8pt)로 반올림하면 폰트 크기가 0.5pt만 달라져도
    // 줄간격이 2배씩 뛰는 사고가 난다(실측: 8pt→16pt, 7.5pt→8pt — 같은 본문에서
    // 나란히 쓰인 두 블록의 행간이 극단적으로 달라 보임). baseline_grid의 절반 단위로
    // 반올림해 계단을 촘촘하게 만들어 이 불연속을 없앤다.
    const leadingRatio = clamp(1.6 - fontSizePt * 0.003, 1.3, 1.55)
    const leadingStep = Math.max(1, baseline_grid / 2)
    const lineHeightPt = Math.max(leadingStep, Math.round((fontSizePt * leadingRatio) / leadingStep) * leadingStep)
    // AI가 row_span으로 지정한 높이가 실제 줄바꿈 결과보다 작으면(letter_spacing/자간이나
    // 폰트 폭 추정 오차로 줄 수가 예상보다 늘어난 경우) 다음 블록과 겹친다. 실제 줄 수 기반
    // 높이와 row_span 기반 높이 중 큰 쪽을 써서 블록 자체가 자기 내용을 넘치지 않게 한다.
    // 회전 블록은 한 줄이지만, 회전 후 실제 세로 차지 길이는 "문자 수 × 글자폭"에 가깝다
    // (요일 문자열처럼 길면 회전 후 50~70mm를 차지). 이걸 1줄 높이로만 계산하면 충돌 방지
    // 로직이 실제 겹침을 못 잡는다.
    const rotatedLengthMm = rotateDeg
      ? rawText.length * fontSizePt * (0.5 + Math.max(0, letter_spacing) / 1000) * 0.3528
      : 0
    const actualContentHeightMm = layoutMode !== 'text'
      ? rowBox.height
      : rotateDeg ? rotatedLengthMm : Math.max(1, lines.length) * lineHeightPt * 0.3528
    const boxHeight = Math.max(rowBox.height, actualContentHeightMm)

    // 실측 버그(2026-07-20, run_20260720_174237/174419): AI가 제목/저자 등을 여러
    // content_source: 'custom' 조각으로 쪼개 보내는 경우가 많다. role이 content_source를
    // 그대로 따르면 이 조각들은 'custom'이 되어 role_font_overrides(title/subtitle/author/
    // publisher만 지원)가 조용히 무시된다 — AI가 고른 서체가 렌더링에 반영 안 되는 사고.
    // 텍스트가 info.title/subtitle/author/publisher와 겹치면(전체 일치 또는 조각 포함)
    // 그 역할로 보정한다. 겹치지 않으면(장식용 custom 텍스트) 원래 role을 그대로 둔다.
    // rawText가 아니라 sourceText(이스케이프 전 원문)를 비교해야 한다 — 실측 사고
    // (run들, "TENDER MACHINES & SMALL ERRORS" 2회 연속 재현): rawText는 이미
    // latexEscape를 거쳐 "&"가 "\&"로 바뀐 상태라, 이스케이프 안 된 info.title과
    // substring 비교가 백슬래시 하나 때문에 항상 실패해 role이 'custom'으로 남았다.
    const role = reconcileCustomBlockRole(b, sourceText, info)
    let blockFontClass = font_class
    if (font_strategy === 'mixed') {
      if (font_mix_pattern === 'title_serif') blockFontClass = role === 'title' ? 'serif' : 'sans'
      else if (font_mix_pattern === 'title_sans') blockFontClass = role === 'title' ? 'sans' : 'serif'
      else if (font_mix_pattern === 'subtitle_serif') blockFontClass = role === 'subtitle' ? 'serif' : font_class
    }

    return {
      id: b.id || `block_${i}`,
      role,
      layout_mode: layoutMode,
      raw_text: rawText,
      text: lines.join(' \\\\ '),
      x: box.x, y: rowBox.y,
      width: box.width, height: boxHeight,
      text_align: ['left', 'center', 'right'].includes(b.text_align) ? b.text_align : 'left',
      font_size_pt: fontSizePt,
      line_height_pt: lineHeightPt,
      bold: b.bold === true,
      font_class: blockFontClass,
      // blocks 모드에서는 title_effect를 항상 none으로 고정한다.
      // TikZ 글자단위 효과는 슬롯형 단일 제목 블록 전용이라, blocks[]에서 쓰면
      // 여러 블록이 같은 좌표에 겹쳐 렌더링되는 치명적 버그가 발생한다.
      title_effect: 'none',
      title_effect_intensity,
      glyph_unit: ['syllable', 'word'].includes(b.glyph_unit) ? b.glyph_unit : 'syllable',
      glyph_columns: clamp(Math.round(Number(b.glyph_columns) || Math.min(12, Math.max(4, colSpan * 3))), 1, 24),
      glyph_stair: b.glyph_stair === true,
      // 감싸는 괄호 종류(2026-07-22~) — 등록 안 된 값이면 기존 기본값(lenticular=【】)으로.
      glyph_bracket: ['lenticular', 'angle', 'paren', 'square', 'curly'].includes(b.glyph_bracket) ? b.glyph_bracket : 'lenticular',
      edge_clip: b.edge_clip === true,
      rotate_deg: rotateDeg,
      // rule_orientation은 스키마에서 뺐으므로(위 참고) 항상 horizontal — generate.js의
      // buildRuleLatex가 이 필드를 읽으므로 필드 자체는 남겨둔다.
      rule_orientation: 'horizontal',
      color_hex: /^#[0-9a-fA-F]{6}$/.test(String(b.color_hex || '')) ? b.color_hex : null,
    }
  })

  // 형제 블록 충돌 방지: grid_rows를 아무리 키워도 LLM이 결국 같은 y를 여러 블록에
  // 재사용하는 사고가 반복 실측됨(메뉴 항목 15개가 한 y에 뭉친 사고). "2단 레이아웃(같은
  // y, 다른 x)은 정상, 진짜 겹침만 잡아야 한다"는 문제는, x 범위가 실제로 겹치는지로
  // 구분하면 된다 — 2단은 x범위가 안 겹치고, 진짜 겹침(같은 컬럼에 같은 y로 쌓인 여러
  // 항목)은 x범위가 겹친다. y가 빠른 블록부터 훑으며, x범위가 겹치는 이전 블록의 아래로
  // 강제로 밀어낸다. scatter(edge_clip=true) 블록은 의도적 배치이므로 제외.
  const COLLISION_GAP_MM = 2
  const resolveBlockCollisions = ({ pack = false } = {}) => {
    const collisionSorted = blocks
      .map((b, idx) => ({ b, idx }))
      .filter(({ b }) => !b.edge_clip)
      .sort((p, q) => (p.b.y - q.b.y) || (p.idx - q.idx))
    const packBaseY = pack && collisionSorted.length
      ? Math.max(contentTop, Math.min(...collisionSorted.map(({ b }) => b.y)))
      : contentTop
    const placedRects = []
    collisionSorted.forEach(({ b }) => {
      const ax1 = b.x, ax2 = b.x + b.width
      let requiredY = packBaseY
      placedRects.forEach((p) => {
        const overlapsX = ax1 < p.x2 && p.x1 < ax2
        if (!overlapsX) return
        requiredY = Math.max(requiredY, p.y2 + COLLISION_GAP_MM)
      })
      // 일반 모드: AI가 준 y 간격은 최대한 보존하되 겹칠 때만 아래로 민다.
      // pack 모드: 페이지 높이가 부족할 때 큰 빈 간격을 접어 올려 같은 축의 블록을 촘촘히 재배치한다.
      const nextY = pack ? requiredY : Math.max(b.y, requiredY)
      if (Math.abs(nextY - b.y) > 0.05) b.y = round1(nextY)
      placedRects.push({ x1: ax1, x2: ax2, y2: b.y + b.height })
    })
  }
  resolveBlockCollisions()

  // 충돌 방지가 밀어낸 블록이 페이지 아래로 넘치면(콘텐츠가 선언된 판형보다 큰 경우),
  // 아래 "페이지 밖 보정"이 다시 안으로 당겨 충돌을 재현하기 전에 페이지 자체를 늘린다
  // (실측: 늘리지 않으면 meal_header가 213.3까지 밀렸다가 210mm 안으로 당겨져 다시 겹침).
  // 단, 이 시스템은 실제 출판 도서 표지 생성기다 — 900mm까지 늘리면 "책 표지"로서
  // 의미 없는 판형이 나온다(실측: 345mm짜리 "표지" 사고). 표준 도서 판형 상한(H의
  // 원래 클램프 120~320)을 벗어나지 않게 제한한다. 그 이상 넘치면 페이지를 늘리는 게
  // 아니라 콘텐츠/폰트 크기를 줄여야 한다는 신호로 봐야 한다.
  // 2026-07-24~: hBounds[1]=320 하나만으로는 "표준 판형"을 보장하지 못했다(실측:
  // 148×320mm — 비율 2.16:1, 일반 단행본 1:1.3~1:1.6과 동떨어진 세로로 긴 배너형
  // "표지"). 콘텐츠가 넘칠 때 320mm까지는 그냥 다 받아주다 보니, 정작 있어야 할
  // "폰트를 줄여서 정상 비율 안에 욱여넣기" 단계가 한 번도 발동하지 않았다. 폭 대비
  // 최대 비율(1.8배)을 추가로 걸어, 그 이상 늘려야 하는 콘텐츠는 페이지를 더 늘리는
  // 대신 아래 폰트 축소 단계로 넘긴다.
  const growthCapH = Math.min(hBounds[1], W * 1.8)
  let maxBottomMm = blocks.reduce((max, b) => (b.edge_clip ? max : Math.max(max, b.y + b.height)), 0)
  if (maxBottomMm + margin_bottom > H) {
    H = clamp(maxBottomMm + margin_bottom, hBounds[0], growthCapH)
  }
  if (maxBottomMm + margin_bottom > H + 0.1) {
    resolveBlockCollisions({ pack: true })
    maxBottomMm = blocks.reduce((max, b) => (b.edge_clip ? max : Math.max(max, b.y + b.height)), 0)
    if (maxBottomMm + margin_bottom > H) {
      H = clamp(maxBottomMm + margin_bottom, hBounds[0], growthCapH)
    }
  }
  let unresolvedVerticalOverflow = maxBottomMm + margin_bottom > H + 0.1

  // 그 이상 넘치면 "콘텐츠/폰트 크기를 줄여야 한다"고 주석에는 적어놨지만 실제로 줄이는
  // 코드가 없어서, 안 맞는 만큼 블록이 그냥 페이지 밖에 방치되어 화면에서 통째로 잘려
  // 보이지 않는 사고가 실측됨(우측 하단 텍스트 소실). 겹치게 욱여넣는 대신 폰트 크기를
  // 비례로 줄여 실제로 페이지 안에 들어오게 한다 — 블록/컬럼/구분선 개수는 그대로라
  // 기능은 안 줄고 글자만 작아진다.
  if (unresolvedVerticalOverflow) {
    const neededMm = maxBottomMm - contentTop
    const availableMm = H - margin_bottom - contentTop
    const scale = clamp(availableMm / Math.max(1, neededMm), 0.55, 1)
    if (scale < 0.995) {
      blocks.forEach((b) => {
        if (b.layout_mode === 'rule' || b.edge_clip) return
        b.font_size_pt = round1(b.font_size_pt * scale)
        b.line_height_pt = round1(b.line_height_pt * scale)
        b.height = round1(b.height * scale)
      })
      resolveBlockCollisions({ pack: true })
      maxBottomMm = blocks.reduce((max, b) => (b.edge_clip ? max : Math.max(max, b.y + b.height)), 0)
      unresolvedVerticalOverflow = maxBottomMm + margin_bottom > H + 0.1
    }
  }

  // 데칼코마니 width 보정: text_align='right' + absolute_x_mm 조합 블록(좌측 패널)의
  // 오른쪽 끝이 axis(반대쪽 left-aligned 블록의 x)에 딱 맞도록 width를 재계산한다.
  // 현재는 column_span 기반 grid 너비를 그대로 쓰기 때문에 axis를 넘어 침범하는 문제가 있음.
  // 같은 y(±3mm 이내)에 text_align='left' + absolute_x_mm 블록이 있으면 그것을 axis로 삼는다.
  const absLeftBlocks = blocks.filter((b) => b.text_align === 'left' && typeof b.x === 'number' && b.x > 0)
  let widthAdjusted = false
  blocks.forEach((b) => {
    if (b.text_align !== 'right') return
    // absolute_x_mm를 쓴 블록만 (grid 기반이면 x가 margin_left에서 시작하므로 제외)
    const origBlock = safeBlocks.find((s) => s.id === b.id)
    if (!origBlock || typeof origBlock.absolute_x_mm !== 'number') return
    const partner = absLeftBlocks.find((lb) => {
      const lbOrig = safeBlocks.find((s) => s.id === lb.id)
      return lbOrig && typeof lbOrig.absolute_x_mm === 'number' && Math.abs(lb.y - b.y) < 4
    })
    if (partner && partner.x > b.x) {
      const nextWidth = round1(partner.x - b.x)
      if (Math.abs(nextWidth - b.width) > 0.05) widthAdjusted = true
      b.width = nextWidth
    }
  })
  if (widthAdjusted) resolveBlockCollisions({ pack: unresolvedVerticalOverflow })

  // edge_clip=true인 블록은 보정하지 않는다 — scatter 레이아웃에서 지면 가장자리를
  // 넘어 의도적으로 잘리게 하는 효과를 위해 절대 좌표를 그대로 유지한다.
  const correctedBlocks = blocks.map((b) => {
    if (b.edge_clip) return b
    let { x, y } = b
    if (x < 0) x = 0
    if (y < 0) y = 0
    if (x + b.width > W) x = Math.max(0, W - b.width)
    // 위 충돌 방지/pack 뒤에도 콘텐츠가 판형 상한보다 길면 아래쪽으로 일부 넘길 수는 있어도,
    // 여러 블록을 같은 하단 y로 당겨 겹치게 만들지는 않는다.
    if (!unresolvedVerticalOverflow && y + b.height > H) y = Math.max(0, H - b.height)
    // 블록별 color_hex(2026-07-24~ 복원) — 참고 스타일이 "제목은 코랄, 숫자는 주황"처럼
    // 역할/카테고리별 hex를 명시하면 AI가 채운다. 값이 유효한 #RRGGBB가 아니면(위
    // 스키마 검증에서 이미 걸렀지만 이중 안전망) 무시하고 표지 기본 글자색을 쓴다.
    return { ...b, x: round1(x), y: round1(y) }
  })

  // 최종 겹침 안전망: 위의 페이지 경계 보정(x/y를 W/H 안으로 당기는 clamp)이 collision
  // 방지가 이미 밀어낸 블록을 다시 원래 자리 쪽으로 당겨, 그 결과 다른 블록과 다시
  // 겹치는 사고가 실측됨(OV-TT류 — 텍스트끼리 겹쳐 판독 불가). collision 방지는 "같은
  // x범위면 아래로 미는" 방식이라 이 재충돌을 못 잡는다 — 여기서 실제 2D bbox 겹침을
  // 직접 검사해 남아있으면 마지막으로 한 번 더 분리한다. rule/glyph_matrix/edge_clip은
  // 대상에서 제외(구분선·성좌형 배치는 의도된 겹침일 수 있음).
  const OVERLAP_GAP_MM = 2
  const finalTextBlocks = correctedBlocks.filter((b) => b.layout_mode === 'text' && !b.edge_clip)
  for (let i = 0; i < finalTextBlocks.length; i++) {
    for (let j = i + 1; j < finalTextBlocks.length; j++) {
      const a = finalTextBlocks[i]; const c = finalTextBlocks[j]
      const overlapsX = a.x < c.x + c.width && c.x < a.x + a.width
      const overlapsY = a.y < c.y + c.height && c.y < a.y + a.height
      if (overlapsX && overlapsY) {
        const [top, bottom] = a.y <= c.y ? [a, c] : [c, a]
        bottom.y = round1(top.y + top.height + OVERLAP_GAP_MM)
      }
    }
  }

  // 배경색/글자색(2026-07-21~) — 실제 색은 AI가 만들지 않고, 업로드된
  // 데이터셋(src/core/colorPaletteData.json)에서 pickBestColorSet()이
  // 코드로 결정론적으로 고른다 — aiDesign.color_analysis(AI의 장르/분위기 판단)가 있으면
  // 그 분석을 사용해 책의 분위기에 맞는 색을 선택한다.
  const colorAnalysis = aiDesign.color_analysis
  let paper_color_hex = '#FFFFFF'
  let text_color_hex = '#000000'
  if (colorAnalysis?.primary_genre) {
    const picked = pickBestColorSet(colorAnalysis.primary_genre, colorAnalysis)
    if (picked) {
      paper_color_hex = picked.background.hex
      text_color_hex = picked.text.hex
      console.log(`[resolveBlocksLayout] 색 선택: 장르=${colorAnalysis.primary_genre}, 세트="${picked.set_name}", 언급색=[${(colorAnalysis.mentioned_colors || []).join(', ')}], BG=${picked.background.hex}, TEXT=${picked.text.hex}`)
    }
  } else if (colorAnalysis) {
    // color_analysis가 있지만 primary_genre가 없으면 로그
    console.warn(`[resolveBlocksLayout] color_analysis가 장르를 찾지 못함:`, colorAnalysis)
  }
  // 모든 텍스트가 동일한 글자색을 쓴다(제목/부제/저자/출판사 구분 없음) — 저자 전용 색 없음.
  const author_color_hex = text_color_hex

  // LLM이 font_choice_en/kr로 실제 서로 다른 서체(Futura, Gotham, Didot 등)를 고르면
  // block 렌더링(sans/serif 슬롯 중 font_class에 해당하는 쪽)에 그 폰트를 쓴다.
  // 지정이 없거나 목록에 없는 값이면 기존 EN-Sans/EN-Serif 기본값을 그대로 쓴다.
  const chosenEn = FONT_CHOICES_EN[aiDesign.font_choice_en] || null
  const chosenKr = FONT_CHOICES_KR[aiDesign.font_choice_kr] || null
  const block_font_override = (chosenEn || chosenKr) ? {
    class: font_class, // 'sans' 또는 'serif' — 이 클래스 슬롯에만 오버라이드 적용
    en: chosenEn,
    kr: chosenKr,
  } : null

  // 역할별 서체 오버라이드(2026-07-20~) — aiDesign.font_overrides가 있으면 title/subtitle/
  // author/publisher 각각 다른 서체를 쓸 수 있다. 위 block_font_override(클래스 전체 단위)와
  // 달리 역할 하나만 바뀐다. AI가 이 값을 직접 고르는 로직은 3단계 몫 — 여기서는 값이 오면
  // FONT_REGISTRY에서 실제 파일을 찾아 반영만 한다. 존재하지 않는 font_id는 조용히
  // 무시한다(LLM이 없는 이름을 만들어내도 전체 생성이 깨지지 않도록).
  const FONT_OVERRIDE_ROLES = ['title', 'subtitle', 'author', 'publisher']
  const rawRoleFontOverrides = {}
  if (aiDesign.font_overrides && typeof aiDesign.font_overrides === 'object') {
    for (const role of FONT_OVERRIDE_ROLES) {
      const roleSpec = aiDesign.font_overrides[role]
      if (!roleSpec || typeof roleSpec !== 'object') continue
      const kr = roleSpec.kr && FONT_REGISTRY[roleSpec.kr] ? FONT_REGISTRY[roleSpec.kr] : null
      const en = roleSpec.en && FONT_REGISTRY[roleSpec.en] ? FONT_REGISTRY[roleSpec.en] : null
      if (kr || en) rawRoleFontOverrides[role] = { kr, en }
    }
  }
  const role_font_overrides = enforceFontFamilyLimit(rawRoleFontOverrides)
  // custom 역할 블록(라벨/기호/타임스탬프·본문형 목록 등)은 title/subtitle/author/publisher가
  // 아니라서 role_font_overrides에 자기 자리가 없다 — 예전엔 이 때문에 무조건 기본
  // BlockSansFontSet/BlockSerifFontSet으로 렌더링됐고, "모든 글자를 서체 하나로" 같은 통일
  // 지시가 있어도 custom 블록만 조용히 이탈해 실제로는 서체가 3~4종으로 늘어나는 사고가
  // 반복됐다(실측: run_20260724_123316 — 커서/시각/시스템문구 3블록 이탈; run_20260724_124753 —
  // 표지 본문 대부분을 차지하는 01~06 목록 블록 전체가 이탈해 지정한 designhouseOTFLight가
  // 거의 안 보이는 표지가 나옴).
  // custom 블록이 항상 title과 같은 서체를 원하는 건 아니다(좌표·캡션류 장식 텍스트는
  // 의도적으로 다른 서체일 수 있음) — 그래서 두 가지 신호 중 하나라도 있으면 물려준다.
  // (1) AI가 unify_custom_with_title을 명시적으로 켰을 때.
  // (2) title/subtitle/author/publisher 4개 역할이 이미 전부 같은 서체로 귀결됐을 때 —
  //     이건 AI가 플래그를 깜빡 잊었어도 "표지 전체를 한 서체로" 의도가 이미 결과에
  //     드러난 것이므로, custom만 따로 남겨두면 오히려 결과가 지시와 어긋난다.
  const overrideRoleOrder = ['title', 'subtitle', 'author', 'publisher']
  const allRolesUnified = overrideRoleOrder.every((role) => role_font_overrides[role]) && ['kr', 'en'].every((script) => {
    const ids = overrideRoleOrder.map((role) => role_font_overrides[role]?.[script]?.font_id ?? null)
    return new Set(ids).size === 1
  })
  if ((aiDesign.unify_custom_with_title === true || allRolesUnified) && role_font_overrides.title) {
    role_font_overrides.custom = { ...role_font_overrides.title }
  }
  const blocksWithFontOverrides = correctedBlocks.map((b) => (
    role_font_overrides[b.role] ? { ...b, role_font_override_active: true } : b
  ))
  const finalBlocks = fixMixedScriptBlocks(blocksWithFontOverrides)
  validateTitleCompleteness(info.title, finalBlocks)

  return {
    width_mm: W, height_mm: H,
    margin_top, margin_bottom, margin_left, margin_right,
    grid_columns, grid_rows, baseline_grid,
    font_class, letter_spacing, font_strategy, font_mix_pattern,
    paper_color_pantone: 'PANTONE White', paper_color_hex,
    text_color_hex, author_color_hex,
    font_family_kr: chosenKr ? aiDesign.font_choice_kr : fontPick.kr,
    font_family_en: chosenEn ? aiDesign.font_choice_en : fontPick.en,
    block_font_override,
    role_font_overrides,
    fonts_dir: '.',
    // generate.js의 elementFontTokens('title')가 문서 전역 \setmainfont/\setCJKmainfont를
    // 이 필드로 정한다(슬롯형 시절의 흔적) — blocks 모드에서도 안 채우면 항상 sans로
    // 고정돼 AI가 고른 font_class(serif/sans)가 무시되는 사고가 난다.
    font_class_title: font_class,
    blocks: finalBlocks,
  }
}

export default resolveParams
