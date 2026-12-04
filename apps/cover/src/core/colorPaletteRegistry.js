// =====================================================================
// Imprint(Cover) — 색상 팔레트 레지스트리(2026-07-21~)
// book_genre_ab_color_pairs.xlsx에서 변환한 colorPaletteData.json(400개 배색)을
// 읽어, AI의 정성적 판단(장르/주제/감정/분위기)을 받아 코드가 결정론적으로
// 배색 하나를 고른다(pickBestColorSet). 새 색을 만들지 않는다 — 항상 데이터셋의
// A/B hex 중 하나(또는 역할만 반전)를 그대로 반환한다.
// =====================================================================
import COLOR_PALETTE_DATA from './colorPaletteData.json' with { type: 'json' }

export { COLOR_PALETTE_DATA }

export const GENRES = [...new Set(COLOR_PALETTE_DATA.map((s) => s.genre))]

export function getSetsForGenre(genre) {
  return COLOR_PALETTE_DATA.filter((s) => s.genre === genre)
}

function hexToRgb(hex) {
  const m = /^#([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})$/.exec(hex)
  if (!m) return null
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) }
}

function srgbToLinear(c) {
  const cs = c / 255
  return cs <= 0.03928 ? cs / 12.92 : Math.pow((cs + 0.055) / 1.055, 2.4)
}

function relativeLuminance({ r, g, b }) {
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b)
}

function normalizeTokens(strOrArr) {
  const text = Array.isArray(strOrArr) ? strOrArr.join(' ') : String(strOrArr || '')
  return text.toLowerCase().split(/[\s,·・/]+/).filter(Boolean)
}

// 안정적(결정론적) 문자열 해시 — Math.random 대신 "같은 입력엔 항상 같은 출력"을
// 유지하면서, 서로 다른 책(analysis 내용이 다름)마다 동점 시 다른 세트로 갈리게
// 하는 데 쓴다. 무작위가 아니라 입력에 묶인 의사난수라 재현 가능.
function hashString(s) {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0
  return h
}

// 참고 스타일 등에서 AI가 뽑아낸 명시적 색상 언급(mentioned_colors, 예: "코발트블루",
// "레몬 옐로")이 이 세트의 색 이름/설명과 얼마나 겹치는지 채점한다. 사용자가 특정
// 색을 직접 언급했다면 그 신호가 장르/무드 매칭이나 대비율보다 훨씬 강하게 반영돼야
// 한다 — 그래야 "참고 스타일" 칸이 실제로 색상 결정을 주도한다.
function colorNameScore(set, mentionedColors) {
  if (!mentionedColors || !mentionedColors.length) return 0
  const haystack = normalizeTokens(`${set.a_color_name} ${set.b_color_name} ${set.description} ${set.set_mood}`)
  const haystaySet = new Set(haystack)
  let score = 0
  for (const mentioned of mentionedColors) {
    for (const tok of normalizeTokens(mentioned)) {
      if (tok.length < 2) continue
      if (haystaySet.has(tok)) { score += 8; continue }
      // 부분 일치(예: "코발트블루" 언급이 "코발트 블루"처럼 붙어있는 색 이름과 매칭)
      if (haystack.some((h) => h.length >= 2 && (h.includes(tok) || tok.includes(h)))) score += 4
    }
  }
  return score
}

