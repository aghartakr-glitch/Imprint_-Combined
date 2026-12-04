// =====================================================================
// Imprint(Cover) — LLM 컨셉/스타일 보강 (Anthropic Claude, 공식 SDK)
// 자연어 입력 + 산출 수치를 받아 컨셉/요약/디자인 근거/스타일 가이드를
// 구조화 출력(JSON schema)으로 받는다. 모델 기본값 claude-sonnet-4-6.
// 자격증명(ANTHROPIC_API_KEY)이 없으면 호출자가 미리 거른다.
// =====================================================================
import Anthropic from '@anthropic-ai/sdk'
import {
  BOOK_TYPE_LIST, FORMAT_LIST, DENSITY_LIST, MOOD_LIST, TITLE_TREATMENT_LIST, LAYOUT_LIST,
} from '../src/core/mappings.js'
import { FONT_REGISTRY, FONT_REGISTRY_EN_IDS, FONT_REGISTRY_KR_IDS } from '../src/core/fontRegistry.js'
import { GENRES } from '../src/core/colorPaletteRegistry.js'

// ── 책 내용 → 구조적 스타일 추론 ──────────────────────────────────────
// 사용자가 카테고리를 고르는 게 아니라, 책 설명/요약/키워드를 읽고
// 시스템이 이미 가진 분류 체계(book_type/mood/density/format/title/layout) 중에서
// 가장 알맞은 값을 LLM이 직접 고르게 한다. 참고 카탈로그는 "그리드/여백/대비"
// 구조 패턴을 공부하는 용도로만 쓰고, 특정 샘플을 복제하지 않는다.
const INFER_SYSTEM = [
  '당신은 한국어 편집 디자인 어시스턴트입니다.',
  '책의 제목/부제/설명/요약/키워드를 읽고, 이 책에 어울리는 표지의 구조적 성격을 추론합니다.',
  '아래 분류 체계의 값들 중에서만 골라야 합니다(새로운 값을 만들지 마세요):',
  `- book_type: ${BOOK_TYPE_LIST.join(', ')}`,
  `- format_sense: ${FORMAT_LIST.join(', ')}`,
  `- density: ${DENSITY_LIST.join(', ')}`,
  `- moods(1~3개 선택): ${MOOD_LIST.join(', ')}`,
  `- title_treatments(1~2개 선택): ${TITLE_TREATMENT_LIST.join(', ')}`,
  `- layout_directions(1~2개 선택): ${LAYOUT_LIST.join(', ')}`,
  '판단 근거는 내용의 분위기·정보량·대상 독자·형식적 성격에서 끌어내세요.',
  '특정 출판사나 디자이너의 디자인을 복제하지 말고, 책 내용 자체에서 추론하세요.',
].join('\n')

const INFER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    book_type: { type: 'string', enum: BOOK_TYPE_LIST },
    format_sense: { type: 'string', enum: FORMAT_LIST },
    density: { type: 'string', enum: DENSITY_LIST },
    moods: { type: 'array', items: { type: 'string', enum: MOOD_LIST } },
    title_treatments: { type: 'array', items: { type: 'string', enum: TITLE_TREATMENT_LIST } },
    layout_directions: { type: 'array', items: { type: 'string', enum: LAYOUT_LIST } },
    rationale: { type: 'string', description: '왜 이 값들을 골랐는지 2~3문장' },
  },
  required: ['book_type', 'format_sense', 'density', 'moods', 'title_treatments', 'layout_directions', 'rationale'],
}

export async function inferStyle({ info = {} }) {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY 없음')
  const model = process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-6'
  const client = new Anthropic({ apiKey })

  const userPrompt = [
    `제목: ${info.title || '-'}`,
    `부제: ${info.subtitle || '-'}`,
    `책 설명: ${info.description || '-'}`,
    `키워드: ${info.keywords || '-'}`,
    '',
    '위 내용을 읽고 분류 체계에서 가장 알맞은 값을 골라 표지의 구조적 성격을 결정하세요.',
  ].join('\n')

  const resp = await client.messages.create({
    model,
    max_tokens: 300,
    system: [{ type: 'text', text: INFER_SYSTEM, cache_control: { type: 'ephemeral' } }],
    output_config: { format: { type: 'json_schema', schema: INFER_SCHEMA } },
    messages: [{ role: 'user', content: userPrompt }],
  })

  const text = resp.content.find((b) => b.type === 'text')?.text || '{}'
  let parsed = {}
  try { parsed = JSON.parse(text) } catch { /* 스키마 강제이지만 방어적으로 */ }
  return parsed
}

// =====================================================================
// selectCoverFonts — 레이아웃과 완전히 분리된 2차 호출로 title/subtitle/author/
// publisher의 서체만 고른다(2026-07-20~, 81종 확장은 2026-07-21~). 스키마를 작게
// 유지해 레이아웃 호출과 합쳤을 때 발생했던 grammar 컴파일 타임아웃 위험을 피한다.
// kr/en 값은 FONT_REGISTRY에 등록된 font_id로만 제한(enum)돼 있어 AI가 존재하지
// 않는 이름을 고를 수 없다 — 게다가 이제 역할(title/subtitle/author/publisher)별로
// enum을 그 역할의 roles_allowed를 만족하는 폰트로만 좁힌다. 예를 들어 Thorn Font
// (roles_allowed=['title'])는 title enum에만 나타나고 author/publisher enum에는
// 아예 나타나지 않으므로, 본문·저자용으로 가독성 낮은 실험 서체를 고를 수 없다.
// 패밀리 수 2개 이하 강제는 여기서 하지 않는다 — resolveBlocksLayout의
// enforceFontFamilyLimit()이 코드 레벨에서 최종적으로 강제한다.
// =====================================================================
function idsForRole(role, script) {
  const allIds = script === 'kr' ? FONT_REGISTRY_KR_IDS : FONT_REGISTRY_EN_IDS
  const filtered = allIds.filter((id) => FONT_REGISTRY[id].roles_allowed.includes(role))
  // 안전장치: 필터링 결과가 비면(이론상 발생 안 해야 함) 스키마가 깨지지 않도록 전체 목록으로 폴백.
  return filtered.length ? filtered : allIds
}

function fontRoleSchema(role) {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      kr: { type: 'string', enum: idsForRole(role, 'kr') },
      en: { type: 'string', enum: idsForRole(role, 'en') },
      reason: { type: 'string', description: '이 서체를 고른 이유 2~3문장' },
    },
    required: ['kr', 'en', 'reason'],
  }
}

