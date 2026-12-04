// =====================================================================
// Imprint(Cover) — 표지 산출물 생성 (순수 함수, 의존성 없음)
// resolveParams 가 만든 수치 params + 사용자 info 로
//   cover_style.sty / cover.tex / cover_content.txt / input.json /
//   output.json / experiment_log.md 의 "문자열"을 생성한다.
// 템플릿은 인자로 받는다(브라우저=?raw import, Node=fs.readFile) → 테스트 용이.
// 파일 쓰기/다운로드는 호출자(App.jsx, scripts/generate.mjs)가 담당.
// =====================================================================

// LaTeX 특수문자 이스케이프
export function latexEscape(s) {
  if (s == null) return ''
  return String(s)
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([&%$#_{}])/g, '\\$1')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}')
    // ● (U+25CF)는 지금 쓰는 EN-Sans-Regular에 글리프가 없어 빈 사각형(tofu box)으로
    // 깨지는 게 실측됨. 폰트 글리프에 기대지 않고 항상 렌더링되도록 TikZ로 직접 그린
    // 채운 원으로 치환한다(이미 tikz 패키지 로드돼 있음). 마지막 단계에 둬야 여기서
    // 삽입한 백슬래시가 위 단계들에 의해 다시 이스케이프되지 않는다.
    .replace(/●/g, '\\tikz[baseline=-0.4ex]{\\fill (0,0) circle (1.1pt);}')
}

// 한글은 음절 단위로도 줄바꿈이 "기술적으로" 가능하지만, 표지 타이포그래피에서는
// 어절(단어) 경계에서 끊는 것이 관례 — LaTeX의 기본 CJK 줄바꿈에 맡기면 "표면들"이
// "표" / "면들"처럼 음절 중간에서 끊겨 부자연스럽다. 어절 단위로 직접 줄을 나눠 강제한다.
// 배열로 반환해서 호출자가 줄 수(높이 추정)와 렌더링 문자열(join) 둘 다 같은 계산에서
// 얻게 한다 — 추정과 실제 렌더링이 서로 다른 계산식을 쓰면 어긋나는 사고가 난다(경험상).
export function wrapByWordLines(text, fontSizePt, blockWidthMm, letterSpacing = 0, isBold = false) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  const blockWidthPt = blockWidthMm / CharMetrics.MM_PER_PT
  const spacingFactor = 1 + Math.max(0, letterSpacing) / 1000
  // 볼드 글리프는 같은 폰트 크기에서도 레귤러보다 실제로 더 넓게 렌더링된다(실측: 48.4pt
  // bold serif에서 "SMALL ERRORS"가 폭 안에 들어간다고 추정됐지만 실제 XeLaTeX 렌더링은
  // 더 넓어 다시 줄바꿈됨 — 추정 줄 수(2줄)와 실제 줄 수(3줄)가 어긋나 블록 높이가
  // 부족해져 다음 블록과 겹치는 사고로 이어짐). 볼드일 때 폭 추정에 소폭 가산치를 둔다.
  const boldFactor = isBold ? 1.15 : 1
  const fits = (s) => CharMetrics.measureWidthPt(s, fontSizePt, spacingFactor * boldFactor) <= blockWidthPt

  const lines = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (!fits(candidate) && current) {
      lines.push(current)
      current = word
    } else {
      current = candidate
    }
  }
  if (current) lines.push(current)

  // 고아 줄(widow) 방지(2026-07-21~): 마지막 줄에 단어가 하나만 남으면("한 글자만
  // 다음 줄로 넘어가는" 것과 같은 문제) 그 앞줄의 마지막 단어를 끌어내려 최소 2단어로
  // 만든다. 폭에 안 들어가면(끌어내려도 넘침) 그대로 둔다 — 억지로 합쳐서 더 나쁜
  // 줄바꿈을 만들지 않는다.
  if (lines.length >= 2) {
    const lastWords = lines[lines.length - 1].split(' ')
    if (lastWords.length === 1) {
      const prevWords = lines[lines.length - 2].split(' ')
      if (prevWords.length >= 2) {
        const pulled = prevWords[prevWords.length - 1]
        const candidate = `${pulled} ${lastWords[0]}`
        if (fits(candidate)) {
          lines[lines.length - 2] = prevWords.slice(0, -1).join(' ')
          lines[lines.length - 1] = candidate
        }
      }
    }
  }
  return lines
}

function wrapByWord(text, fontSizePt, blockWidthMm) {
  return wrapByWordLines(text, fontSizePt, blockWidthMm).join(' \\\\ ')
}

// === 제목 글자단위 효과(title_effect) ============================================
// "단어 1개씩" 같은 줄바꿈 자유로는 표현이 안 되는 요청들(자간 그라데이션, 세로로
// 늘어지는 글자, 들쭉날쭉한 베이스라인, 흩뿌려진 배치)을 위해, 제목만 한정해서
// 글자 하나하나를 TikZ로 직접 좌표를 찍어 배치한다. resolveParams.js(겹침 계산)와
// generate.js(실제 렌더링) 양쪽이 이 함수 하나만 공유해서 써야 "추정 높이"와 "실제
// 렌더링 높이"가 어긋나는 사고(이전 latexEscape 버그와 같은 종류)가 안 생긴다.

// CJK(한글/한자) 문자 범위 — isFullwidthChar보다 명확한 이름
const FULLWIDTH_CHAR_RANGES = [
  [0xAC00, 0xD7A3], // 한글 음절
  [0x3130, 0x318F], // 한글 자모
  [0x4E00, 0x9FFF], // CJK 한자
  [0xFF00, 0xFFEF], // 전각 기호
]

const isFullwidthChar = (ch) => {
  const cp = ch.codePointAt(0)
  return FULLWIDTH_CHAR_RANGES.some(([min, max]) => cp >= min && cp <= max)
}

