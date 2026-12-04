/**
 * intentAnalyzer.mjs
 * 사용자의 자연어 디자인 요청을 LayoutIntent로 변환한다.
 *
 * 2단계 처리:
 *  1) 키워드 룰로 빠르게 판단 → 크레딧 0원
 *  2) 키워드로 판단 불가(compositionMode === null)이면
 *     LLM에 LayoutIntent JSON만 요청 → 소량 크레딧
 *     (좌표/블록 생성은 여전히 코드가 담당)
 */

// ─── 키워드 사전 ────────────────────────────────────────────────────────────

const ANTI_FORMAL = [
  '파격', '전위', '무작위', '흩뿌', '산포', '성좌', '노이즈', '토큰',
  '일렬 정렬 금지', '얌전한 레이아웃 금지', '포멀 금지', '포멀하지 않',
  '절대 좌표', 'edge.?clip', 'edge clipp', '잘려', '마진에 걸쳐',
  'scatter', 'constellation', 'anti.?formal', 'anti.?grid', '비포멀',
  '표지.*금지', '공식.*금지', '안전.*마진.*금지',
]

const SCATTER_TOKEN = [
  '숫자.*토큰', '토큰.*숫자', '수십.*숫자', '독립.*숫자', '숫자.*독립',
  '숫자.*사방', '사방.*숫자', '지면.*흩', '흩.*지면',
  '숫자.*성좌', '성좌.*숫자', '숫자.*산포', '산포.*숫자',
  'scatter.*token', 'token.*scatter', 'number.*scatter', 'scatter.*number',
]

const UNIFORM_SIZE = [
  '모든 글자.*동일', '동일한 크기', 'uniform font size', '균일한.*크기',
  '동일한 두께', '위계 금지', '제목.*크게.*금지', '크기.*통일', '통일.*크기',
  '글자.*같은.*크기', '같은.*크기.*글자', 'same.*size', 'equal.*size',
]

const EDGE_CLIP = [
  'edge.?clip', '가장자리.*잘', '잘.*가장자리', '경계.*잘', '잘.*경계',
  '마진.*걸쳐', '걸쳐.*마진', '넘어.*잘', '잘.*넘어',
  'clip.*edge', 'bleed.*text', 'text.*bleed',
]

const GRAPHIC_FORBIDDEN = [
  '선.*배제', '배제.*선', '면.*분할.*배제', '배제.*면.*분할',
  '그래픽.*배제', '배제.*그래픽', '화이트.*바탕', '깨끗한.*배경',
  '텍스트만', '텍스트 기반', 'text.?only', 'no.*graphic', 'graphic.*none',
  '선이나 면.*배제', '도형.*없', '박스.*없',
]

const FORMAL = [
  '포멀', '정통', '클래식', '전통적', '격식', '고전', '안정적', '정중한',
  '제목 크게', '부제 아래', '저자 하단', 'formal', 'classic', 'traditional',
]

const SCALE_HIERARCHY = [
  '제목.*크게', '크게.*제목', '제목.*지배', '지배적인.*제목',
  '제목.*채우', '채우.*제목', '타입.*도미넌트', 'type.?dominant',
  '큰.*제목', '거대한.*제목',
]

const DENSE = [
  '촘촘', '빽빽', '밀도', '가득', '꽉 찬', '빈 곳 없', '신문처럼',
  '잡지처럼', '정보 밀도', '텍스트.*가득', 'dense', 'packed',
  '어절.*분해', '분해.*어절', '단어.*배치', '단어.*흩', '어절.*산포',
  '단어들.*지면', '텍스트.*분절', '단어.*분절',
]

const MINIMAL = [
  '미니멀', '여백', '조용한', '절제', '단순', '비워', 'minimal', 'quiet',
  'whitespace', '여백.*넓', '넓은.*여백',
]

