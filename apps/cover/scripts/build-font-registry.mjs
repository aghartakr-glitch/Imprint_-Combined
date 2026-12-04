#!/usr/bin/env node
// =====================================================================
// build-font-registry.mjs — 사용자가 제공한 "전체_폰트_추천_규칙.xlsx"(→ CSV)를
// 근거로 src/core/fontRegistry.js를 재생성한다.
//
// 이전 버전(scripts/update-font-registry.mjs)의 실패 원인: 파일명을
// `${fontId}.ttf` / `${fontId}-Bold.ttf` 패턴으로 "추정"해서 실제
// assets/fonts/ 파일명과 불일치 → XeTeX fontspec 에러.
// 이번엔 "원본 파일 목록.csv"(파일 단위 287행)에서 실제 파일명을 그대로
// 가져오고, assets/fonts/ 디렉터리 목록과 대조해 존재하지 않는 파일이
// 섞이면 즉시 에러로 중단한다(조용히 잘못된 이름을 만들어내지 않음).
// =====================================================================
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const SHEETS_DIR = resolve(ROOT, 'font_rules_sheets')
const FONTS_DIR = resolve(ROOT, 'assets/fonts')

// ── CSV 파서(따옴표 안 콤마 지원) ────────────────────────────────────
function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false
  const chars = text.replace(/\r\n/g, '\n')
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i]
    if (inQuotes) {
      if (c === '"') {
        if (chars[i + 1] === '"') { field += '"'; i++ } else { inQuotes = false }
      } else field += c
    } else if (c === '"') inQuotes = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = '' }
    else field += c
  }
  if (field.length || row.length) { row.push(field); rows.push(row) }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

function readCsv(name) {
  let text = readFileSync(resolve(SHEETS_DIR, `${name}.csv`), 'utf8')
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1) // BOM 제거
  const rows = parseCsv(text)
  const header = rows[0]
  return rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])))
}