// 텍스트 측정 메트릭 — 일관된 문자 폭 계산 로직을 한 곳에서 관리
const CharMetrics = {
  CJK_WIDTH_EM: 1.0,      // 한글/한자 정사각형 폭
  LATIN_WIDTH_EM: 0.55,   // 라틴 문자 폭 (wordwrap용, 0.55em)
  LATIN_WIDTH_EM_EFFECT: 0.58, // 제목 효과용 (조금 더 넓게)
  SPACE_WIDTH_EM: 0.3,
  MM_PER_PT: 0.3528,

  isFullwidth: isFullwidthChar,

  charWidthPt(ch, fontSizePt, spacingFactor = 1, isForEffect = false) {
    const width = isFullwidthChar(ch) ? this.CJK_WIDTH_EM : (isForEffect ? this.LATIN_WIDTH_EM_EFFECT : this.LATIN_WIDTH_EM)
    return fontSizePt * width * spacingFactor
  },

  measureWidthPt(text, fontSizePt, spacingFactor = 1, isForEffect = false) {
    return [...String(text || '')].reduce((sum, ch) => sum + this.charWidthPt(ch, fontSizePt, spacingFactor, isForEffect), 0)
  },

  charAdvanceMm(ch, fontSizePt) {
    if (ch === ' ') return fontSizePt * this.SPACE_WIDTH_EM * this.MM_PER_PT
    return fontSizePt * (this.isFullwidth(ch) ? this.CJK_WIDTH_EM : this.LATIN_WIDTH_EM_EFFECT) * this.MM_PER_PT
  },
}

// 0~1 사이의 결정적(매 호출 같은 값) 의사난수 — Math.random()을 쓰면 매번 다른
// 렌더링이 나와서 "추정"과 "실제"가 어긋난다. 같은 입력(seed)엔 항상 같은 값을 낸다.
function seededRandom(seed) {
  const s = Math.sin(seed * 999.123) * 10000
  return s - Math.floor(s)
}

// title_effect별로 각 글자의 (x, y, yScale, rotateDeg)를 계산해 TikZ 노드 문자열과
// 전체 차지하는 폭/높이(mm)를 함께 반환한다. effect='none'이면 호출하지 않는다.
export function buildTitleCharEffect(titleText, { effect, intensity = 0.5, fontSizePt, fontSet = '' }) {
  const k = Math.min(1, Math.max(0, Number(intensity) || 0.5))
  const chars = Array.from(String(titleText || ''))
  const baseGapMm = fontSizePt * 0.12 * 0.3528
  const fontSizeMm = fontSizePt * 0.3528

  let x = 0
  let maxY = 0, minY = 0, maxScaleY = 1
  const placed = []

  chars.forEach((ch, i) => {
    const w = CharMetrics.charAdvanceMm(ch, fontSizePt)
    let yOffMm = 0, scaleY = 1, rotateDeg = 0, xJitter = 0

    if (effect === 'gradient_tracking') {
      // 오른쪽으로 갈수록 글자 사이가 점점 벌어짐(중력이 시공간을 늘이는 느낌)
      x += i * k * 1.4 // 누적 증가폭
    } else if (effect === 'vertical_stretch') {
      // 뒤로 갈수록 글자가 세로로 길게 늘어짐
      scaleY = 1 + i * k * 0.22
    } else if (effect === 'baseline_jitter') {
      // 음표가 튀어 오르듯 베이스라인이 들쭉날쭉
      yOffMm = ((i % 2 === 0 ? 1 : -1) * (0.5 + seededRandom(i) * 0.5)) * k * fontSizeMm * 0.35
    } else if (effect === 'scatter') {
      // 글자가 제멋대로 흩뿌려짐(±회전 포함)
      yOffMm = (seededRandom(i * 2) - 0.5) * k * fontSizeMm * 0.6
      xJitter = (seededRandom(i * 2 + 1) - 0.5) * k * fontSizeMm * 0.3
      rotateDeg = (seededRandom(i * 3) - 0.5) * k * 30
    }

    if (ch !== ' ') {
      placed.push({ ch, x: x + xJitter, y: yOffMm, scaleY, rotateDeg })
      maxY = Math.max(maxY, yOffMm + fontSizeMm * scaleY)
      minY = Math.min(minY, yOffMm)
      maxScaleY = Math.max(maxScaleY, scaleY)
    }
    x += w + baseGapMm
  })

  const widthMm = round1mm(x)
  const heightMm = round1mm((maxY - minY) + fontSizeMm * 1.2)

  const tikz = [
    // x=1mm,y=1mm 을 안 박으면 TikZ 기본 단위(1unit=1cm)로 읽혀서 mm로 계산한 좌표가
    // 10배 가까이 커져 페이지 밖으로 밀려난다(실측: Overfull hbox 4461pt too wide).
    `\\begin{tikzpicture}[x=1mm,y=1mm]`,
    `\\useasboundingbox (0,${round1mm(-minY - fontSizeMm * 0.25)}) rectangle (${widthMm},${round1mm(maxY + fontSizeMm * 0.25)});`,
    ...placed.map((pn) => {
      const rot = pn.rotateDeg ? `,rotate=${round1mm(pn.rotateDeg)}` : ''
      const sc = pn.scaleY !== 1 ? `\\scalebox{1}[${round1mm(pn.scaleY)}]{` : ''
      const scEnd = pn.scaleY !== 1 ? '}' : ''
      return `\\node[anchor=base west${rot}] at (${round1mm(pn.x)},${round1mm(-pn.y)}) {${fontSet}\\fontsize{${fontSizePt}pt}{${fontSizePt}pt}\\selectfont ${sc}${latexEscape(pn.ch)}${scEnd}};`
    }),
    `\\end{tikzpicture}`,
  ].join('\n')

  return { tikz, widthMm, heightMm }
}