// 장르 분위기+세트 분위기+배색 설명 텍스트를 토큰화해 AI가 준 주제/감정/원하는 분위기와
// 겹치면 가점, 피하고 싶은 분위기와 겹치면 감점한다. 명시적 색상 언급(colorNameScore)이
// 가장 강하게 반영되고, 대비율은 아주 약한 보조 가점(과거엔 상한 +3으로 너무 커서
// 거의 항상 최고-대비 세트로 수렴하는 문제가 있었음 — +1로 축소). 마지막으로 analysis
// 내용을 시드로 한 결정론적 지터를 더해, 다른 신호가 동률일 때도 책마다 다른 세트가
// 나오게 한다(무작위 아님 — 같은 analysis면 항상 같은 지터).
function scoreSet(set, analysis, seed) {
  const wanted = new Set([
    ...normalizeTokens(analysis.core_themes),
    ...normalizeTokens(analysis.core_emotions),
    ...normalizeTokens(analysis.desired_moods),
  ])
  const avoid = new Set(normalizeTokens(analysis.avoid_moods))
  const setTokens = normalizeTokens(`${set.genre_mood} ${set.set_mood} ${set.description}`)
  let score = 0
  for (const tok of setTokens) {
    if (wanted.has(tok)) score += 3
    if (avoid.has(tok)) score -= 5
  }
  score += colorNameScore(set, analysis.mentioned_colors)
  score += Math.min(1, (Number(set.contrast_ratio) || 0) / 12)
  score += (hashString(seed + set.set_name) % 47) / 47
  return score
}

// ── 데이터셋 밖 색상 직접 합성(2026-07-22~) ──────────────────────────
// 사용자가 참고 스타일에서 색을 구체적으로 지정했는데 400개 고정 배색 중
// 아무것도 그 색과 안 겹치면(예: "토마토 오렌지"는 에세이 장르 20개 세트
// 어디에도 없음), 예전엔 조용히 무관한 무드 매칭 세트로 밀려났다("아무거나
// 매칭"). 그 대신 이름→hex 사전에서 실제로 가까운 색을 코드가 직접 골라
// 배경/글자로 쓴다 — "요청과 무관한 기존 배색으로 대체"가 아니라 "요청한
// 색 자체를 근사"하는 방향으로 바꾼다.
const NAMED_COLOR_HEX = {
  // 오렌지/레드 계열
  '토마토': '#E64A34', '토마토오렌지': '#E85C33', '오렌지': '#F2792C', '탠저린': '#F28C28',
  '살구': '#F4A97F', '코랄': '#FF6F5E', '주황': '#F2792C', '적갈': '#A6532A', '벽돌': '#B04632',
  '버건디': '#6B1F2A', '와인': '#5E1B2E', '스칼렛': '#D22B2B', '체리': '#C41E3A', '빨강': '#D93636',
  '레드': '#D93636', '카마인': '#960018', '진홍': '#B22234',
  // 옐로/브라운 계열
  '레몬': '#F5E050', '노랑': '#F2D33C', '머스타드': '#D6A419', '골드': '#D4AF37',
  '앰버': '#DC793E', '카키': '#A79A6D', '베이지': '#E8DCC4', '크림': '#F3ECDC',
  '샌드': '#D8C39A', '초콜릿': '#5C3A21', '에스프레소': '#3A241B', '브라운': '#6B4423',
  // 그린 계열 — "X그린" 복합어는 반드시 구체 항목을 따로 둬야 한다. 없으면 아래
  // 부분일치 로직이 전부 "그린" 하나로 뭉개버려서(실측: 셀러리그린/보틀그린/애플그린
  // 요청이 셋 다 #3E8E4F로 수렴해 배경=글자색이 되고 텍스트가 안 보이는 사고) 반드시
  // 자주 쓰이는 수식어+그린 조합을 먼저 등록해야 한다.
  '셀러리그린': '#D9E8C8', '셀러리': '#D9E8C8', '보틀그린': '#1B4332', '보틀': '#1B4332',
  '애플그린': '#7CB518', '애플': '#7CB518', '라임그린': '#8BC34A', '라임': '#8BC34A',
  '포레스트그린': '#1F4B2E', '민트그린': '#98D8C8', '세이지그린': '#9CAF88',
  '올리브그린': '#6B6B2A', '피스타치오': '#93C572',
  '민트': '#98D8C8', '올리브': '#6B6B2A', '세이지': '#9CAF88', '에메랄드': '#2F9E6E',
  '초록': '#3E8E4F', '그린': '#3E8E4F', '포레스트': '#1F4B2E', '카키그린': '#5F6B3B',
  // 블루 계열
  '라일락블루': '#B3A6E0', '라일락': '#C8A2C8', '코발트블루': '#1F4FBF', '코발트': '#1F4FBF',
  '스카이블루': '#87CEEB', '네이비': '#1B2A4A', '인디고': '#3B3B98', '파랑': '#3163C4',
  '블루': '#3163C4', '청록': '#1E8A8A', '터콰이즈': '#30D2C6', '페리윙클': '#8290C4',
  // 퍼플/핑크 계열
  '보라': '#7B4FA0', '퍼플': '#7B4FA0', '라벤더': '#B497D6', '자주': '#8E3B72',
  '마젠타': '#C6398A', '핑크': '#EC9BB6', '로즈': '#C96A85', '푸시아': '#D6377C',
  // 무채색
  '검정': '#161616', '블랙': '#161616', '차콜': '#34383C', '흰색': '#F7F5F0', '화이트': '#F7F5F0',
  '아이보리': '#F4EFE4', '그레이': '#8C8C8C', '회색': '#8C8C8C', '실버': '#C4C4C4',
}

