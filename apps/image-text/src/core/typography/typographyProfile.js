// 타이포 프로필: 본문 크기·행간·제목 계열 크기·서체 계열을 한 묶음으로 정한다.
// 예전에는 9/15pt와 고정 제목 크기, Noto Sans KR 하나뿐이어서 어떤 입력에도 같은 인상이 나왔다.
//
// 근거(Text 앱의 슬기와 민 사례 252건 집계):
//   본문 크기 6~17pt, 중앙값 9pt (9pt 81건, 10pt 59건, 9.5pt 24건, 8.5pt 19건, 8pt 18건)
//   행간/크기 비율 중앙값 약 1.6
//   서체 분류: 명조 계열이 장르에 따라 20~80% (문학 80%, 아트이론·비평 71%)
// 제목 계열은 사례 DB에 값이 없어서, 본문 크기에 비율(스케일)을 곱해 계산한다.
// 이 파일은 브라우저와 Node 양쪽에서 쓸 수 있어야 하므로 Node 전용 API를 쓰지 않는다.

import CASES from '../../data/sulkimin_typography_cases.json' with { type: 'json' }

const round05 = (v) => Math.round(v * 2) / 2
const clamp = (v, min, max) => Math.min(max, Math.max(min, v))

// 서체 계열 → 실제 글꼴 파일(assets/fonts). 파일이 없는 서체는 목록에 넣지 않는다.
export const FONT_FAMILIES = Object.freeze({
  sans: Object.freeze({
    label: 'Noto Sans KR', idml: 'Noto Sans KR',
    regular: 'NotoSansKR-Regular', bold: 'NotoSansKR-Bold', ext: 'ttf',
  }),
  serif: Object.freeze({
    label: 'Gowun Batang', idml: 'Gowun Batang',
    regular: 'GowunBatang-Regular', bold: 'GowunBatang-Bold', ext: 'ttf',
  }),
})

// 이름 붙은 프리셋. classic 은 예전 고정값(9/15pt, 제목 28/36)과 같다 — 프로필이 없을 때의 기본이다.
const PRESET_DEFS = Object.freeze({
  classic: { bodyPt: 9, leadingPt: 15, scale: 1.333, body: 'sans', heading: 'sans', label: 'Classic Sans' },
  'compact-sans': { bodyPt: 8.5, leadingPt: 13.5, scale: 1.25, body: 'sans', heading: 'sans', label: 'Compact Sans' },
  'airy-sans': { bodyPt: 10, leadingPt: 16.5, scale: 1.333, body: 'sans', heading: 'sans', label: 'Airy Sans' },
  'editorial-serif': { bodyPt: 9.5, leadingPt: 15.5, scale: 1.25, body: 'serif', heading: 'sans', label: 'Editorial Serif + Sans heads' },
  'literary-serif': { bodyPt: 10, leadingPt: 16.5, scale: 1.2, body: 'serif', heading: 'serif', label: 'Literary Serif' },
  'dense-serif': { bodyPt: 8.5, leadingPt: 13.5, scale: 1.25, body: 'serif', heading: 'sans', label: 'Dense Serif + Sans heads' },
})

export const TYPOGRAPHY_PRESET_IDS = Object.freeze(Object.keys(PRESET_DEFS))

// classic 만 예전 값을 그대로 쓴다(제목 28/36, 섹션 14/19 …). 나머지는 스케일로 계산한다.
const CLASSIC_ROLES = Object.freeze({
  titlePt: 28, titleLeadingPt: 36,
  sectionPt: 14, sectionLeadingPt: 19,
  caseKoPt: 11, caseKoLeadingPt: 15,
  caseEnPt: 10, caseEnLeadingPt: 14,
  creditPt: 7, creditLeadingPt: 9,
  captionPt: 6.5, captionLeadingPt: 8,
  folioPt: 9, folioLeadingPt: 11,
  runningHeadPt: 8, runningHeadLeadingPt: 10,
})