function round1mm(v) { return Math.round(v * 10) / 10 }

// 고정된 에셋 파일명(assets/fonts/) — sans/serif 두 계열뿐이라 여기 직접 적어둔다.
// (.sty 템플릿이 예전엔 이 두 계열을 SansFontSet/SerifFontSet 라는 "공용" 패밀리 하나씩으로만
//  선언했는데, 자간(LetterSpace)이 폰트 로드 시점에 고정되는 값이라 요소마다 자간이 달라지면
//  공용 패밀리 하나로는 표현이 안 된다 — 요소마다 자신만의 패밀리를 따로 선언해야 한다.)
const FONT_FILES = {
  sans: { krFile: 'KR-Sans-Regular', krExt: 'otf', krBold: 'KR-Sans-Bold', enFile: 'EN-Sans-Regular', enExt: 'otf', enBold: 'EN-Sans-Bold' },
  serif: { krFile: 'KR-Serif-Regular', krExt: 'ttf', krBold: 'KR-Serif-Bold', enFile: 'EN-Serif-Regular', enExt: 'otf', enBold: 'EN-Serif-Bold' },
}

// 요소별 폰트 패밀리 선언에 필요한 토큰(파일명 + 그 요소의 글자크기에서 계산된 자간)을 만든다.
function elementFontTokens(p, element) {
  const fontClass = p[`font_class_${element}`] === 'serif' ? 'serif' : 'sans'
  const f = FONT_FILES[fontClass]
  const ELEMENT = element.toUpperCase()
  const letterSpacing = p[`${element}_letter_spacing`] ?? p.letter_spacing ?? 0
  return {
    [`${ELEMENT}_FONT_FILE_KR`]: f.krFile, [`${ELEMENT}_FONT_FILE_KR_EXT`]: f.krExt, [`${ELEMENT}_FONT_FILE_KR_BOLD`]: f.krBold,
    [`${ELEMENT}_FONT_FILE_EN`]: f.enFile, [`${ELEMENT}_FONT_FILE_EN_EXT`]: f.enExt, [`${ELEMENT}_FONT_FILE_EN_BOLD`]: f.enBold,
    [`${ELEMENT}_LETTER_SPACING`]: letterSpacing,
  }
}

// === blocks 모드(2026-06-30~) 렌더링 ===
// 옛 슬롯형은 요소(title/subtitle/...)마다 자기만의 자간을 가질 수 있어 폰트 패밀리를
// 요소별로 따로 선언했다. blocks 모드는 자간이 표지 전체에서 하나(letter_spacing)뿐이라,
// serif/sans 두 패밀리만 한 번씩 선언하면 모든 블록이 공유해서 쓸 수 있다 — 더 단순하다.
function blockFontTokens(params) {
  const letterSpacing = params.letter_spacing ?? 0
  const override = params.block_font_override
  const out = {}
  for (const cls of ['sans', 'serif']) {
    const f = FONT_FILES[cls]
    const C = cls.toUpperCase()
    // LLM이 font_choice_en/kr로 실제 서체를 고른 경우, 그 클래스(sans 또는 serif)
    // 슬롯만 registry에서 가져온 실제 파일로 바꾼다. 다른 슬롯은 기본값 유지.
    const useOverride = override && override.class === cls
    const enFace = useOverride && override.en ? override.en : null
    const krFace = useOverride && override.kr ? override.kr : null
    out[`BLOCK_${C}_FONT_FILE_KR`] = krFace ? krFace.file : f.krFile
    out[`BLOCK_${C}_FONT_FILE_KR_EXT`] = krFace ? krFace.ext : f.krExt
    out[`BLOCK_${C}_FONT_FILE_KR_BOLD`] = krFace ? krFace.bold : f.krBold
    out[`BLOCK_${C}_FONT_FILE_EN`] = enFace ? enFace.file : f.enFile
    out[`BLOCK_${C}_FONT_FILE_EN_EXT`] = enFace ? enFace.ext : f.enExt
    out[`BLOCK_${C}_FONT_FILE_EN_BOLD`] = enFace ? enFace.bold : f.enBold
  }
  out.BLOCK_LETTER_SPACING = letterSpacing
  return out
}

// 역할별(title/subtitle/author/publisher) 서체 오버라이드 토큰(2026-07-20~) — params.
// role_font_overrides에 해당 역할이 있으면 그 폰트 파일로, 없으면 표지 기본 font_class
// (sans 또는 serif)의 기본 파일로 채운다. 오버라이드가 없는 역할도 토큰 자체는 항상
// 채워야 .sty의 매크로 정의가 깨지지 않는다(blockFontTokens와 같은 이유).
// bold 파일이 없는 폰트(files.bold === null)는 BOLD 토큰에 REGULAR와 같은 파일명을 넣는다
// — fontspec은 BoldFont가 명시돼 있으면(같은 파일이어도) 자동 임의 강조(embolden)를 하지
// 않으므로, 존재하지 않는 굵기를 LaTeX가 인위적으로 합성하는 사고를 막는다.
const ROLE_OVERRIDE_TOKEN_PREFIX = {
  title: 'TITLE_OVERRIDE', subtitle: 'SUBTITLE_OVERRIDE', author: 'AUTHOR_OVERRIDE', publisher: 'PUBLISHER_OVERRIDE',
  custom: 'CUSTOM_OVERRIDE',
}
function roleFontTokens(params, role) {
  const prefix = ROLE_OVERRIDE_TOKEN_PREFIX[role]
  const override = params.role_font_overrides?.[role]
  const fallbackClass = params.font_class === 'serif' ? 'serif' : 'sans'
  const fallback = FONT_FILES[fallbackClass]
  const krEntry = override?.kr || null
  const enEntry = override?.en || null
  return {
    [`${prefix}_FONT_FILE_KR`]: krEntry ? krEntry.files.regular.file : fallback.krFile,
    [`${prefix}_FONT_FILE_KR_EXT`]: krEntry ? krEntry.files.regular.ext : fallback.krExt,
    [`${prefix}_FONT_FILE_KR_BOLD`]: krEntry ? (krEntry.files.bold ? krEntry.files.bold.file : krEntry.files.regular.file) : fallback.krBold,
    [`${prefix}_FONT_FILE_EN`]: enEntry ? enEntry.files.regular.file : fallback.enFile,
    [`${prefix}_FONT_FILE_EN_EXT`]: enEntry ? enEntry.files.regular.ext : fallback.enExt,
    [`${prefix}_FONT_FILE_EN_BOLD`]: enEntry ? (enEntry.files.bold ? enEntry.files.bold.file : enEntry.files.regular.file) : fallback.enBold,
  }
}