// mentioned_colors 배열의 각 원소가 명시적 #hex면 그대로, 아니면 사전에서 가장 긴
// 부분일치 키를 찾아 매칭한다("토마토 오렌지"는 "토마토오렌지"·"토마토"·"오렌지" 순으로 시도).
export function resolveNamedColor(mentioned) {
  const raw = String(mentioned || '').trim()
  const hexMatch = /#([0-9A-Fa-f]{6})/.exec(raw)
  if (hexMatch) return `#${hexMatch[1].toUpperCase()}`
  const compact = raw.replace(/[\s,·・/]+/g, '')
  if (NAMED_COLOR_HEX[compact]) return NAMED_COLOR_HEX[compact]
  // 부분일치: 사전 키 중 이 문구에 포함되거나 이 문구를 포함하는 것을 가장 긴 것 우선으로.
  const candidates = Object.keys(NAMED_COLOR_HEX)
    .filter((k) => compact.includes(k) || k.includes(compact))
    .sort((a, b) => b.length - a.length)
  return candidates.length ? NAMED_COLOR_HEX[candidates[0]] : null
}

// mentioned_colors를 순서대로(보통 "배경색 먼저, 글자색 다음"으로 서술됨) hex로
// 해석한다. 배경/글자 둘 다 못 정하면 하나(더 밝은 쪽)를 배경으로, 반대쪽을 안전한
// 대비색(검정/흰색 중 대비 높은 쪽)으로 채운다 — 항상 실제로 읽히는 조합을 반환.
function synthesizeCustomColorSet(mentionedColors) {
  const resolved = (mentionedColors || []).map(resolveNamedColor).filter(Boolean)
  if (!resolved.length) return null

  const bgHex = resolved[0]
  let textHex = resolved[1]
  if (!textHex) {
    const bgRgb = hexToRgb(bgHex)
    const bgLum = bgRgb ? relativeLuminance(bgRgb) : 0.5
    textHex = bgLum > 0.4 ? '#161616' : '#F7F5F0'
  }

  return {
    genre: null,
    set_number: null,
    set_name: '사용자 지정 색상(데이터셋 밖 직접 합성)',
    set_mood: '커스텀',
    background: { source_role: 'CUSTOM', hex: bgHex, color_name: mentionedColors[0] || '', pantone_reference: null },
    text: { source_role: 'CUSTOM', hex: textHex, color_name: mentionedColors[1] || '', pantone_reference: null },
    contrast_ratio: null,
    readability: '사용자 지정 — 자동 대비 검증 안 됨',
    score: null,
    is_custom_synthesis: true,
  }
}

// 배경=글자색 최종 안전망(2026-07-22~). "그린" 사전 충돌처럼 어떤 경로로든 두 색이
// 우연히 같은 hex로 나오면(합성이든 데이터셋 A/B hex가 같은 값이든) 글자가 배경에
// 묻혀 안 보이는 사고로 직결된다. 어느 경로를 거쳤든 반환 직전에 마지막으로 한 번 더
// 검사해서, 같으면 글자색을 배경 명도에 따라 검정/흰색 중 대비가 높은 쪽으로 강제한다.
function ensureDistinctColors(background, text) {
  if (!background?.hex || !text?.hex || background.hex.toUpperCase() !== text.hex.toUpperCase()) {
    return text
  }
  const rgb = hexToRgb(background.hex)
  const lum = rgb ? relativeLuminance(rgb) : 0.5
  const forcedHex = lum > 0.4 ? '#161616' : '#F7F5F0'
  return { ...text, hex: forcedHex, color_name: `${text.color_name || ''} (배경과 겹쳐 강제 대비 조정)`.trim() }
}