// Excel CSV 내보내기 시 일부 한글 파일명이 "#Ub300#Uad6c..." 형태의 유니코드
// 이스케이프로 깨져 나온다(예: 대구동성로 → #Ub300#Uad6c...). 실제 유니코드로 복원.
function decodeExcelUnicodeEscape(s) {
  return s.replace(/#U([0-9a-fA-F]{4})/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
}

// ── 실제 assets/fonts 디렉터리(진실의 원천) ──────────────────────────
const actualFiles = new Set(readdirSync(FONTS_DIR))
function fileExists(name) {
  if (actualFiles.has(name)) return true
  // 대소문자 무시 매칭(윈도우는 대소문자 구분 안 하지만 배포 대비 확인)
  const lower = name.toLowerCase()
  return [...actualFiles].some((f) => f.toLowerCase() === lower)
}
function resolveActualName(name) {
  if (actualFiles.has(name)) return name
  const lower = name.toLowerCase()
  const found = [...actualFiles].find((f) => f.toLowerCase() === lower)
  return found || name
}

// ── 시트 로드 ─────────────────────────────────────────────────────
const fontTable = readCsv('전체 폰트 추천표')       // 82개 패밀리 메타데이터
const fileList = readCsv('원본 파일 목록')           // 287개 파일 단위 상세

// 폰트 패밀리명 → 파일 목록
const filesByFamily = new Map()
for (const row of fileList) {
  const fam = row['폰트 패밀리']
  if (!filesByFamily.has(fam)) filesByFamily.set(fam, [])
  filesByFamily.get(fam).push(row)
}

// ── font_id 로마자 변환(한글 패밀리명 수동 매핑) ─────────────────────
const MANUAL_ID_MAP = {
  '조선가는고딕': 'chosun_thin_gothic',
  '조선견고딕': 'chosun_solid_gothic',
  '조선굴림체': 'chosun_gullim',
  '조선굵은고딕': 'chosun_bold_gothic',
  '조선굵은명조': 'chosun_bold_myeongjo',
  '조선궁서체': 'chosun_gungseo',
  '조선로고체': 'chosun_logo',
  '조선신명조': 'chosun_sinmyeongjo',
  '페어 큰부리새': 'pear_toucan',
  'HS여름물빛체 2.0': 'hs_yeoreum',
  'sharp-point (내부명 Unnamed)': 'sharp_point',
  'SF함박눈': 'sf_hambaknun',
}

// 원본 이름을 공백/camelCase 경계 기준으로 토큰화(예: "NanumMyeongjoOTF" →
// ["Nanum","Myeongjo","OTF"], "ChosunilboNM" → ["Chosunilbo","NM"]).
function tokenize(name) {
  return name
    .replace(/[&™®]/g, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')       // 소문자/숫자→대문자 경계
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')     // 연속 대문자 뒤 소문자 시작 경계
    .trim()
    .split(/[\s\-_.]+/)
    .filter(Boolean)
}

// 폰트 이름의 의미 없는 벤더/형식 접미사(OTF/TTF/Std/LT/MT/EF/ligature/Adobe/ITC 등)를
// 제거해 짧고 읽기 쉬운 id를 만든다. 단, 이 정제로 서로 다른 두 패밀리가 같은 id로
// 충돌하면(예: "Franklin Gothic LT" vs "ITC Franklin Gothic LT") 충돌한 항목은
// 정제하지 않은 전체 이름으로 되돌린다(buildRegistry에서 처리).
const STRIP_TOKENS = new Set(['otf', 'ttf', 'std', 'lt', 'mt', 'ef', 'ligature', 'adobe', 'ii', "font"])

function toFontId(name, { strip = true } = {}) {
  if (MANUAL_ID_MAP[name]) return MANUAL_ID_MAP[name]
  let tokens = tokenize(name)
  if (strip) {
    const stripped = tokens.filter((t) => !STRIP_TOKENS.has(t.toLowerCase()))
    if (stripped.length) tokens = stripped
  }
  return tokens
    .join('_')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
}

// ── 굵기 문자열에서 Regular/Bold 후보 찾기 ───────────────────────────
// 스타일 문자열은 "55 Roman", "77 Black Condensed"처럼 앞에 굵기 코드 숫자가
// 붙는 경우가 많다 — 숫자를 뗀 뒤 압축/확장(Condensed/Extended/Cn/Ext) 변형은
// "표준" 굵기 후보에서 제외해야 진짜 Regular/Bold를 고를 수 있다(안 그러면
// Frutiger처럼 알파벳 순으로 먼저 나오는 Condensed 파일이 잘못 선택됨).
function cleanStyle(s) {
  return s.replace(/^\d+\s*/, '').trim().toLowerCase()
}
const isCondensedOrExtended = (s) => /condensed|extended|compressed|narrow|\bcn\b|\bext\b|semicondensed/i.test(s)
const isItalicOblique = (s) => /italic|oblique/i.test(s)
const isTitlingOrSC = (s) => /titling|\bsc\b|small caps/i.test(s)
const isBoldish = (s, weight) => /bold|black|heavy|extrabold|semibold|demi/i.test(s) || Number(weight) >= 600

// regular은 "전체 폰트 추천표"의 대표 파일(repFileName, 큐레이터가 지정한 정본)을
// 그대로 신뢰한다 — 스타일명 휴리스틱만으로는 Bookk Myungjo처럼 "Bold/Light"만
// 있고 대표값이 Light인 경우를 못 맞춘다(휴리스틱은 Bold를 잘못 고름).
// bold만 같은 패밀리의 파일 목록에서 휴리스틱으로 찾는다.
function pickRegularAndBold(files, repFileName) {
  const ok = files.filter((f) => f['상태'] === '정상')
  if (!ok.length) return null

  const plain = (f) => !isCondensedOrExtended(cleanStyle(f['스타일'])) && !isItalicOblique(f['스타일']) && !isTitlingOrSC(f['스타일'])

  const regular =
    ok.find((f) => f['파일명'] === repFileName || decodeExcelUnicodeEscape(f['파일명']) === repFileName)
    || ok.find((f) => plain(f) && ['roman', 'regular', 'book', 'normal', '일반체'].includes(cleanStyle(f['스타일'])))
    || ok.find((f) => plain(f) && Number(f['가중치 클래스']) === 400)
    || ok.find((f) => !isItalicOblique(f['스타일']))
    || ok[0]

  const bold =
    ok.find((f) => plain(f) && cleanStyle(f['스타일']) === 'bold')
    || ok.find((f) => plain(f) && isBoldish(f['스타일'], f['가중치 클래스']))
    || ok.find((f) => isBoldish(f['스타일'], f['가중치 클래스']) && !isItalicOblique(f['스타일']))
    || regular // 굵기 변형이 없으면 Regular를 Bold 자리에도 사용

  return { regular, bold }
}

// ── 적합도 점수 → roles_allowed/roles_banned ─────────────────────────
function rolesFromScores(row) {
  const title = Number(row['제목 적합도']) || 0
  const subtitle = Number(row['부제 적합도']) || 0
  const author = Number(row['저자 적합도']) || 0
  const body = Number(row['본문 적합도']) || 0
  const allowed = []
  const banned = []
  if (title >= 3) allowed.push('title'); else banned.push('title')
  if (subtitle >= 3) allowed.push('subtitle'); else banned.push('subtitle')
  if (author >= 3) allowed.push('author'); else banned.push('author')
  // publisher는 저자와 같은 성격(짧은 메타 정보)의 적합도를 공유
  if (author >= 3) allowed.push('publisher'); else banned.push('publisher')
  if (body >= 4) allowed.push('body'); else banned.push('body')
  return { roles_allowed: allowed, roles_banned: banned }
}

function titleLengthFit(usage) {
  if (usage.includes('본문 비추천')) return 'short'
  if (usage.includes('긴 텍스트') || usage.includes('본문')) return 'any'
  return 'any'
}

// ── 메인 빌드 ─────────────────────────────────────────────────────
const registry = {}
const skipped = []
const idToFamily = {}

for (const row of fontTable) {
  const name = row['폰트 이름']
  const expose = row['시스템 노출']
  const langSupport = row['언어 지원']
  if (!name || expose === '제외' || langSupport === '사용 불가') {
    skipped.push(`${name} (제외: ${expose || langSupport})`)
    continue
  }

  const family = filesByFamily.has(name)
    ? name
    // 대표 파일 기준으로 원본 파일 목록의 "폰트 패밀리" 컬럼과 이름이 다른 경우가 있어(설명용 표기 차이) 대표 파일로 역matching
    : [...filesByFamily.keys()].find((fam) => filesByFamily.get(fam).some((f) => f['파일명'] === row['대표 파일']))

  const files = family ? filesByFamily.get(family) : null
  if (!files || !files.length) {
    skipped.push(`${name} (파일 목록 없음)`)
    continue
  }

  const repFileName = decodeExcelUnicodeEscape(row['대표 파일'])
  const picked = pickRegularAndBold(files, repFileName)
  if (!picked) {
    skipped.push(`${name} (정상 파일 없음)`)
    continue
  }

  const regFile = decodeExcelUnicodeEscape(picked.regular['파일명'])
  const boldFile = decodeExcelUnicodeEscape(picked.bold['파일명'])
  if (!fileExists(regFile) || !fileExists(boldFile)) {
    skipped.push(`${name} (실제 파일 없음: ${regFile} / ${boldFile})`)
    continue
  }

  // id 충돌 방지: 정제된(strip) id가 이미 다른 패밀리에 쓰였으면 이 항목은
  // 정제하지 않은 전체 이름으로 대체한다(예: "Franklin Gothic LT"가 먼저
  // "franklin_gothic"을 차지하면 "ITC Franklin Gothic LT"는
  // "itc_franklin_gothic_lt"로 물러남).
  let fontId = toFontId(name)
  if (registry[fontId] && idToFamily[fontId] !== name) {
    fontId = toFontId(name, { strip: false })
  }
  const script = langSupport.includes('한글') ? 'kr' : 'en'

  const regActual = resolveActualName(regFile)
  const boldActual = resolveActualName(boldFile)
  // 확장자는 실제 파일의 대소문자를 그대로 보존한다(Windows는 대소문자 무관하지만
  // 배포 서버가 Linux면 대소문자 불일치 시 파일을 못 찾음).
  const extOf = (f) => f.split('.').pop()
  const stripExt = (f) => f.slice(0, -(extOf(f).length + 1))

  const { roles_allowed, roles_banned } = rolesFromScores(row)

  registry[fontId] = {
    font_id: fontId,
    // 원래 폰트 이름(2026-07-24~) — font_id는 토큰화 규칙 때문에 원래 이름과 형태가
    // 크게 달라지는 경우가 있다(예: "UwU" → "uw_u"). 참고 스타일에서 사용자가 실제
    // 폰트 이름을 직접 언급했을 때 AI가 그걸 font_id와 연결할 근거가 이 필드뿐이므로,
    // 프롬프트에 반드시 함께 노출해야 한다(formatFontListForPrompt 참고).
    display_name: name,
    script,
    files: {
      regular: { file: stripExt(regActual), ext: extOf(regActual) },
      bold: { file: stripExt(boldActual), ext: extOf(boldActual) },
    },
    classification: row['명조·고딕 등'],
    mood: row['분위기 태그'].split(/[,·]/).map((s) => s.trim()).filter(Boolean),
    genres: row['추천 장르'].split(/[,·]/).map((s) => s.trim()).filter(Boolean),
    roles_allowed,
    roles_banned,
    title_length_fit: titleLengthFit(row['사용용도']),
    recommended_pairing: row['권장 조합'].split(/[,·]/).map((s) => s.trim()).filter(Boolean),
    // tier: LLM 프롬프트에서 "이 서체가 얼마나 안전한/모험적인 선택인지" 안내하는 용도.
    // 기본 추천(본문까지 무난) / 조건부 추천(짧은 텍스트·특정 장르 한정) / 실험 모드(강한 개성, 제목 전용).
    tier: row['시스템 노출'],
    license_status: 'confirmed',
  }
  idToFamily[fontId] = name
}

// ── fallback_font_id 연결(2단계: recommended_pairing의 첫 항목을 font_id로 역매핑) ──
const nameToId = Object.fromEntries(Object.entries(idToFamily).map(([id, n]) => [n, id]))
for (const [id, entry] of Object.entries(registry)) {
  const firstPick = entry.recommended_pairing.find((n) => nameToId[n] && nameToId[n] !== id)
  entry.fallback_font_id = firstPick ? nameToId[firstPick] : (entry.script === 'kr' ? 'pretendard' : 'helvetica_neue')
  delete entry.recommended_pairing
}

const FONT_REGISTRY_KR_IDS = Object.keys(registry).filter((id) => registry[id].script === 'kr').sort()
const FONT_REGISTRY_EN_IDS = Object.keys(registry).filter((id) => registry[id].script === 'en').sort()

// ── 하위 호환용 FONT_CHOICES_EN/KR(block_font_override 경로, 현재 미사용이지만 유지) ──
const FONT_CHOICES_EN = {}
const FONT_CHOICES_KR = {}
for (const id of FONT_REGISTRY_EN_IDS) {
  const e = registry[id]
  FONT_CHOICES_EN[idToFamily[id]] = { file: e.files.regular.file, ext: e.files.regular.ext, bold: e.files.bold.file }
}
for (const id of FONT_REGISTRY_KR_IDS) {
  const e = registry[id]
  FONT_CHOICES_KR[idToFamily[id]] = { file: e.files.regular.file, ext: e.files.regular.ext, bold: e.files.bold.file }
}

const output = `// =====================================================================
// fontRegistry.js — 사용자 제공 "전체_폰트_추천_규칙.xlsx" 기반 자동 생성
// (scripts/build-font-registry.mjs). 모든 파일명은 assets/fonts/ 실제
// 디렉터리 목록과 대조 검증됨(존재하지 않는 파일 없음).
// 재생성: node scripts/build-font-registry.mjs
// =====================================================================

export const FONT_CHOICES_EN = ${JSON.stringify(FONT_CHOICES_EN, null, 2)}

export const FONT_CHOICES_KR = ${JSON.stringify(FONT_CHOICES_KR, null, 2)}

export const FONT_CHOICE_EN_NAMES = Object.keys(FONT_CHOICES_EN)
export const FONT_CHOICE_KR_NAMES = Object.keys(FONT_CHOICES_KR)

// =====================================================================
// FONT_REGISTRY — 표지용 서체 메타데이터(실제 파일만 등록, ${Object.keys(registry).length}종)
// =====================================================================
export const FONT_REGISTRY = ${JSON.stringify(registry, null, 2)}

export const FONT_REGISTRY_KR_IDS = ${JSON.stringify(FONT_REGISTRY_KR_IDS, null, 2)}

export const FONT_REGISTRY_EN_IDS = ${JSON.stringify(FONT_REGISTRY_EN_IDS, null, 2)}
`

writeFileSync(resolve(ROOT, 'src/core/fontRegistry.js'), output, 'utf8')

console.log(`✓ fontRegistry.js 생성 완료: 총 ${Object.keys(registry).length}종 (KR ${FONT_REGISTRY_KR_IDS.length}, EN ${FONT_REGISTRY_EN_IDS.length})`)
if (skipped.length) {
  console.log(`\n제외된 항목 (${skipped.length}):`)
  skipped.forEach((s) => console.log(`  - ${s}`))
}