const ACADEMIC_CONFERENCE_POSTER = [
  '컨퍼런스', '학회', '심포지엄', '세미나', '학술대회', 'conference', 'symposium',
  '3단.*본문', '3단\\s*컬럼', '세\\s*단', 'three.*column',
  '질문형.*헤드라인', '헤드라인.*질문', '큰\\s*질문', '질문.*제목',
  '연사', '발표자', '키노트', 'keynote', '초록', '제출.*요강', 'call for proposals',
  '대형\\s*날짜', '날짜.*대형', '숫자.*대형.*날짜',
  '이탤릭.*기관명', '기관명.*이탤릭', '마스트헤드',
]

const EXHIBITION_POSTER = [
  '포스터', '갤러리', '전시회', '전시', '중앙.*정렬', '정렬.*중앙',
  '상단.*정보', '정보.*상단', '중앙.*제목', '제목.*중앙',
  '초대형.*제목', '제목.*초대형', '큰.*제목', 'serif.*큼',
  '상하.*구조', '구조.*상하', 'poster', 'exhibition', 'gallery',
  'centered.*title', 'title.*centered', 'display.*serif',
  '갤러리 포스터', '전시 포스터', '미술관 안내',
]

const EDITORIAL_TWO_COLUMN = [
  '좌우.*분할', '분할.*좌우', '좌측.*소형', '소형.*좌측', '우측.*대형', '대형.*우측',
  '좌측.*정보.*우측.*본문', '우측.*본문.*좌측.*정보',
  '도록', '전시.*도록', '카탈로그', 'catalogue', 'catalog',
  '좌측.*컬럼', '두.*컬럼', '2.*컬럼', '이단', '2단.*분할',
  '좌측.*1.*우측.*3', '좌측.*작게.*우측.*크게',
  '본문.*크게.*오른쪽', '오른쪽.*본문.*크게',
  'editorial.*two.*col', 'two.*column.*editorial',
  '안내물', '포스터.*본문', '본문.*포스터',
]

// ─── 매칭 유틸 ──────────────────────────────────────────────────────────────

function matchAny(text, patterns) {
  return patterns.some(p => new RegExp(p, 'i').test(text))
}

function countMatches(text, patterns) {
  return patterns.filter(p => new RegExp(p, 'i').test(text)).length
}

// ─── 숫자 토큰 추출 ─────────────────────────────────────────────────────────

export function extractNumberTokens(info) {
  const text = [info.intent, info.reference_style, info.description, info.body_text]
    .filter(Boolean).join(' ')
  const found = [...text.matchAll(/\b(\d{1,4})\b/g)]
    .map(m => m[1])
    .filter((v, i, a) => a.indexOf(v) === i && parseInt(v) > 0)
  if (found.length >= 5) return found.slice(0, 30)
  // 명시된 숫자가 부족하면 책 정보에서 추가로 추출
  const allText = [info.title, info.subtitle, info.summary, info.keywords].filter(Boolean).join(' ')
  const extra = [...allText.matchAll(/\b(\d{1,4})\b/g)]
    .map(m => m[1])
    .filter((v, i, a) => a.indexOf(v) === i && parseInt(v) > 0)
  const combined = [...new Set([...found, ...extra])]
  if (combined.length >= 5) return combined.slice(0, 30)
  // 기본 토큰 풀
  return ['34','192','41','129','254','68','127','83','316','55',
          '207','11','448','72','189','97','362','156','28','511',
          '73','244','19','386','61','278','143','502','37','164']
}

// ─── LLM intent 분석 (compositionMode null일 때만) ───────────────────────────