// === glyph_matrix 레이아웃(2026-06-30~) ===
// 일반 블록은 "텍스트 덩어리 하나를 한 위치에" 놓는 것만 표현할 수 있다 — 글자/어절
// 단위로 기호를 씌워 격자처럼 반복 배치하는 패턴(예: 모든 음절에 【 】를 씌운 표지)은
// 표현이 안 된다. glyph_matrix는 텍스트를 음절/어절 단위로 쪼개 각각 괄호로 감싼 뒤,
// TikZ 노드를 격자로 반복 출력한다 — 일반 textblock 하나가 아니라 글자 수만큼의 노드.

// 감싸는 괄호 종류(2026-07-22~) — 예전엔 【】로 고정이었다. { }는 LaTeX 그룹 구분자라
// 원문 그대로 쓰면 조판이 깨지지만, 여기선 리터럴 문자로만 등록한다 — buildGlyphMatrixLatex가
// 조립된 문자열 전체(괄호+내용)에 latexEscape()를 한 번에 씌우므로, { }도 그 안에서
// \{ \}로 자동 이스케이프된다. 여기서 미리 \{ \}로 넣으면 latexEscape가 그 백슬래시까지
// 다시 이스케이프해서 이중으로 깨진다 — 반드시 리터럴로만 둘 것.
export const GLYPH_BRACKET_SETS = {
  lenticular: ['【', '】'],
  angle: ['<', '>'],
  paren: ['(', ')'],
  square: ['[', ']'],
  curly: ['{', '}'],
}

function bracketizeUnits(text, unit, bracketKey) {
  const [open, close] = GLYPH_BRACKET_SETS[bracketKey] || GLYPH_BRACKET_SETS.lenticular
  const stripped = String(text || '').trim()
  if (!stripped) return []
  if (unit === 'word') return stripped.split(/\s+/).filter(Boolean).map((w) => `${open}${w}${close}`)
  // 'syllable' 기본값 — 공백 제거 후 1글자(한글 음절 1글자=1유니코드 코드포인트)씩 분해
  return [...stripped.replace(/\s+/g, '')].map((ch) => `${open}${ch}${close}`)
}

function buildGlyphMatrixLatex(b) {
  const fontSet = b.font_class === 'sans' ? '\\BlockSansFontSet ' : '\\BlockSerifFontSet '
  const weightCmd = b.bold ? '\\bfseries ' : ''
  const glyphs = bracketizeUnits(b.raw_text, b.glyph_unit, b.glyph_bracket)
  const columns = Math.max(1, Math.round(b.glyph_columns) || 6)
  // 셀 크기는 폰트 크기에서 자동 산출(필드를 늘리지 않기 위해) — 대괄호 포함 2글자분 폭, 1.4배 행간.
  const cellWidthMm = round1mm(b.font_size_pt * 2.1 * 0.3528)
  const cellHeightMm = round1mm(b.font_size_pt * 1.4 * 0.3528)

  const nodes = glyphs.map((glyph, i) => {
    const row = Math.floor(i / columns)
    const col = i % columns
    // 계단형: 홀수 행을 셀 절반만큼 밀어 비대칭 적층 느낌을 낸다.
    const stairOffset = b.glyph_stair && row % 2 === 1 ? cellWidthMm / 2 : 0
    const x = round1mm(col * cellWidthMm + stairOffset)
    const y = round1mm(row * cellHeightMm)
    return `\\node[anchor=north west, inner sep=0pt] at (${x},${y}) {${fontSet}${weightCmd}\\fontsize{${b.font_size_pt}pt}{${b.font_size_pt}pt}\\selectfont ${latexEscape(glyph)}};`
  }).join('\n')

  return [
    `% block: ${b.id} (${b.role}, glyph_matrix)`,
    `\\begin{textblock*}{${b.width}mm}(${b.x}mm,${b.y}mm)`,
    `\\begin{tikzpicture}[remember picture,overlay,x=1mm,y=-1mm]`,
    nodes,
    `\\end{tikzpicture}`,
    `\\end{textblock*}`,
  ].join('\n')
}