export const FONT_SELECTION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    title: fontRoleSchema('title'),
    subtitle: fontRoleSchema('subtitle'),
    author: fontRoleSchema('author'),
    publisher: fontRoleSchema('publisher'),
    unify_custom_with_title: {
      type: 'boolean',
      description: '커서·기호·타임스탬프 같은 커스텀 라벨 블록에도 title과 같은 서체를 강제할지 여부. 참고 스타일이 "모든 글자/숫자/기호를 서체 하나로 통일"처럼 전면 통일을 명시할 때만 true.',
    },
  },
  required: ['title', 'subtitle', 'author', 'publisher', 'unify_custom_with_title'],
}

// tier(기본 추천/조건부 추천/실험 모드)를 함께 보여줘 AI가 "얼마나 안전한 선택인지"
// 판단할 수 있게 한다 — 실험 모드 서체는 사용자가 실험적/파격적 분위기를 원할 때만 고르도록.
function formatFontListForPrompt(ids, label) {
  return [
    `${label}:`,
    ...ids.map((id) => {
      const f = FONT_REGISTRY[id]
      // display_name(원래 폰트 이름)을 반드시 함께 보여준다 — 안 그러면 사용자가 참고
      // 스타일에 실제 폰트 이름을 직접 언급해도(예: "UwU 폰트로") AI가 그 이름과
      // font_id("uw_u")를 연결할 방법이 없다(실측 사고: font_id가 원래 이름과 형태가
      // 크게 달라지는 경우 요청이 완전히 무시됨).
      const name = f.display_name || id
      return `- ${id} ("${name}") [${f.tier}]: ${f.classification} / 분위기: ${f.mood.join(', ')} / 적합 장르: ${f.genres.join(', ')}`
    }),
  ].join('\n')
}

const FONT_SELECTION_SYSTEM = [
  '당신은 편집 디자이너로서 책 표지의 제목/부제/저자/출판사에 어울리는 서체를 고릅니다.',
  '아래 등록된 서체 중에서만 골라야 합니다(새로운 이름을 만들지 마세요).',
  '각 역할(title/subtitle/author/publisher)에 실제로 고를 수 있는 서체 목록은 이미',
  '가독성 기준으로 좁혀져 있습니다 — 즉 지금 보이는 후보 안에서는 어떤 것을 골라도',
  '해당 역할에 기술적으로 사용 가능합니다. 그 안에서 책의 분위기·장르에 가장 잘',
  '맞는 것을 고르세요.',
  '[기본 추천]은 본문까지 안정적인 서체, [조건부 추천]은 특정 장르·짧은 텍스트에',
  '적합한 서체, [실험 모드]는 강한 개성의 파격적인 서체입니다 — 사용자가 차분하거나',
  '전통적인 분위기를 원하면 [실험 모드] 서체는 피하고, 실험적·파격적 분위기를',
  '명시적으로 원할 때만 [실험 모드]를 title에 고려하세요.',
  '',
  '**사용자 메시지의 "참고 스타일" 항목을 가장 우선해서 반영하세요** — 특정 서체 계열',
  '(예: "고딕", "손글씨", "명조", 특정 서체 이름)이나 무드가 언급되면 그것을 최우선',
  '기준으로 서체를 고르고, 나머지(제목/부제 텍스트 자체의 분위기)는 보조 근거로만 쓰세요.',
  '**정확한 서체 이름이 언급되면(예: "UwU 폰트로", "Didot 서체 사용") 아래 목록에서',
  '괄호 안 표시 이름("...")이 그 이름과 일치하는 항목을 찾아 정확히 그 font_id를',
  '고르세요** — 대소문자나 띄어쓰기가 달라도 같은 이름이면 매칭해야 합니다. 요청한',
  '이름의 서체가 목록에 아예 없으면 임의로 다른 서체를 고르지 말고 가장 비슷한',
  '분위기의 서체를 고르되, reason 필드에 "요청한 OO 서체는 등록되어 있지 않아 대신',
  'XX를 사용함"이라고 명시하세요.',
  '"피하고 싶은 방향"(avoid)이 있으면 그것은 선호가 아니라 **반드시 지켜야 하는 제약**',
  '입니다 — 예를 들어 avoid에 특정 서체 인상(예: "손글씨체 금지")이 있으면 참고 스타일',
  '해석과 상충하더라도 avoid를 우선하세요.',
  '',
  '**참고 스타일이 등록되지 않은 서체 이름을 지정하면(아래 목록에 없는 이름), 그',
  '이름 자체를 무시하지 말고 주변 문맥의 "느낌"(예: "손글씨형", "격식있는", "굵고',
  '거친")을 목록에서 그 느낌과 가장 가까운 서체로 반영하세요.** 아무 무난한 서체로',
  '대충 대체하는 것("아무거나 매칭")은 금지 — 예를 들어 존재하지 않는 손글씨/캐주얼',
  '서체 이름이 나오면 목록에서 손글씨·캐주얼 계열(예: 분위기 태그에 "손글씨", "캐주얼",',
  '"즉흥적"이 있는 항목)을 우선 고르고, 격식있는 클래식 세리프(예: Didot류)처럼',
  '느낌이 반대인 서체로 대체하지 마세요.',
  '',
  formatFontListForPrompt(FONT_REGISTRY_KR_IDS, '## 한글 서체 목록'),
  '',
  formatFontListForPrompt(FONT_REGISTRY_EN_IDS, '## 영문 서체 목록'),
  '',
  '## 서체 개수 제한 (반드시 지킬 것)',
  '표지 전체(한글+영문 합산)에서 서로 다른 서체는 최대 2종까지만 허용된다. 다음',
  '두 패턴 중 하나만 고른다:',
  '(A) 제목만 [실험 모드]류 개성 있는 서체 1종, 나머지(부제·저자·출판사)는 전부',
  '    같은 무난한 서체 1종으로 통일 — 총 2종.',
  '(B) 제목을 포함한 모든 요소가 같은 개성 있는 서체 1종을 공유 — 총 1종.',
  '3종 이상(예: 제목·부제·저자가 각각 다른 서체)은 금지. 부제/저자/출판사끼리',
  '서로 다른 서체를 쓰는 것도 금지 — 이 셋은 항상 서로 같아야 한다.',
  '',
  '**중요: 한 역할(제목 등) 안에서 한글 서체와 영문 서체는 반드시 같은 성격끼리 짝지어라.**',
  '"종수"는 한글+영문을 합쳐서 세지만, 그렇다고 한글과 영문을 아무렇게나 따로 골라도',
  '된다는 뜻이 아니다 — 굵고 각진 디스플레이형 한글 제목 서체에 가늘고 우아한 클래식',
  '세리프(Didot류) 영문을 짝짓는 식으로 두 서체의 무게감·인상이 서로 다르면, 개수',
  '규칙(2종)을 지켰어도 실제로는 서로 다른 스타일 3~4가지가 뒤섞인 것처럼 보여',
  '금지 사항을 어긴 것으로 간주한다. 제목의 한글 서체를 고를 때 그 서체의 mood/',
  'classification과 비슷한 무게감·톤을 가진 영문 서체를 짝으로 고르고(예: 두껍고',
  '개성 있는 한글 디스플레이체 ↔ 두껍고 개성 있는 영문 디스플레이/산세리프체, 차분한',
  '한글 명조 ↔ 차분한 영문 세리프), 나머지(부제·저자·출판사) 역할도 마찬가지로 한글/',
  '영문 짝의 무게감을 맞춰라.',
  '',
  '## unify_custom_with_title 플래그',
  '표지에는 title/subtitle/author/publisher 외에도 "custom" 역할 블록(커서 기호, 시각',
  '표시, 시스템 문구 같은 짧은 라벨)이 있을 수 있습니다. 이 블록들은 기본적으로 무난한',
  '표지 기본 서체로 렌더링되며, 그것으로 충분한 경우가 대부분입니다. 하지만 참고',
  '스타일이 "모든 한글/숫자/기호를 서체 하나로 통일한다"처럼 표지 전체를 하나의',
  '타이포그래피 정체성으로 통일하라고 명시하면, unify_custom_with_title을 true로',
  '설정해 그 라벨들도 title과 같은 서체를 쓰게 하세요. 그런 지시가 없으면 false로',
  '두세요(기본값).',
].join('\n')