const INTENT_SYSTEM = `당신은 편집 디자인 레이아웃 분류 전문가입니다.
사용자의 자연어 표지 디자인 의도를 읽고, 아래 JSON 스키마에 맞는 LayoutIntent를 반환하세요.
좌표나 블록 배열은 절대 생성하지 마세요 — 분류값만 반환합니다.

compositionMode 선택 기준:
- exhibition_poster: 상단 소형 정보(아티스트, 날짜) + 중앙 초대형 serif 제목/부제 + 하단 상세정보. 갤러리/전시 포스터 스타일.
- editorial_two_column: 좌측 좁은 컬럼(소형 정보 목록) + 우측 넓은 컬럼(대형 본문 텍스트). 도록/포스터/안내물 스타일.
- scatter_token_field: 숫자/단어 토큰을 20개 이상 지면에 산포, 균일 크기, 비포멀
- scale_hierarchy: 제목이 지면을 압도하는 크기(100pt+), 나머지 작게
- dense_text_field: 텍스트/어절을 빽빽하게 채움, 정보 밀도 높음
- minimal_anchor: 극단적 여백, 텍스트 최소화
- free_typographic_field: 비대칭 자유 배치, 비포멀, 파격적
- formal_editorial: 제목/부제/저자 위계 있는 정통 편집 디자인`

const INTENT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['compositionMode', 'hierarchyPolicy', 'alignmentPolicy', 'marginPolicy', 'fontPolicy'],
  properties: {
    compositionMode: {
      type: 'string',
      enum: ['exhibition_poster', 'editorial_two_column', 'scatter_token_field', 'scale_hierarchy', 'dense_text_field', 'minimal_anchor', 'free_typographic_field', 'formal_editorial'],
    },
    hierarchyPolicy: {
      type: 'string',
      enum: ['uniform_size_required', 'hierarchy_suppressed', 'title_emphasis_required', 'scale_hierarchy_allowed'],
    },
    alignmentPolicy: {
      type: 'string',
      enum: ['random_absolute_position', 'anti_alignment', 'aligned'],
    },
    marginPolicy: {
      type: 'string',
      enum: ['edge_clipping_required', 'edge_touch_allowed', 'safe_margin'],
    },
    graphicPolicy: {
      type: 'string',
      enum: ['lines_and_shapes_forbidden', 'graphic_allowed'],
    },
    fontFamily: { type: 'string', enum: ['sans', 'serif', 'user_defined'] },
    uniformFontSize: { type: 'boolean' },
    wantsEdgeClip: { type: 'boolean' },
    wantsNumberTokens: { type: 'boolean' },
    rationale: { type: 'string', description: '한 줄 판단 근거 (한국어)' },
  },
}

async function analyzeWithLLM(info) {
  try {
    const { default: Anthropic } = await import('@anthropic-ai/sdk')
    const client = new Anthropic()
    const userText = [
      info.title && `제목: ${info.title}`,
      info.subtitle && `부제: ${info.subtitle}`,
      info.intent && `디자인 의도: ${info.intent}`,
      info.reference_style && `참고 스타일: ${info.reference_style}`,
      info.description && `설명: ${info.description}`,
      info.avoid && `피할 것: ${info.avoid}`,
    ].filter(Boolean).join('\n')

    const resp = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',  // 가장 저렴한 모델
      max_tokens: 300,
      system: INTENT_SYSTEM,
      messages: [{ role: 'user', content: userText }],
      tools: [{ name: 'layout_intent', description: 'LayoutIntent 분류 결과', input_schema: INTENT_SCHEMA }],
      tool_choice: { type: 'tool', name: 'layout_intent' },
    })
    const toolUse = resp.content.find(b => b.type === 'tool_use')
    if (toolUse?.input) return toolUse.input
  } catch (e) {
    console.warn('[imprint-cover] LLM intent 분석 실패, safe_fallback 사용:', e.message)
  }
  return null
}

// ─── 핵심: LayoutIntent 분석 ─────────────────────────────────────────────────