// 구분선(가로줄) — \rule은 graphicx 없이도 되는 순수 LaTeX 프리미티브라 "텍스트만
// 지원"이라는 제약과 무관하게 항상 쓸 수 있다. 두께는 폰트 크기 기준(pt)으로 얇게.
function buildRuleLatex(b) {
  // LLM이 프롬프트 상한(예전엔 3pt)을 매번 최댓값으로 골라 구분선이 항상 두꺼웠다
  // (실측). 편집 디자인의 얇은 rule은 보통 0.5pt를 넘지 않으므로 상한 자체를 낮춘다.
  const thicknessPt = clampNum(b.font_size_pt, 0.2, 0.5) || 0.4
  // 색상 기능 제거(사용자 요청) — rule은 항상 기본 텍스트색(흑백)으로만 그린다.
  // 세로 구분선(다단 표/메뉴판 컬럼 경계) 지원 — 가로 rule은 폭을 길이로 쓰지만,
  // 세로 rule은 height(mm)를 길이로, thickness는 폭 방향으로 쓴다.
  if (b.rule_orientation === 'vertical') {
    return [
      `% block: ${b.id} (rule-vertical)`,
      `\\begin{textblock*}{${thicknessPt}mm}(${b.x}mm,${b.y}mm)`,
      `{\\color{CoverText}\\rule{${thicknessPt}pt}{${b.height}mm}}`,
      `\\end{textblock*}`,
    ].join('\n')
  }
  return [
    `% block: ${b.id} (rule)`,
    `\\begin{textblock*}{${b.width}mm}(${b.x}mm,${b.y}mm)`,
    `{\\color{CoverText}\\rule{${b.width}mm}{${thicknessPt}pt}}`,
    `\\end{textblock*}`,
  ].join('\n')
}

function clampNum(v, lo, hi) {
  const n = Number(v)
  if (!Number.isFinite(n)) return null
  return Math.min(hi, Math.max(lo, n))
}

// 한 블록을 textblock 하나로 렌더링한다. 제목 역할 블록에 글자단위 효과가 켜져 있으면
// 일반 텍스트 대신 buildTitleCharEffect()가 만든 TikZ를 쓴다.
function buildOneBlockLatex(b) {
  if (b.layout_mode === 'rule') return buildRuleLatex(b)
  if (b.layout_mode === 'glyph_matrix') return buildGlyphMatrixLatex(b)

  // 역할 오버라이드가 활성화된 블록은 결합(KR+EN) 명령이 아니라, resolveParams.js가
  // fixMixedScriptBlocks()에서 태그한 b.script를 보고 그 스크립트 전용 명령을 직접
  // 쓴다 — "한 블록 = 한 스크립트" 원칙을 지키는 블록이면 xeCJK의 암묵적 라우팅에
  // 기대지 않고 명시적으로 그 폰트만 로드한다. script가 'mixed'/'neutral'이면(숫자만
  // 있거나, 결정론적으로 분리 못 한 혼합 텍스트) 안전하게 결합 FontSet으로 폴백한다.
  const ROLE_OVERRIDE_FONT_SET_BY_SCRIPT = {
    title: { kr: '\\TitleOverrideKRFontSet ', en: '\\TitleOverrideENFontSet ' },
    subtitle: { kr: '\\SubtitleOverrideKRFontSet ', en: '\\SubtitleOverrideENFontSet ' },
    author: { kr: '\\AuthorOverrideKRFontSet ', en: '\\AuthorOverrideENFontSet ' },
    publisher: { kr: '\\PublisherOverrideKRFontSet ', en: '\\PublisherOverrideENFontSet ' },
    custom: { kr: '\\CustomOverrideKRFontSet ', en: '\\CustomOverrideENFontSet ' },
  }
  const ROLE_OVERRIDE_FONT_SET = {
    title: '\\TitleOverrideFontSet ', subtitle: '\\SubtitleOverrideFontSet ',
    author: '\\AuthorOverrideFontSet ', publisher: '\\PublisherOverrideFontSet ',
    custom: '\\CustomOverrideFontSet ',
  }
  const fontSet = b.role_font_override_active && ROLE_OVERRIDE_FONT_SET[b.role]
    ? (ROLE_OVERRIDE_FONT_SET_BY_SCRIPT[b.role]?.[b.script] || ROLE_OVERRIDE_FONT_SET[b.role])
    : b.font_class === 'mono' ? '\\BlockMonoFontSet '
    : b.font_class === 'serif' ? '\\BlockSerifFontSet '
    : '\\BlockSansFontSet '
  const alignCmd = { center: '\\centering', right: '\\raggedleft' }[b.text_align] || '\\raggedright'
  const weightCmd = b.bold ? '\\bfseries ' : ''
  // 블록별 color_hex(2026-07-24~ 복원) — #RRGGBB 검증은 resolveParams.js에서 이미 끝남.
  // xcolor의 \color[HTML]{...}는 # 없이 6자리 hex를 받는다(대소문자 무관).
  const colorCmd = /^#[0-9a-fA-F]{6}$/.test(String(b.color_hex || ''))
    ? `\\color[HTML]{${b.color_hex.slice(1).toUpperCase()}} ` : ''

  let body
  if (b.role === 'title' && b.title_effect && b.title_effect !== 'none') {
    body = buildTitleCharEffect(b.raw_text, {
      effect: b.title_effect, intensity: b.title_effect_intensity, fontSizePt: b.font_size_pt, fontSet,
    }).tikz
  } else if (b.rotate_deg) {
    // 요일 헤더처럼 세로로 눕는 라벨 — graphicx의 \rotatebox로 한 줄 텍스트를 통째로 회전.
    // \par/정렬 커맨드는 회전 안에서 의미가 없어(줄바꿈 개념이 없는 한 줄) 뺀다.
    body = `\\rotatebox{${b.rotate_deg}}{${fontSet}${weightCmd}${colorCmd}\\fontsize{${b.font_size_pt}pt}{${b.line_height_pt}pt}\\selectfont ${b.text}}`
  } else {
    body = `{${alignCmd}${fontSet}${weightCmd}${colorCmd}\\fontsize{${b.font_size_pt}pt}{${b.line_height_pt}pt}\\selectfont ${b.text}\\par}`
  }

  return [
    `% block: ${b.id} (${b.role})`,
    `\\begin{textblock*}{${b.width}mm}(${b.x}mm,${b.y}mm)`,
    body,
    `\\end{textblock*}`,
  ].join('\n')
}