export async function selectCoverFonts({ info = {} }) {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY 없음')
  const model = process.env.ANTHROPIC_MODEL_LITE || 'claude-haiku-4-5'
  const client = new Anthropic({ apiKey })

  const userPrompt = [
    `제목: ${info.title || '-'}`,
    `부제: ${info.subtitle || '-'}`,
    `저자: ${info.author || '-'}`,
    `출판사: ${info.publisher || '-'}`,
    info.intent ? `수정 요청: ${info.intent}` : '',
    info.avoid ? `\n## 피하고 싶은 방향 (반드시 지켜야 하는 제약)\n${info.avoid}` : '',
    info.reference_style ? `\n## 참고 스타일 (최우선 반영 — 서체 계열/무드 언급이 있으면 그것을 최우선으로)\n${info.reference_style}` : '',
  ].filter(Boolean).join('\n')

  const resp = await client.messages.create({
    model,
    // 500이었을 때 title/subtitle/author/publisher 4개 역할 각각의 reason(2~3문장)까지
    // 합친 JSON이 중간에 잘려 "Unterminated string in JSON" 파싱 에러가 실측됨(2026-07-22,
    // 4건 연속 재현) — 매번 기본 서체로 조용히 폴백되어 사용자가 요청한 서체가 무시됨.
    max_tokens: 1500,
    system: [{ type: 'text', text: FONT_SELECTION_SYSTEM, cache_control: { type: 'ephemeral' } }],
    output_config: { format: { type: 'json_schema', schema: FONT_SELECTION_SCHEMA } },
    messages: [{ role: 'user', content: userPrompt }],
  })

  const text = resp.content.find((b) => b.type === 'text')?.text || ''
  if (!text) throw new Error(`selectCoverFonts: LLM 응답 비어있음 (stop_reason: ${resp.stop_reason})`)

  let result = JSON.parse(text)

  // Fallback: 선택한 폰트가 fontRegistry에 없으면 기본 폰트로 대체
  const safeFont = (fontId, script) => {
    if (!FONT_REGISTRY[fontId]) {
      console.warn(`[selectCoverFonts] 폰트 없음: ${fontId}, 기본값으로 대체`)
      return script === 'kr' ? 'pretendard' : 'helvetica_neue'
    }
    return fontId
  }

  result = {
    title: { kr: safeFont(result.title?.kr, 'kr'), en: safeFont(result.title?.en, 'en'), reason: result.title?.reason || '' },
    subtitle: { kr: safeFont(result.subtitle?.kr, 'kr'), en: safeFont(result.subtitle?.en, 'en'), reason: result.subtitle?.reason || '' },
    author: { kr: safeFont(result.author?.kr, 'kr'), en: safeFont(result.author?.en, 'en'), reason: result.author?.reason || '' },
    publisher: { kr: safeFont(result.publisher?.kr, 'kr'), en: safeFont(result.publisher?.en, 'en'), reason: result.publisher?.reason || '' },
    unify_custom_with_title: result.unify_custom_with_title === true,
  }

  return result
}

// =====================================================================
// selectCoverColors — 레이아웃/서체와도 별개인 3차 호출로 책의 장르·주제·감정·
// 분위기만 분석한다(2026-07-21~). hex는 AI가 절대 만들지 않는다 — 실제 배색은
// resolveBlocksLayout의 pickBestColorSet()이 업로드된 400개 실제 배색 데이터셋
// (src/core/colorPaletteData.json)에서 코드로 결정론적으로 고른다.
// =====================================================================

export const COLOR_ANALYSIS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    primary_genre: { type: 'string', enum: GENRES },
    core_themes: { type: 'array', items: { type: 'string' } },
    core_emotions: { type: 'array', items: { type: 'string' } },
    desired_moods: { type: 'array', items: { type: 'string' } },
    avoid_moods: { type: 'array', items: { type: 'string' } },
    mentioned_colors: {
      type: 'array',
      items: { type: 'string' },
      description: '참고 스타일 등에서 사용자가 직접 언급한 색 이름(예: "코발트블루", "레몬 옐로", "탠저린 오렌지"). 언급이 없으면 빈 배열.',
    },
    brightness_direction: { type: 'string', enum: ['light', 'medium', 'dark'] },
    reason: { type: 'string', description: '이 장르/분위기로 판단한 이유 2~3문장' },
  },
  required: ['primary_genre', 'core_themes', 'core_emotions', 'desired_moods', 'avoid_moods', 'mentioned_colors', 'brightness_direction', 'reason'],
}