export function pickBestColorSet(genre, analysis = {}) {
  const sets = getSetsForGenre(genre)
  if (!sets.length) return null

  // 데이터셋 400개 배색 중 mentioned_colors와 "실제로 같은 색"이라 할 만큼 겹치는 게
  // 하나도 없으면(예: "토마토 오렌지"가 에세이 장르 어디에도 없음) 무관한 무드 매칭으로
  // 밀려나기 전에, 요청한 색 자체를 코드에서 직접 합성해 우선 반환한다.
  //
  // colorNameScore는 "라일락 블루"를 "라일락"+"블루"로 토큰화해서 검사하는데, "블루"
  // 단독은 너무 흔한 색계열 단어라 무관한 "스카이 블루" 세트에도 매칭돼버려(실측:
  // 라일락 블루 요청이 스카이 블루로 새는 사고) 이 게이트를 뚫는 문제가 있었다.
  // 게이트에서는 mentioned_colors의 "합쳐진 전체 문구"가 실제로 등장하는지만 본다 —
  // 부분 색계열 단어 하나로는 "데이터셋에 있다"고 치지 않는다.
  const fullPhraseMatch = (mentionedColors) => sets.some((s) => {
    const haystack = `${s.a_color_name} ${s.b_color_name} ${s.description} ${s.set_mood}`
      .toLowerCase().replace(/[\s,·・/]+/g, '')
    return (mentionedColors || []).some((m) => {
      const compact = String(m || '').toLowerCase().replace(/[\s,·・/]+/g, '')
      return compact.length >= 2 && haystack.includes(compact)
    })
  })
  if (analysis.mentioned_colors?.length && !fullPhraseMatch(analysis.mentioned_colors)) {
    const custom = synthesizeCustomColorSet(analysis.mentioned_colors)
    if (custom) return { ...custom, genre, text: ensureDistinctColors(custom.background, custom.text) }
  }

  const seed = JSON.stringify({
    t: analysis.core_themes, e: analysis.core_emotions, m: analysis.desired_moods,
    c: analysis.mentioned_colors, r: analysis.reason,
  })

  let best = sets[0]
  let bestScore = -Infinity
  for (const set of sets) {
    const score = scoreSet(set, analysis, seed)
    if (score > bestScore) { bestScore = score; best = set }
  }

  const aRgb = hexToRgb(best.a_hex)
  const bRgb = hexToRgb(best.b_hex)
  const aLum = aRgb ? relativeLuminance(aRgb) : 0
  const bLum = bRgb ? relativeLuminance(bRgb) : 0
  const aEntry = { source_role: 'A', hex: best.a_hex, color_name: best.a_color_name, pantone_reference: best.a_pantone_ref }
  const bEntry = { source_role: 'B', hex: best.b_hex, color_name: best.b_color_name, pantone_reference: best.b_pantone_ref }

  let background = aEntry
  let text = bEntry
  if (analysis.brightness_direction === 'dark') {
    background = aLum <= bLum ? aEntry : bEntry
    text = aLum <= bLum ? bEntry : aEntry
  } else if (analysis.brightness_direction === 'light') {
    background = aLum >= bLum ? aEntry : bEntry
    text = aLum >= bLum ? bEntry : aEntry
  }

  return {
    genre: best.genre,
    set_number: best.set_number,
    set_name: best.set_name,
    set_mood: best.set_mood,
    background,
    text: ensureDistinctColors(background, text),
    contrast_ratio: Number(best.contrast_ratio) || 0,
    readability: best.readability,
    score: bestScore,
  }
}