export function buildTypographyProfile(id = 'classic') {
  const d = PRESET_DEFS[id] ?? PRESET_DEFS.classic
  const realId = PRESET_DEFS[id] ? id : 'classic'
  const b = d.bodyPt
  const lead = (pt) => Math.ceil(pt * 1.3)
  const roles = realId === 'classic'
    ? { ...CLASSIC_ROLES }
    : {
        titlePt: Math.round(b * d.scale ** 4), titleLeadingPt: lead(Math.round(b * d.scale ** 4)),
        sectionPt: round05(b * d.scale ** 2), sectionLeadingPt: lead(round05(b * d.scale ** 2)),
        caseKoPt: round05(b * d.scale), caseKoLeadingPt: lead(round05(b * d.scale)),
        caseEnPt: round05(b * 1.1), caseEnLeadingPt: lead(round05(b * 1.1)),
        creditPt: round05(b * 0.78), creditLeadingPt: Math.ceil(b),
        captionPt: round05(b * 0.72), captionLeadingPt: Math.ceil(b * 0.9),
        folioPt: b, folioLeadingPt: Math.ceil(b * 1.2),
        runningHeadPt: round05(b * 0.9), runningHeadLeadingPt: Math.ceil(b * 1.1),
      }
  return {
    id: realId,
    label: d.label,
    bodyPt: b,
    bodyLeadingPt: d.leadingPt,
    scale: d.scale,
    bodyFamily: d.body,
    headingFamily: d.heading,
    ...roles,
  }
}

export const DEFAULT_TYPOGRAPHY = Object.freeze(buildTypographyProfile('classic'))

// 간단한 문자열 해시 → 0~1 (같은 입력이면 같은 값, 재현 가능)
function hash01(str) {
  let h = 2166136261
  for (const ch of String(str)) h = Math.imul(h ^ ch.codePointAt(0), 16777619)
  return ((h >>> 0) % 10000) / 10000
}

// ── 사례 기반 생성 ──────────────────────────────────────────────
// 'auto' 는 슬기와 민 도서 한 권의 값(본문 크기·행간·서체 계열·소제목·각주·면주·쪽번호)을 가져오고,
// 아래 기본 규칙을 벗어나는 값은 쓰지 않거나 범위 안으로 맞춘다.
//   본문 7.5~11pt, 행간 비율 1.4~2.0 (벗어나는 사례는 통째로 제외)
//   제목 > 섹션 > 케이스 제목 > 본문, 제목은 36pt 이하
//   캡션·크레딧·면주는 본문 이하이면서 6pt 이상, 쪽번호는 6.5pt ~ 본문+1pt
// 제목 크기는 사례에 없어서 타이포 비율(스케일)로 계산한다. 자간은 아직 적용하지 않는다.
const SCALES = Object.freeze([1.2, 1.25, 1.333, 1.414, 1.5])

export function usableCases() {
  return CASES.filter((c) => c.body >= 7.5 && c.body <= 11 && c.leading / c.body >= 1.4 && c.leading / c.body <= 2)
}

export function profileFromCase(c, scale = 1.333) {
  const b = c.body
  const lead = (pt) => Math.ceil(pt * 1.3)
  const small = (value, fallback) => clamp(round05(value ?? fallback), 6, b)
  // 소제목 값이 본문보다 충분히 크고 지나치지 않으면 사례 값을, 아니면 스케일로 계산한다.
  const sectionPt = c.sub >= b * 1.2 && c.sub <= 18 ? c.sub : round05(b * scale ** 2)
  const caseKoPt = clamp(round05(Math.sqrt(b * sectionPt)), b + 0.5, sectionPt - 0.5)
  const titlePt = clamp(Math.round(sectionPt * scale ** 2), Math.ceil(sectionPt) + 3, 36)
  const captionPt = small(c.foot === null ? null : c.foot - 0.5, b * 0.72)
  const creditPt = small(c.foot, b * 0.78)
  const runningHeadPt = small(c.running, b * 0.9)
  const folioPt = clamp(round05(c.folio ?? b), 6.5, b + 1)
  return {
    id: `case-${c.n}`,
    label: `${c.title} 참고`,
    sourceTitle: c.title,
    bodyPt: b,
    bodyLeadingPt: c.leading,
    scale,
    bodyFamily: c.bodyFamily,
    headingFamily: c.headingFamily,
    titlePt, titleLeadingPt: lead(titlePt),
    sectionPt, sectionLeadingPt: lead(sectionPt),
    caseKoPt, caseKoLeadingPt: lead(caseKoPt),
    caseEnPt: clamp(round05(b * 1.1), b, caseKoPt), caseEnLeadingPt: lead(clamp(round05(b * 1.1), b, caseKoPt)),
    creditPt, creditLeadingPt: Math.ceil(creditPt * 1.3),
    captionPt, captionLeadingPt: Math.ceil(captionPt * 1.25),
    folioPt, folioLeadingPt: Math.ceil(folioPt * 1.2),
    runningHeadPt, runningHeadLeadingPt: Math.ceil(runningHeadPt * 1.25),
  }
}