export async function selectCoverColors({ info = {} }) {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY 없음')
  const model = process.env.ANTHROPIC_MODEL_LITE || 'claude-haiku-4-5'
  const client = new Anthropic({ apiKey })

  const system = [
    '당신은 편집 디자이너로서 책 표지의 배경색·글자색을 고르기 위한 사전 분석을 합니다.',
    '실제 색상 값(hex)은 직접 고르지 않습니다 — 대신 이 책에 가장 잘 맞는 장르 하나와',
    '핵심 주제·감정·원하는 분위기·피하고 싶은 분위기·전체적인 밝기 방향만 분석하세요.',
    '',
    '**"참고 스타일" 항목을 가장 우선해서 읽으세요** — 여기에 색 이름이나 색조가 직접',
    '언급되면(예: "코발트블루를 사용하고", "레몬 옐로와 탠저린 오렌지로 처리") 그 단어를',
    'mentioned_colors 배열에 그대로 담으세요. 이 값이 최종 배색 선택에 가장 크게 반영됩니다.',
    '참고 스타일에 색 언급이 없으면 mentioned_colors는 빈 배열로 두고, 설명에서',
    '분위기만 추론하세요.',
    '"피하고 싶은 방향"(avoid)은 선호가 아니라 **반드시 지켜야 하는 제약**입니다 —',
    '거기에 색 관련 언급(예: "파스텔 금지", "색상 사용 금지")이 있으면 desired_moods/',
    'mentioned_colors보다 우선해서 avoid_moods와 brightness_direction 판단에 반영하세요.',
    '장르 이름만 보고 상투적으로 판단하지 말고, 책의 구체적인 설명을 먼저 읽으세요.',
    `가능한 장르(반드시 이 중 하나): ${GENRES.join(', ')}`,
  ].join('\n')

  const userPrompt = [
    `제목: ${info.title || '-'}`,
    `부제: ${info.subtitle || '-'}`,
    `저자: ${info.author || '-'}`,
    `출판사: ${info.publisher || '-'}`,
    info.description ? `설명(분석 참고용): ${info.description}` : '',
    info.avoid ? `\n## 피하고 싶은 방향 (반드시 지켜야 하는 제약)\n${info.avoid}` : '',
    info.reference_style ? `\n## 참고 스타일 (최우선 반영 — 색상 언급을 mentioned_colors로 추출)\n${info.reference_style}` : '',
  ].filter(Boolean).join('\n')

  const resp = await client.messages.create({
    model,
    // selectCoverFonts와 같은 이유(2026-07-22) — core_themes/core_emotions/desired_moods/
    // avoid_moods/mentioned_colors 배열 5개 + reason까지 담으면 500으로 잘릴 위험이 같다.
    max_tokens: 1500,
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    output_config: { format: { type: 'json_schema', schema: COLOR_ANALYSIS_SCHEMA } },
    messages: [{ role: 'user', content: userPrompt }],
  })

  const text = resp.content.find((b) => b.type === 'text')?.text || ''
  if (!text) throw new Error(`selectCoverColors: LLM 응답 비어있음 (stop_reason: ${resp.stop_reason})`)
  return JSON.parse(text)
}

// =====================================================================
// selectBlockColors — 레이아웃(blocks[] 스키마)과 완전히 분리된 4차 호출(2026-07-24~).
// blocks[] 스키마에 color_hex 필드를 직접 추가했다가 "Grammar compilation timed out"으로
// 생성 자체가 막히는 사고가 실측됨 — 스키마 복잡도 상한을 이미 넘긴 상태라 필드 하나도
// 못 얹는다. 그래서 selectCoverFonts/selectCoverColors와 같은 패턴으로 독립 호출을 쓴다.
// hex는 여기서도 AI가 직접 만들지 않는다(selectCoverColors와 같은 원칙) — 색 이름이나
// 사용자가 직접 준 hex 문구(color_mention)만 받고, 실제 hex 결정은 호출자가
// resolveNamedColor()로 사전 조회한다(사용자가 hex를 직접 줬으면 그 값 그대로 통과).
// =====================================================================

export const BLOCK_COLOR_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    block_colors: {
      type: 'array',
      minItems: 0,
      description: '기본 글자색과 다른 색이 필요한 블록만 담는다. 필요 없으면 빈 배열.',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: { type: 'string', description: '입력으로 받은 블록 목록의 id를 그대로.' },
          color_mention: {
            type: 'string',
            description: '이 블록에 적용할 색. 참고 스타일에 hex(#RRGGBB)가 명시돼 있으면 그 hex를 그대로, 색 이름만 있으면(예: "코랄", "포레스트그린") 그 이름을 그대로 적는다 — hex를 직접 만들어내지 마라.',
          },
        },
        required: ['id', 'color_mention'],
      },
    },
  },
  required: ['block_colors'],
}

export async function selectBlockColors({ info = {}, blocks = [] }) {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY 없음')
  const model = process.env.ANTHROPIC_MODEL_LITE || 'claude-haiku-4-5'
  const client = new Anthropic({ apiKey })

  const system = [
    '당신은 편집 디자이너로서 표지 텍스트 블록마다 어떤 색을 쓸지 정합니다.',
    '아래 "참고 스타일"에 역할·카테고리별 색상이 명시돼 있으면(예: "제목은 코랄,',
    '숫자는 밝은 주황, 문자열은 하늘색"), 그 설명과 각 블록의 역할(role)·내용(text)을',
    '대조해 해당하는 블록에만 색을 배정하세요. 지시가 hex(#RRGGBB)를 직접 줬으면',
    'color_mention에 그 hex를 그대로 쓰고, 색 이름만 줬으면(예: "포레스트그린") 그',
    '이름을 그대로 쓰세요 — hex를 직접 계산해서 만들지 마세요.',
    '지시된 색과 무관한 블록, 또는 참고 스타일에 색상 지시 자체가 없으면 그 블록은',
    'block_colors 배열에 넣지 마세요(기본 글자색을 그대로 씁니다).',
    '한 블록 텍스트 안에 서로 다른 색이 섞여야 하는 경우(예: "+ 의자 01"에서 +만',
    '다른 색)는 블록을 쪼갤 수 없으니, 그 블록 전체에 가장 두드러지는 색 하나만',
    '배정하세요.',
  ].join('\n')

  const blockList = blocks.map((b) => `- id="${b.id}" role=${b.role}: "${String(b.text || '').slice(0, 80)}"`).join('\n')

  const userPrompt = [
    info.reference_style ? `## 참고 스타일 (색상 지시의 출처)\n${info.reference_style}` : '## 참고 스타일 없음',
    '',
    '## 블록 목록',
    blockList || '(블록 없음)',
  ].join('\n')

  const resp = await client.messages.create({
    model,
    max_tokens: 1500,
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    output_config: { format: { type: 'json_schema', schema: BLOCK_COLOR_SCHEMA } },
    messages: [{ role: 'user', content: userPrompt }],
  })

  const text = resp.content.find((b) => b.type === 'text')?.text || ''
  if (!text) throw new Error(`selectBlockColors: LLM 응답 비어있음 (stop_reason: ${resp.stop_reason})`)
  const result = JSON.parse(text)
  return Array.isArray(result.block_colors) ? result.block_colors : []
}