export async function analyzeDesignIntent(info, { useLLM = true } = {}) {
  const text = [info.intent, info.reference_style, info.avoid, info.description, info.summary]
    .filter(Boolean).join(' ')

  // ── 1순위: 금지 조건 감지 ──────────────────────────────────────────────
  const forbidsAlignment   = matchAny(text, ['일렬.*금지', '정렬.*금지', '금지.*정렬', 'anti.?align'])
  const forbidsFormal      = matchAny(text, ['포멀.*금지', '금지.*포멀', 'formal.*금지', '공식.*금지'])
  const forbidsScaleHier   = matchAny(text, ['위계.*금지', '크기.*위계.*금지', '제목.*크게.*금지', '스케일.*위계.*금지', '인위적인.*스케일'])
  const forbidsGraphic     = matchAny(text, GRAPHIC_FORBIDDEN)

  // ── 2순위: 필수 조건 감지 ──────────────────────────────────────────────
  const requiresEdgeClip   = matchAny(text, EDGE_CLIP)
  const requiresUniformSize = matchAny(text, UNIFORM_SIZE) || forbidsScaleHier
  const requiresScatter    = matchAny(text, SCATTER_TOKEN) || (matchAny(text, ANTI_FORMAL) && matchAny(text, ['토큰', '숫자', 'token', 'number']))
  const requiresDense      = matchAny(text, DENSE)
  const requiresMinimal    = matchAny(text, MINIMAL)
  const requiresScaleHier  = matchAny(text, SCALE_HIERARCHY)
  const requiresFormal     = matchAny(text, FORMAL) && !forbidsFormal
  const requiresAcademicConference = matchAny(text, ACADEMIC_CONFERENCE_POSTER)
  const requiresExhibitionPoster = matchAny(text, EXHIBITION_POSTER)
  const requiresEditorialTwoCol = matchAny(text, EDITORIAL_TWO_COLUMN)

  // ── compositionMode 결정 ───────────────────────────────────────────────
  let compositionMode
  if (requiresAcademicConference) {
    compositionMode = 'academic_conference_poster'
  } else if (requiresExhibitionPoster) {
    compositionMode = 'exhibition_poster'
  } else if (requiresEditorialTwoCol) {
    compositionMode = 'editorial_two_column'
  } else if (requiresScatter) {
    compositionMode = 'scatter_token_field'
  } else if (requiresScaleHier && !forbidsScaleHier) {
    compositionMode = 'scale_hierarchy'
  } else if (requiresDense) {
    compositionMode = 'dense_text_field'
  } else if (requiresMinimal) {
    compositionMode = 'minimal_anchor'
  } else if (requiresFormal) {
    compositionMode = 'formal_editorial'
  } else if ((matchAny(text, ANTI_FORMAL) && countMatches(text, ANTI_FORMAL) >= 2) ||
             matchAny(text, ['자유.*배치', '배치.*자유', '비대칭.*타이포', 'free.*layout', 'typographic.*experiment', '타이포.*실험'])) {
    compositionMode = 'free_typographic_field'
  } else {
    compositionMode = null  // 키워드 판단 불가 → LLM intent 분석으로 위임
  }

  // ── 하위 정책 결정 ──────────────────────────────────────────────────────
  const hierarchyPolicy = requiresUniformSize
    ? 'uniform_size_required'
    : forbidsScaleHier
      ? 'hierarchy_suppressed'
      : requiresScaleHier
        ? 'title_emphasis_required'
        : 'scale_hierarchy_allowed'

  const alignmentPolicy = requiresScatter || forbidsAlignment
    ? 'random_absolute_position'
    : forbidsFormal
      ? 'anti_alignment'
      : 'aligned'

  const marginPolicy = requiresEdgeClip
    ? 'edge_clipping_required'
    : matchAny(text, ['마진.*자유', '자유.*마진', 'edge.*touch'])
      ? 'edge_touch_allowed'
      : 'safe_margin'

  const graphicPolicy = forbidsGraphic ? 'lines_and_shapes_forbidden' : 'graphic_allowed'

  // 토큰 정책
  const wantsNumbers = matchAny(text, ['숫자', '수치', 'number', 'digit', '\\d{2,}'])
  const wantsWords   = matchAny(text, ['단어', '어절', '키워드', 'word', 'keyword'])
  const tokenCount   = (() => {
    const m = text.match(/(\d+)\s*개\s*(이상의?\s*)?(숫자|토큰|블록)/)
    if (m) return parseInt(m[1])
    if (matchAny(text, ['수십', '20개', '30개', '20 개'])) return 25
    return requiresScatter ? 20 : 0
  })()

  const tokenPolicy = {
    generateIndependentTokens: requiresScatter || tokenCount > 0,
    tokenType: wantsNumbers ? 'numbers' : wantsWords ? 'words' : requiresScatter ? 'numbers' : 'none',
    approximateTokenCount: Math.max(tokenCount, requiresScatter ? 20 : 0),
    allowRepeatedTokens: matchAny(text, ['반복', '패턴', 'repeat', 'pattern']),
  }

  // 폰트 정책
  const fontFamily = matchAny(text, ['산세리프', 'sans.?serif', '고딕', '고딕체', 'sans'])
    ? 'sans'
    : matchAny(text, ['세리프', '명조', 'serif'])
      ? 'serif'
      : 'user_defined'

  const fontPolicy = {
    uniformFontSize: requiresUniformSize,
    uniformWeight: requiresUniformSize || matchAny(text, ['동일한 두께', '같은 두께', 'uniform weight']),
    fontFamily,
  }

  // 앵커 정책
  const anchorLocation = matchAny(text, ['우측 사분면', '우상단', '오른쪽 위', 'top.?right', 'upper.?right'])
    ? 'top_right_quadrant'
    : matchAny(text, ['중앙', 'center', '상단 중앙'])
      ? 'center'
      : 'top_right_quadrant'

  const anchorPolicy = {
    hasSingleAnchorBlock: matchAny(text, ['단일.*앵커', '앵커.*블록', 'single.*anchor', 'anchor.*block', '하나의.*블록']),
    anchorLocation,
    anchorAlignment: matchAny(text, ['좌측 정렬', '왼쪽 정렬', 'left.?align']) ? 'left' : 'left',
  }

  // ── LLM intent 분석 (키워드 판단 불가 케이스) ──────────────────────────
  if (compositionMode === null && useLLM) {
    const llmIntent = await analyzeWithLLM(info)
    if (llmIntent) {
      console.log(`[imprint-cover] LLM intent → compositionMode=${llmIntent.compositionMode} | ${llmIntent.rationale || ''}`)
      // LLM 결과로 compositionMode 및 하위 정책 오버라이드
      compositionMode = llmIntent.compositionMode
      return {
        compositionMode,
        hierarchyPolicy: llmIntent.hierarchyPolicy || hierarchyPolicy,
        alignmentPolicy: llmIntent.alignmentPolicy || alignmentPolicy,
        marginPolicy: llmIntent.wantsEdgeClip ? 'edge_clipping_required' : (llmIntent.marginPolicy || marginPolicy),
        graphicPolicy: llmIntent.graphicPolicy || graphicPolicy,
        tokenPolicy: {
          ...tokenPolicy,
          generateIndependentTokens: llmIntent.wantsNumberTokens || tokenPolicy.generateIndependentTokens,
          tokenType: llmIntent.wantsNumberTokens ? 'numbers' : tokenPolicy.tokenType,
          approximateTokenCount: llmIntent.wantsNumberTokens ? Math.max(tokenPolicy.approximateTokenCount, 20) : tokenPolicy.approximateTokenCount,
        },
        fontPolicy: {
          ...fontPolicy,
          fontFamily: llmIntent.fontFamily !== 'user_defined' ? llmIntent.fontFamily : fontPolicy.fontFamily,
          uniformFontSize: llmIntent.uniformFontSize ?? fontPolicy.uniformFontSize,
        },
        anchorPolicy,
        _source: 'llm_intent',
        _detected: { forbidsFormal, forbidsAlignment, forbidsScaleHier, requiresScatter, requiresEdgeClip, requiresUniformSize },
      }
    }
  }

  return {
    compositionMode,
    hierarchyPolicy,
    alignmentPolicy,
    marginPolicy,
    graphicPolicy,
    tokenPolicy,
    fontPolicy,
    anchorPolicy,
    _source: compositionMode ? 'keyword' : 'safe_fallback',
    _detected: { forbidsFormal, forbidsAlignment, forbidsScaleHier, requiresScatter, requiresEdgeClip, requiresUniformSize },
  }
}