// 글이 길면 작은 본문, 짧으면 너무 작지 않은 본문의 사례 안에서 고른다.
const BODY_RANGE = Object.freeze({ long: [7.5, 9.5], medium: [8, 10.5], short: [9, 11] })

/**
 * 입력 조건과 시드로 타이포를 정한다. 같은 (조건, 시드)는 항상 같은 결과.
 * preset 이 'auto' 가 아니고 알려진 id면 그 프리셋을 그대로 쓴다.
 */
export function pickTypographyProfile({ preset = 'auto', textDensity = 'medium', imageCount = 0, seed = '' } = {}) {
  if (preset && preset !== 'auto' && PRESET_DEFS[preset]) return buildTypographyProfile(preset)
  const [min, max] = BODY_RANGE[textDensity] ?? BODY_RANGE.medium
  const pool = usableCases().filter((c) => c.body >= min && c.body <= max)
  const key = `${seed}|${textDensity}|${imageCount}`
  const c = pool[Math.floor(hash01(key) * pool.length)]
  return profileFromCase(c, SCALES[Math.floor(hash01(`scale|${key}`) * SCALES.length)])
}

// buildLatex 의 템플릿 치환 값으로 바꾼다.
export function profileToTemplateValues(p) {
  const body = FONT_FAMILIES[p.bodyFamily]
  const head = FONT_FAMILIES[p.headingFamily]
  return {
    BODY_FONT_FILE_EN: body.regular, BODY_FONT_FILE_KR: body.regular,
    BODY_FONT_FILE_BOLD: body.bold, BODY_FONT_FILE_KR_BOLD: body.bold, BODY_FONT_FILE_EXT: body.ext,
    HEADING_FONT_FILE_EN: head.regular, HEADING_FONT_FILE_KR: head.regular,
    HEADING_FONT_FILE_BOLD: head.bold, HEADING_FONT_FILE_KR_BOLD: head.bold, HEADING_FONT_FILE_EXT: head.ext,
    BODY_FONT_SIZE: p.bodyPt, BODY_LEADING: p.bodyLeadingPt,
    TITLE_FONT_SIZE: p.titlePt, TITLE_LEADING: p.titleLeadingPt,
    SECTION_SIZE: p.sectionPt, SECTION_LEADING: p.sectionLeadingPt,
    CASE_KO_SIZE: p.caseKoPt, CASE_KO_LEADING: p.caseKoLeadingPt,
    CASE_EN_SIZE: p.caseEnPt, CASE_EN_LEADING: p.caseEnLeadingPt,
    CREDIT_SIZE: p.creditPt, CREDIT_LEADING: p.creditLeadingPt,
    CAPTION_SIZE: p.captionPt, CAPTION_LEADING: p.captionLeadingPt,
    FOLIO_SIZE: p.folioPt, FOLIO_LEADING: p.folioLeadingPt,
    RUNNING_HEAD_SIZE: p.runningHeadPt, RUNNING_HEAD_LEADING: p.runningHeadLeadingPt,
    RUNNING_HEAD_ITALIC_SIZE: round05(p.runningHeadPt * 0.94), RUNNING_HEAD_ITALIC_LEADING: p.runningHeadLeadingPt - 1,
    RUNNING_HEAD_CAPS_SIZE: round05(p.runningHeadPt * 0.88), RUNNING_HEAD_CAPS_LEADING: p.runningHeadLeadingPt - 1,
  }
}