// =====================================================================
// DESIGN_SYSTEM/DESIGN_SCHEMA — 단일 호출(generateCoverDesignLite, 아래)로 표지의
// 모든 구조적 수치를 직접 결정한다. 드롭다운/버킷 평균을 거치지 않고, 책 내용을
// "타이포그래피 디자이너"가 직접 수치를 정하듯 연속값으로 산출한다.
// =====================================================================
// === 2026-06-30 전면 개편: 슬롯형 → blocks[] 자유배치 ===
// 예전엔 title_align_left/subtitle_align_left/author_align_left처럼 "역할이 이름 붙은
// 필드"였다. 그러면 AI가 아무리 자유도를 받아도 "이건 제목, 이건 부제, 이건 저자"라는
// 틀 안에서만 움직여서, 결국 제목 위·부제 그 아래·저자 맨 아래라는 안전한 한 줄 스택형으로
// 계속 수렴했다(실측: 본문/부제/저자가 거의 항상 같은 x, 저자는 거의 항상 하단중앙).
// 이제 텍스트를 "독립된 시각 블록의 배열"로 다룬다 — 각 블록은 그리드 칸/행 좌표와
// 크기·정렬·굵기를 각자 가지며, 같은 줄에 쌓일지 따로 떨어질지는 AI가 그리드 좌표로
// 직접 정한다(코드가 "같은 축이면 자동으로 아래로 스택" 같은 보정을 하지 않는다).
const DESIGN_SYSTEM = [
  '당신은 책 내용을 읽고 의미를 해석해 텍스트 기반 표지 디자이너다.',
  '도형·사진 없이 텍스트 위치·크기·분절로만 구조를 만든다.',
  '',
  '## STEP 1 — 콘텐츠 해석:',
  '"참고 스타일"이 구도·배치·서체 계열을 결정하는 가장 강한 근거다 — 열 구성, 정렬,',
  '서체 이름 등 구체적 지시를 최우선으로 따르라.',
  '"피하고 싶은 방향"(avoid)은 선호가 아니라 **반드시 지켜야 하는 제약**이다 — 참고',
  '스타일과 충돌하면 avoid가 항상 이긴다.',
  '',
  '## STEP 2 — 정보 선별:',
  '**금지**: description, body_text는 "내용을 이해하기 위한 분석 자료"일 뿐, 표지에',
  '그대로 옮겨 적는 원고가 아니다. 문장·문단 그대로 blocks에 옮기지 마라. 표지에는',
  '기본적으로 title/subtitle/author/publisher만 쓴다. body_text를 표지에 노출하려면',
  '참고 스타일에 그렇게 **명시적으로** 요청돼 있어야 하며, 그 경우에도 핵심 단어 3~5개',
  '또는 60자 이내 한 문장만 쓴다 — 문단을 여러 블록으로 나눠 배치하지 마라.',
  '불필요한 요소는 blocks에 넣지 마라.',
  '',
  '## STEP 3~6 — 판형/구도/배치/크기:',
  '판형: 콘텐츠 의미에 따라 결정. 데이터셋 평균(148×210)으로 수렴하지 말 것.',
  '구도(composition_type): 12개 전략 중 책에 맞는 하나만 고르기. 매번 같은 것 반복 금지.',
  '배치: blocks[] 배열에 각 요소를 독립 블록으로. 최소 2개 블록은 서로 다른 column_start.',
  'grid_columns(2~12), grid_rows(2~24)로 페이지 분할.',
  '크기: font_size_pt는 7~400pt 자유. 강한 대비(제목 80pt, 저자 8pt)도 됨.',
  '',
  '## 긴 목록 처리:',
  '5개 이상 항목은 \\n으로 구분해 한 블록에. 항목마다 블록 금지 (JSON 크기 초과 실패).',
  '',
  '## 절대 금지:',
  '- 텍스트 겹침. 텍스트 < 6pt 또는 저자 < 8pt.',
  '- **어절 중간 끊기.** 한 단어를 여러 블록/여러 줄로 쪼갤 때도 반드시 띄어쓰기 경계에서만',
  '  나눠라. 음절 하나만 따로 블록에 담지 마라.',
  '  나쁜 예: "오늘도"→"오늘"+"도", "놀았습니다"→"놀았습니"+"다" (음절이 고아처럼 떨어짐).',
  '  좋은 예: "오늘도 골목에서 놀았습니다"→"오늘도"+"골목에서"+"놀았습니다" (완전한 어절 단위).',
  '  하이픈(-) 등 기호로 단어를 끊어 표시하는 것도 금지. 텍스트가 폭을 넘으면 font_size_pt를',
  '  줄이거나 띄어쓰기 위치에서 줄바꿈해라 — 글자 수로 기계적으로 자르지 마라.',
  '- **고아 줄(widow).** 제목을 여러 블록으로 쪼갤 때 마지막 블록에 조사나 1글자짜리',
  '  단어 하나만("도", "의" 등) 단독으로 남기지 마라 — 최소 2어절 이상 담거나, 앞',
  '  블록의 마지막 어절 하나를 마지막 블록으로 옮겨 균형을 맞춰라.',
  '- 저자를 제목처럼 보이게 배치 (시각 위계 역전 실패 사례).',
  '- 폰트에 없는 기호 사용. 필수면 glyph_matrix 명시 사용.',
  '  glyph_matrix로 음절/어절을 감쌀 괄호는 glyph_bracket으로 고른다(기본 lenticular=【】,',
  '  angle=<>, paren=(), square=[], curly={}) — 참고 스타일이 특정 괄호 모양을 원하면 반영.',
  '- margin 밖 배치 (edge_clip 의도 제외).',
  '',
  '## 참고 레이아웃:',
  '가장 맞는 1~2개 표지의 비율만 참고. 좌표 베끼기 금지.',
  '**첫 필드 reference_calculation에 판단을 먼저 적을 것.**',
  '',
  '## 요소 선택/효과:',
  'keywords_separator: slash/comma/dot/linebreak 중 선택.',
  'font_strategy: serif/sans/mixed.',
  'title_effect: none(기본)/gradient_tracking/vertical_stretch/baseline_jitter/scatter — 의도 반영만.',
  '회전 텍스트: id를 "rotate_"로 시작하면 자동 90도 회전.',
].join('\n')