export function buildBlocksLatex(params) {
  return (params.blocks || []).map(buildOneBlockLatex).join('\n\n')
}

// params(+info) → 템플릿 토큰 맵
export function buildTokens(info = {}, p = {}) {
  const author = [info.author, info.editor].filter(Boolean).join(' · ')
  const summary = info.summary || ''
  const KEYWORDS_JOIN = { slash: ' / ', comma: ', ', dot: ' · ', linebreak: ' \\\\ ' }[p.keywords_separator] || ' / '
  const keywordList = Array.isArray(info.keywords)
    ? info.keywords.map((k) => String(k).trim()).filter(Boolean)
    : String(info.keywords || '').split(',').map((k) => k.trim()).filter(Boolean)
  // 구분자(특히 linebreak의 \\)가 latexEscape에 다시 걸려 깨지지 않도록, 각 키워드를
  // 먼저 개별 이스케이프한 뒤 구분자로 합친다 — KEYWORDS 토큰 자체는 이미 LaTeX-safe.
  const keywords = keywordList.map((k) => latexEscape(k)).join(KEYWORDS_JOIN)
  const publisher = info.publisher || ''

  // 예전엔 \CoverAlign 하나(전역 text_align)를 모든 요소가 같이 썼다 — 제목은 왼쪽,
  // 저자는 오른쪽처럼 요소마다 다른 정렬을 섞어 쓸 수 없었다. 요소별로 따로 만든다.
  const alignCmd = (align) => ({ center: '\\centering', right: '\\raggedleft' }[align] || '\\raggedright')
  const boldCmd = (bold) => (bold ? '\\bfseries ' : '')
  return {
    ALIGN_CMD: alignCmd(p.text_align),
    // .sty
    PAGE_WIDTH: p.width_mm, PAGE_HEIGHT: p.height_mm,
    MARGIN_TOP: p.margin_top, MARGIN_BOTTOM: p.margin_bottom,
    MARGIN_LEFT: p.margin_left, MARGIN_RIGHT: p.margin_right,
    LETTER_SPACING: p.letter_spacing,
    FONT_FAMILY_KR: p.font_family_kr, FONT_FAMILY_EN: p.font_family_en,
    FONTS_DIR: p.fonts_dir || '.',
    FONT_FILE_KR: p.font_file_kr, FONT_FILE_KR_BOLD: p.font_file_kr_bold, FONT_FILE_KR_EXT: p.font_file_kr_ext,
    FONT_FILE_EN: p.font_file_en, FONT_FILE_EN_BOLD: p.font_file_en_bold, FONT_FILE_EN_EXT: p.font_file_en_ext,
    PAPER_COLOR_HEX: (p.paper_color_hex || '#EFE1CE').replace('#', ''),
    TEXT_COLOR_HEX: (p.text_color_hex || '#323232').replace('#', ''),
    AUTHOR_COLOR_HEX: (p.author_color_hex || '#5C5C5C').replace('#', ''),
    // blocks 모드(2026-06-30~)에서는 이 토큰들이 실제로 쓰이지 않는다(.tex의
    // BLOCKS_MODE_OFF 구간 안에서만 \CoverTitle 등이 호출되는데, blocks 모드에선 그
    // 구간이 통째로 빠진다) — 다만 .sty의 매크로 "정의" 자체는 모드와 무관하게 항상
    // 만들어지므로, 기본값이 없으면 죽은 코드 안에 "undefinedpt" 같은 글자가 그대로
    // 남아 사용자가 코드를 볼 때 고장난 것처럼 보인다(실측). 안 쓰이는 값이라도 사람이
    // 읽었을 때 멀쩡해 보이게 기본값을 둔다.
    TITLE_FONT_SIZE: p.title_font_size ?? 30, TITLE_LINE_HEIGHT: p.title_line_height ?? 40,
    SUBTITLE_FONT_SIZE: p.subtitle_font_size ?? 18, SUBTITLE_LINE_HEIGHT: p.subtitle_line_height ?? 24,
    AUTHOR_FONT_SIZE: p.author_font_size ?? 12,
    // 보조 요소 행간: 구버전 resolveParams(aiDesign 없음)에는 이 필드가 없으므로 1.35배로 안전하게 보정
    AUTHOR_LINE_HEIGHT: p.author_line_height || Math.round((p.author_font_size || 10) * 1.35 * 10) / 10,
    SUMMARY_LINE_HEIGHT: p.summary_line_height || Math.round((p.summary_font_size || 10) * 1.35 * 10) / 10,
    KEYWORDS_LINE_HEIGHT: p.keywords_line_height || Math.round((p.keywords_font_size || 10) * 1.35 * 10) / 10,
    PUBLISHER_LINE_HEIGHT: p.publisher_line_height || Math.round((p.publisher_font_size || 10) * 1.35 * 10) / 10,
    // .tex
    // wrapByWord를 제목에만 적용하면 부제/저자/요약이 길어질 때 단어 중간에서 끊기거나
    // (xeCJK 기본 줄바꿈) 한 단어만 남는 고아줄이 생길 수 있다 — 모든 텍스트 요소에
    // 동일하게 단어 경계 기준 줄바꿈을 적용해 일관성을 맞춘다.
    TITLE: wrapByWord(latexEscape(info.title || '제목'), p.title_font_size || 30, p.title_block_width || 100),
    SUBTITLE: wrapByWord(latexEscape(info.subtitle || ''), p.subtitle_font_size || 20, p.subtitle_block_width || 100),
    AUTHOR: wrapByWord(latexEscape(author), p.author_font_size || 12, p.author_block_width || 80),
    SUMMARY: wrapByWord(latexEscape(summary), p.summary_font_size || 14, p.summary_block_width || 120),
    KEYWORDS: keywords,
    PUBLISHER: wrapByWord(latexEscape(publisher), p.publisher_font_size || 12, p.publisher_block_width || 80),
    TITLE_X: p.title_position_x ?? 0, TITLE_Y: p.title_position_y ?? 0, TITLE_BLOCK_WIDTH: p.title_block_width ?? 100,
    SUBTITLE_X: p.subtitle_position_x ?? 0, SUBTITLE_Y: p.subtitle_position_y ?? 0, SUBTITLE_BLOCK_WIDTH: p.subtitle_block_width ?? 100,
    AUTHOR_X: p.author_position_x ?? 0, AUTHOR_Y: p.author_position_y ?? 0, AUTHOR_BLOCK_WIDTH: p.author_block_width ?? 80,
    SUMMARY_X: p.summary_position_x ?? 0, SUMMARY_Y: p.summary_position_y ?? 0, SUMMARY_BLOCK_WIDTH: p.summary_block_width ?? 100,
    KEYWORDS_X: p.keywords_position_x ?? 0, KEYWORDS_Y: p.keywords_position_y ?? 0, KEYWORDS_BLOCK_WIDTH: p.keywords_block_width ?? 100,
    PUBLISHER_X: p.publisher_position_x ?? 0, PUBLISHER_Y: p.publisher_position_y ?? 0, PUBLISHER_BLOCK_WIDTH: p.publisher_block_width ?? 80,
    SUMMARY_FONT_SIZE: p.summary_font_size ?? 14,
    KEYWORDS_FONT_SIZE: p.keywords_font_size ?? 10,
    PUBLISHER_FONT_SIZE: p.publisher_font_size ?? 12,
    // 요소마다 자기 크기에 맞는 자간으로 자기만의 폰트 패밀리를 갖는다(큰 글자=좁은 자간,
    // 작은 글자=넓은 자간). font_strategy=mixed면 sans/serif도 요소마다 다를 수 있다.
    ...elementFontTokens(p, 'title'),
    ...elementFontTokens(p, 'subtitle'),
    ...elementFontTokens(p, 'author'),
    ...elementFontTokens(p, 'summary'),
    ...elementFontTokens(p, 'keywords'),
    ...elementFontTokens(p, 'publisher'),
    TITLE_FONT_SET: '\\TitleFontSet ',
    SUBTITLE_FONT_SET: '\\SubtitleFontSet ',
    AUTHOR_FONT_SET: '\\AuthorFontSet ',
    SUMMARY_FONT_SET: '\\SummaryFontSet ',
    KEYWORDS_FONT_SET: '\\KeywordsFontSet ',
    PUBLISHER_FONT_SET: '\\PublisherFontSet ',
    // 요소별 정렬/굵기 — 제목은 전역 text_align을 그대로 쓰고(기존 동작 유지), 나머지는
    // 각자 다른 값을 가질 수 있다.
    TITLE_ALIGN_CMD: alignCmd(p.text_align), SUBTITLE_ALIGN_CMD: alignCmd(p.subtitle_text_align),
    AUTHOR_ALIGN_CMD: alignCmd(p.author_text_align), SUMMARY_ALIGN_CMD: alignCmd(p.summary_text_align),
    KEYWORDS_ALIGN_CMD: alignCmd(p.keywords_text_align), PUBLISHER_ALIGN_CMD: alignCmd(p.publisher_text_align),
    TITLE_WEIGHT_CMD: boldCmd(p.title_bold), SUBTITLE_WEIGHT_CMD: boldCmd(p.subtitle_bold),
    AUTHOR_WEIGHT_CMD: boldCmd(p.author_bold), SUMMARY_WEIGHT_CMD: boldCmd(p.summary_bold),
    KEYWORDS_WEIGHT_CMD: boldCmd(p.keywords_bold), PUBLISHER_WEIGHT_CMD: boldCmd(p.publisher_bold),
    // 제목 글자단위 효과(title_effect) — 켜져 있으면 \CoverTitle 대신 글자 하나하나를
    // TikZ로 직접 배치한 결과를 쓴다. resolveParams.js가 이미 같은 함수로 높이를 추정해
    // 아래 요소와 안 겹치게 배치해뒀으므로, 여기서는 그 결과를 그대로 렌더링만 한다.
    ...(() => {
      const effect = p.title_effect && p.title_effect !== 'none' ? p.title_effect : null
      if (!effect) return { TITLE_EFFECT_ON: '0', TITLE_EFFECT_OFF: '1', TITLE_EFFECT_TIKZ: '' }
      const { tikz } = buildTitleCharEffect(info.title || '제목', {
        effect, intensity: p.title_effect_intensity, fontSizePt: p.title_font_size || 30, fontSet: '\\TitleFontSet ',
      })
      return { TITLE_EFFECT_ON: '1', TITLE_EFFECT_OFF: '0', TITLE_EFFECT_TIKZ: tikz }
    })(),
    // 조건부 렌더링 플래그
    SUBTITLE_SHOW: (info.subtitle && info.subtitle.trim()) ? '1' : '0',
    AUTHOR_SHOW: (p.author_display !== 'hide' && author) ? '1' : '0',
    SUMMARY_SHOW: p.summary_display && summary ? '1' : '0',
    KEYWORDS_SHOW: p.keywords_display && keywords ? '1' : '0',
    PUBLISHER_SHOW: p.publisher_display && publisher ? '1' : '0',
    // blocks 모드(2026-06-30~) — p.blocks가 있으면(AI가 새 자유배치 스키마로 응답) 옛
    // 슬롯형 섹션(위 TITLE/SUBTITLE/...) 대신 이 토큰들을 쓴다. cover_template.tex가
    // BLOCKS_MODE 플래그로 둘 중 하나만 렌더링한다.
    ...(Array.isArray(p.blocks) && p.blocks.length > 0
      ? { BLOCKS_MODE: '1', BLOCKS_MODE_OFF: '0', TEXT_BLOCKS_LATEX: buildBlocksLatex(p), ...blockFontTokens(p) }
      : { BLOCKS_MODE: '0', BLOCKS_MODE_OFF: '1', TEXT_BLOCKS_LATEX: '', ...blockFontTokens(p) }),
    // 역할별(title/subtitle/author/publisher) 서체 오버라이드 토큰 — blocks 모드 여부와
    // 무관하게 항상 채운다(오버라이드 없어도 기본값이 필요하므로 blockFontTokens와 동일한 이유).
    ...roleFontTokens(p, 'title'),
    ...roleFontTokens(p, 'subtitle'),
    ...roleFontTokens(p, 'author'),
    ...roleFontTokens(p, 'publisher'),
    ...roleFontTokens(p, 'custom'),
  }
}