const DESIGN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    // 계산을 숫자보다 먼저 시키는 필드 — 스키마 첫 필드여야 AI가 좌표를 먼저 찍고 나서야
    // 계산을 "설명"하는 사고(실측: rationale엔 계산식 적어놓고 실제 필드는 다른 값)를 막는다.
    reference_calculation: {
      // 2026-07-21: 길이 요구를 2~3줄→1줄로 줄여 출력 토큰(=비용)을 아낀다. 필드의
      // 기능(좌표를 먼저 계산하게 강제하는 순서 트릭)은 그대로 유지 — 한 줄이어도
      // "숫자를 먼저 계산하고 나서 blocks를 채운다"는 순서 자체가 핵심이라 효과는 유지됨.
      type: 'string',
      description: '참고 표지 1개의 zone.x(%)→column_start 환산식 한 줄. 예: "REF_0001 zone.x=8%, cols=6 → col_start≈1".',
    },
    genre: { type: 'string', description: '가장 가까운 편집 데이터 장르명' },
    composition_type: {
      type: 'string',
      enum: [
        'quiet_minimal', 'asymmetric_minimal', 'type_dominant', 'multi_column_information',
        'modular_grid', 'split_field', 'vertical_axis', 'dense_text_block', 'poster_type',
        'catalog_index', 'centered_classic', 'free_typographic_field',
      ],
      description: '책에 맞는 구조적 전략 하나. quiet_minimal/centered_classic을 매번 기본값처럼 고르지 말 것 — 책마다 다르게.',
    },
    width_mm: { type: 'number' }, height_mm: { type: 'number' },
    margin_top: { type: 'number' }, margin_bottom: { type: 'number' },
    margin_left: { type: 'number' }, margin_right: { type: 'number' },
    grid_columns: { type: 'integer', description: '2~12. 다단/비대칭엔 6 이상.' },
    grid_rows: { type: 'integer', description: '2~120. 보통 2~24. 세로 항목이 많은 밀도 높은 표는 필요한 행수만큼(60~90도 가능) 크게 — 작으면 초과분이 마지막 행에 겹친다.' },
    baseline_grid: { type: 'integer' },
    font_class: { type: 'string', enum: ['serif', 'sans'] },
    // font_choice_en/kr(실제 서체 선택)은 여기 넣으면 Anthropic 구조화 출력의 grammar
    // 컴파일이 시간 초과로 400 에러를 내는 게 실측됨(enum 총량이 스키마 복잡도 한계를
    // 넘김) — 전체 생성이 통째로 실패하는 것보다는 서체 선택 기능을 포기하는 게 낫다.
    // 폰트 오버라이드 배관(resolveParams.js/generate.js)은 남겨두되 LLM에는 노출하지 않는다.
    letter_spacing: { type: 'integer', description: '-10~20 (이 폰트 조합은 -10 미만에서 한글 어절 공백이 사라지는 렌더링 결함이 실측됨, 반드시 -10 이상으로)' },
    font_strategy: { type: 'string', enum: ['serif', 'sans', 'mixed'], description: '전체 고딕 / 전체 명조 / 고딕+명조 혼용' },
    font_mix_pattern: { type: 'string', enum: ['title_serif', 'title_sans', 'subtitle_serif', 'all_same'], description: 'font_strategy=mixed일 때만 의미' },
    keywords_separator: { type: 'string', enum: ['slash', 'comma', 'dot', 'linebreak'], description: 'keywords 블록을 쓸 때만 의미' },
    title_effect: { type: 'string', enum: ['none', 'gradient_tracking', 'vertical_stretch', 'baseline_jitter', 'scatter'] },
    title_effect_intensity: { type: 'number', description: '0~1' },
    blocks: {
      type: 'array',
      // Anthropic 구조화 출력은 array의 minItems를 0 또는 1만 지원한다(실측: 400 에러
      // "minItems values other than 0 or 1 are not supported") — 3 같은 값을 쓰면
      // 스키마 자체가 거부되어 AI 호출이 통째로 실패하고 조용히 규칙 기반으로 떨어진다.
      // 개수 제한은 resolveBlocksLayout()에서 코드로(9개 초과분 자르기 등) 처리한다.
      description: '텍스트 블록 배열. 포멀은 3~6개, scatter/dense는 10~20개+. 개수 제한 없음. 제목 필수 포함.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'content_source', 'column_start', 'column_span', 'row_start', 'row_span', 'text_align', 'font_size_pt', 'bold'],
        properties: {
          id: { type: 'string', description: '예: title_1, subtitle, author, publisher, keywords, summary' },
          layout_mode: { type: 'string', enum: ['text', 'glyph_matrix'], description: '기본 text. 대괄호/음절/기호 매트릭스면 glyph_matrix.' },
          content_source: {
            type: 'string',
            enum: ['title', 'subtitle', 'author', 'publisher', 'keywords', 'summary', 'custom'],
            description: '텍스트 출처. custom이면 custom_text 사용.',
          },
          custom_text: { type: 'string', description: 'content_source=custom일 때만.' },
          glyph_unit: { type: 'string', enum: ['syllable', 'word'], description: 'glyph_matrix 전용. 한글 제목은 보통 syllable.' },
          glyph_columns: { type: 'integer', description: 'glyph_matrix 전용. 행당 셀 수 4~16.' },
          glyph_stair: { type: 'boolean', description: 'glyph_matrix 전용. 계단형 비대칭 여부.' },
          glyph_bracket: {
            type: 'string',
            enum: ['lenticular', 'angle', 'paren', 'square', 'curly'],
            description: 'glyph_matrix 전용. 각 음절/어절을 감싸는 괄호 종류. lenticular=【】(기본), angle=<>, paren=(), square=[], curly={}.',
          },
          column_start: { type: 'integer', description: '1부터, grid_columns 이하. absolute_x_mm면 무시.' },
          column_span: { type: 'integer', description: '1~grid_columns. absolute_x_mm면 폭 계산용 참고만.' },
          row_start: { type: 'integer', description: '1부터, grid_rows 이하. absolute_y_mm면 무시.' },
          row_span: { type: 'integer', description: '1부터. absolute_y_mm면 높이 계산용 참고만.' },
          absolute_x_mm: { type: 'number', description: 'scatter 전용. 왼쪽 끝 기준 mm. 음수/폭초과면 가장자리 클리핑, edge_clip=true와 함께.' },
          absolute_y_mm: { type: 'number', description: 'scatter 전용. 위쪽 끝 기준 mm.' },
          edge_clip: { type: 'boolean', description: 'true면 경계 밖 배치 보정 없이 그대로(잘림 효과). scatter+absolute_x_mm와 함께.' },
          text_align: { type: 'string', enum: ['left', 'center', 'right'] },
          font_size_pt: { type: 'number', description: '7~400pt 자유. 지면채움 100~300pt, 산포/dense 7~14pt.' },
          bold: { type: 'boolean' },
          // rotate_deg/rule_orientation/full_bleed는 추가했다가 Anthropic 구조화 출력이
          // "Schema is too complex"로 확정 거부하는 사고가 실측되어 도로 제거함(2026-07-03).
          // font_choice_en/kr을 뺐던 것과 같은 이유 — 스키마 복잡도 상한을 넘기면 매번
          // 실패하므로, 매력적인 기능 하나보다 "매번 생성 자체가 되는 것"이 우선이다.
          // color_hex(블록별 색상 지정)도 2026-07-24에 추가했다가 같은 이유로 도로 뺐다 —
          // enum이 없는 단순 string이라 안전할 거라 예상했지만, 실제 라이브 호출에서
          // "Grammar compilation timed out" 400 에러가 재현되어 생성 자체가 막혔다. blocks[]
          // 스키마에 필드를 더 추가하는 방식은 이미 한계 근처라 이 접근은 포기 — 색상 다양화가
          // 필요하면 selectCoverFonts처럼 이 호출과 완전히 분리된 별도 3차 호출로 구현해야 한다.
        },
      },
    },
    // 2026-07-21: 2~3문장→1문장으로 축소해 출력 토큰을 아낀다. generation_log.md의
    // "디자인 판단" 섹션에만 쓰이는 설명 텍스트라 로그 가독성은 약간 떨어지지만
    // 디자인 결과물 자체(실제 블록 좌표·서체·색상)에는 영향 없다.
    rationale: { type: 'string', description: '왜 이 구도와 블록 배치를 선택했는지 1문장, 핵심만' },
  },
  required: [
    'reference_calculation', 'genre', 'composition_type',
    'width_mm', 'height_mm', 'margin_top', 'margin_bottom', 'margin_left', 'margin_right',
    'grid_columns', 'grid_rows', 'baseline_grid', 'font_class', 'letter_spacing', 'font_strategy',
    'title_effect', 'title_effect_intensity', 'blocks', 'rationale',
  ],
}

// generateCoverDesignLite — 실제 사용되는 유일한 표지 생성 호출.
// 모델: Sonnet. DESIGN_SYSTEM/DESIGN_SCHEMA(위)를 그대로 재사용한다.
// (구 버전엔 editorialProfiles/layoutMatches/referenceImages까지 받는 "풀" 버전
// generateCoverDesign()이 따로 있었으나, 실제로는 어디서도 호출되지 않는 죽은
// 코드였다 — 2026-07-21 제거. /api/generate가 실제로 부르는 건 이 함수뿐이다.)
export async function generateCoverDesignLite({ info = {}, referenceText = '', intentHint = null }) {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY 없음')
  const client = new Anthropic({ apiKey })

  const userPrompt = [
    info.title      ? `제목: ${info.title}` : '',
    info.subtitle   ? `부제: ${info.subtitle}` : '',
    info.author     ? `저자: ${info.author}` : '',
    info.publisher  ? `출판사: ${info.publisher}` : '',
    info.description ? `설명(분석 참고용 — 표지에 그대로 옮기지 말 것): ${info.description}` : '',
    info.body_text  ? `본문 일부(분석 참고용 — 표지에 그대로 옮기지 말 것. 노출은 참고 스타일/의도가 명시적으로 요청할 때만): ${info.body_text}` : '',
    info.intent     ? `\n## 수정 요청 (최우선으로 반영하라)\n${info.intent}` : '',
    info.avoid      ? `\n## 피하고 싶은 방향 (반드시 지켜야 하는 제약 — 참고 스타일과 충돌하면 이것이 우선)\n${info.avoid}` : '',
    info.reference_style ? `\n## 참고 스타일 (구도·배치·서체·색상 결정의 가장 강한 근거 — 최우선 반영)\n${info.reference_style}` : '',
    intentHint?.compositionMode
      ? `\n## 키워드 분석 참고 힌트 (강제 아님, 참고만 — 참고 스타일/수정 요청과 충돌하면 그것을 우선하라)\n추정 구도: ${intentHint.compositionMode} / 근거: ${intentHint.rationale || intentHint._source || ''}`
      : '',
    referenceText ? `\n## 실제 표지 데이터셋 레퍼런스 (복제 금지 — 판형/여백/위치 비율을 변용하라)\n${referenceText}` : '',
  ].filter(Boolean).join('\n')

  const model = process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-6'

  // "Grammar compilation timed out"(400)은 스키마 자체가 항상 거부되는 게 아니라
  // Anthropic 서버 쪽 구조화 출력 컴파일러가 그 순간 부하/타이밍에 따라 간헐적으로
  // 실패하는 것으로 실측됨(같은 스키마가 재시도 시 성공하는 사례 확인). 스키마를 계속
  // 깎아내는 대신, 이 특정 에러에 한해 재시도한다. 1회 재시도로는 부족한 사례가
  // 실측됨(2연속 타임아웃 후 폴백) — 2회로 늘린다. 타임아웃으로 실패한 요청은
  // 출력 토큰이 생성되기 전에 끊기므로 추가 재시도의 비용 영향은 미미하다.
  //
  // 2026-07-21 버그 수정: catch 블록이 attempt 번호와 무관하게 항상 즉시 throw해서
  // 실제로는 단 한 번도 재시도가 일어나지 않았다(위 주석의 "2회로 늘린다"는 사실이
  // 아니었음) — 그 결과 이 특정 일시적 오류에서도 매번 사용자가 수동으로 "생성"을
  // 다시 눌러야 했고, 그때마다 이미 성공했던 서체/색상 선택 호출까지 포함한 전체
  // 파이프라인을 처음부터 다시 결제했다. grammar-timeout류 오류만 좁게 식별해
  // 재시도하고, 그 외 오류(인증 실패, 잘못된 요청 등 재시도해도 성공할 리 없는 것)는
  // 즉시 던져 불필요한 재시도로 시간/비용을 낭비하지 않는다.
  const isGrammarTimeout = (e) => e?.status === 400 && /grammar|compil|timed? ?out/i.test(String(e?.message || ''))
  let resp
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      resp = await client.messages.create({
        model,
        max_tokens: 4000,
        system: [{ type: 'text', text: DESIGN_SYSTEM, cache_control: { type: 'ephemeral' } }],
        output_config: { format: { type: 'json_schema', schema: DESIGN_SCHEMA } },
        messages: [{ role: 'user', content: userPrompt }],
      })
      break
    } catch (e) {
      if (!isGrammarTimeout(e) || attempt === 2) throw e
      console.warn(`[imprint-cover] generateCoverDesignLite grammar timeout, 재시도 ${attempt + 1}/2:`, String(e.message || e))
    }
  }

  const text = resp.content.find((b) => b.type === 'text')?.text || ''
  if (!text) throw new Error(`LLM 응답 비어있음 (stop_reason: ${resp.stop_reason})`)

  // stop_reason이 'max_tokens'면 서버가 답을 끊은 것 — JSON.parse가 우연히 성공해도
  // 뒷부분 블록(예: 8개 항목 표에서 마지막 1~2행의 이름/가격)이 통째로 빠진 불완전한
  // 결과다. 예전엔 이 경우도 조용히 렌더링돼 사용자가 눈치채기 전엔 몰랐다 — 명시적으로 실패시킨다.
  if (resp.stop_reason === 'max_tokens') {
    throw new Error('LLM 응답이 max_tokens 한도에서 잘림 — 콘텐츠(특히 body_text)가 너무 길 수 있습니다. 항목 수를 줄이거나 다시 시도하세요.')
  }

  let parsed
  try { parsed = JSON.parse(text) } catch (e) {
    throw new Error(`LLM JSON 파싱 실패 (stop_reason: ${resp.stop_reason}, text 앞 100자: ${text.slice(0, 100)})`)
  }

  if (!parsed.blocks || !Array.isArray(parsed.blocks) || parsed.blocks.length === 0) {
    throw new Error(`LLM blocks 배열 없음 (composition: ${parsed.composition_type}, keys: ${Object.keys(parsed).join(',')})`)
  }

  return parsed
}