// {{TOKEN}} 치환 + 조건부 렌더링 {{#FLAG}}...{{/FLAG}}
export function fillTemplate(template, tokens, { strict = true } = {}) {
  let out = template

  // 조건부 렌더링: {{#FLAG}}content{{/FLAG}}
  // FLAG가 '1' 또는 true면 content 포함, '0' 또는 false면 제거
  for (const [k, v] of Object.entries(tokens)) {
    const flagPattern = new RegExp(`\\{\\{#${k}\\}\\}([\\s\\S]*?)\\{\\{/${k}\\}\\}`, 'g')
    const flagValue = String(v) === '1' || v === true
    out = out.replace(flagPattern, flagValue ? '$1' : '')
  }

  // 일반 토큰 치환: {{TOKEN}}
  for (const [k, v] of Object.entries(tokens)) {
    out = out.split(`{{${k}}}`).join(String(v))
  }

  if (strict) {
    const leftover = out.match(/\{\{[#/]?[A-Z_]+\}\}/g)
    if (leftover) throw new Error(`치환되지 않은 토큰: ${[...new Set(leftover)].join(', ')}`)
  }
  return out
}

// 표지 본문 텍스트(.txt)
export function buildContentTxt(info = {}, nl = {}) {
  const L = (label, v) => `${label}: ${v || '-'}`
  return [
    '# Imprint(Cover) - cover content',
    L('제목', info.title), L('부제', info.subtitle),
    L('저자', info.author), L('편집자', info.editor),
    L('출판사', info.publisher), L('프로젝트명', info.project_name),
    '', '## 책 설명', info.description || '-',
    '', '## 요약문', info.summary || '-',
    '', '## 본문 일부 또는 전체 텍스트', info.body_text || '-',
    '', L('키워드', info.keywords),
    '', '## 사용자 의도', info.intent || '-',
    '', '## 피하고 싶은 방향', info.avoid || '-',
    '', '## 참고 스타일 설명', info.reference_style || '-',
    '', '## 시스템 해석값',
    L('책의 종류', nl.book_type), L('장르/내용 성격', nl.genre_nl),
    L('정보 밀도', nl.density),
    L('표지 분위기', (nl.moods || []).join(', ')),
    L('제목 처리', (nl.title_treatments || []).join(', ')),
    L('레이아웃 방향', (nl.layout_directions || []).join(', ')),
    '',
  ].join('\n')
}
// 실험 로그(.md)
export function buildExperimentLog(runId, info, nl, params) {
  const d = params._derived || {}
  return [
    `# Experiment Log — ${runId}`,
    `- timestamp: ${new Date().toISOString()}`,
    `- title: ${info.title || '-'}`,
    `- book_type: ${nl.book_type || '-'} / density: ${nl.density || '(기본)'} / format: ${nl.format_sense || '(기본)'}`,
    `- moods: ${(nl.moods || []).join(', ') || '(기본)'}`,
    `- reference_style: ${nl.reference_style || '-'}`,
    '',
    '## 시스템 변환값',
    `- page: ${params.page_size} (${params.width_mm}×${params.height_mm}mm)`,
    `- margins(T/B/L/R): ${params.margin_top}/${params.margin_bottom}/${params.margin_left}/${params.margin_right}mm`,
    `- title: ${params.title_font_size}pt @ (${params.title_position_x},${params.title_position_y}) align=${params.text_align}`,
    `- grid: ${params.grid_columns}col, baseline ${params.baseline_grid}pt, letter ${params.letter_spacing}`,
    `- font: ${params.font_family}`,
    '',
    '## 해석 근거',
    `- whitespace=${d.whitespace} titleScale=${d.titleScale} yRule=${d.yRule} gridStrict=${d.gridStrict}`,
    '',
  ].join('\n')
}

// 전체 산출물 묶음 생성 → { files: {name: content}, tokens }
export function buildRun({ runId, info, nl, params, styTemplate, texTemplate }) {
  const tokens = buildTokens(info, params)
  const sty = fillTemplate(styTemplate, tokens)
  const tex = fillTemplate(texTemplate, tokens)
  const content = buildContentTxt(info, nl)
  const inputJson = JSON.stringify({ run_id: runId, info, nl }, null, 2)
  const outputJson = JSON.stringify({ run_id: runId, params, tokens }, null, 2)
  const log = buildExperimentLog(runId, info, nl, params)
  return {
    tokens,
    files: {
      'cover_style.sty': sty,
      'cover.tex': tex,
      'cover_content.txt': content,
      'input.json': inputJson,
      'output.json': outputJson,
      'experiment_log.md': log,
    },
  }
}

export default buildRun