const SYSTEM = [
  '당신은 한국어 편집 디자인 어시스턴트입니다.',
  '책 표지의 "성격(자연어 입력)"과 시스템이 산출한 수치 파라미터를 보고,',
  '표지의 컨셉/요약/디자인 근거/타이포·레이아웃 스타일 가이드를 제안합니다.',
  '특정 출판사·디자이너 스타일을 복제하지 말고, 구조적 특징(여백/위계/정렬/밀도/판형)으로만 해석하세요.',
  '함께 첨부된 참고 이미지가 있다면, 실제로 보고 그리드 분할/여백 비율/정렬/대비 같은',
  '구조적 패턴만 골라내어 디자인 근거·스타일 가이드를 미세조정하는 데 사용하세요.',
  '이미지의 글자·로고·브랜드를 그대로 베끼거나 텍스트로 언급하지 말고, 구조만 참고합니다.',
  '간결하고 실무적으로, 과장 없이 작성합니다.',
].join('\n')

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    llm_summary: { type: 'string', description: '표지가 전달하려는 인상 2~3문장 요약' },
    llm_concept: { type: 'string', description: '한 줄 컨셉 문장' },
    llm_design_rationale: { type: 'string', description: '판형·여백·위계 선택의 근거' },
    llm_style_guide: { type: 'string', description: '타이포/정렬/그리드 운용 가이드' },
  },
  required: ['llm_summary', 'llm_concept', 'llm_design_rationale', 'llm_style_guide'],
}

export async function enrich({ info = {}, nl = {}, params = {}, referenceImages = [] }) {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY 없음')
  const model = process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-6'
  const client = new Anthropic({ apiKey })

  const userPrompt = [
    '## 책 정보',
    `제목: ${info.title || '-'} / 부제: ${info.subtitle || '-'}`,
    `저자: ${info.author || '-'} / 편집자: ${info.editor || '-'}`,
    `설명: ${info.description || '-'}`,
    `키워드: ${info.keywords || '-'}`,
    '',
    '## 책 성격(자연어)',
    `종류: ${nl.book_type || '-'} / 장르: ${nl.genre_nl || '-'}`,
    `판형 감각: ${nl.format_sense || '(기본)'} / 정보 밀도: ${nl.density || '(기본)'}`,
    `분위기: ${(nl.moods || []).join(', ') || '-'}`,
    `제목 처리: ${(nl.title_treatments || []).join(', ') || '-'}`,
    `레이아웃: ${(nl.layout_directions || []).join(', ') || '-'}`,
    `참고 스타일: ${nl.reference_style || '-'}`,
    '',
    '## 시스템 산출 수치',
    `판형 ${params.page_size} (${params.width_mm}×${params.height_mm}mm), 여백 T/B/L/R ${params.margin_top}/${params.margin_bottom}/${params.margin_left}/${params.margin_right}mm`,
    `제목 ${params.title_font_size}pt @ (${params.title_position_x},${params.title_position_y}), 정렬 ${params.text_align}, 그리드 ${params.grid_columns}열, 서체 ${params.font_family}`,
    '',
    '',
    referenceImages.length
      ? `## 구조적으로 가까운 참고 샘플 ${referenceImages.length}개를 함께 첨부합니다(복제 금지, 구조만 참고).`
      : '',
    '위 정보를 바탕으로 표지 컨셉/요약/디자인 근거/스타일 가이드를 작성하세요.',
  ].filter(Boolean).join('\n')

  const content = [
    ...referenceImages.map((img) => ({
      type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: img.base64 },
    })),
    { type: 'text', text: userPrompt },
  ]

  const resp = await client.messages.create({
    model,
    max_tokens: 2000,
    system: SYSTEM,
    output_config: { format: { type: 'json_schema', schema: SCHEMA } },
    messages: [{ role: 'user', content }],
  })

  const text = resp.content.find((b) => b.type === 'text')?.text || '{}'
  let parsed = {}
  try { parsed = JSON.parse(text) } catch { /* 스키마 강제이지만 방어적으로 */ }

  return {
    ...parsed,
    prompt_version: 'v1',
    system_prompt: SYSTEM,
    user_prompt: userPrompt,
    llm_validation_result: resp.stop_reason === 'refusal' ? 'refusal' : 'ok',
    raw_response: text,
    model,
  }
}
