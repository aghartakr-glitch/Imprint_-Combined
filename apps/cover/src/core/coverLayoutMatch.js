// =====================================================================
// Imprint(Cover) — 표지 레이아웃 코퍼스 매칭(순수 함수)
// config/cover_layout_corpus.json (구글시트 8개 테이블을 조인한 75개 실제
// 표지 분석 결과)에서, 책 내용과 키워드가 가장 가까운 레퍼런스를 찾는다.
// 태그가 자유서술형이라 고정 클러스터로 묶기엔 너무 희소해서, 매 생성마다
// "적합용도/생성키워드/장르" 텍스트와 책 내용을 직접 비교해 top-N을 고른다.
// "복제"가 아니라 "구조적으로 가장 가까운 참고"를 찾는 용도(referenceMatch.js와 동일 원칙).
// =====================================================================

const tokenize = (s) => String(s || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []

function corpusText(entry) {
  const rule = entry.rule || {}
  return [
    entry.genre_raw,
    ...(rule.suitable_for || []),
    ...(rule.keywords || []),
    rule.layout_instruction,
  ].filter(Boolean).join(' ')
}

function avoidText(entry) {
  return (entry.rule?.avoid_for || []).join(' ')
}

function score(entry, queryTokens) {
  const tokens = new Set(tokenize(corpusText(entry)))
  const avoidTokens = new Set(tokenize(avoidText(entry)))
  let s = 0
  for (const t of queryTokens) {
    if (tokens.has(t)) s += 1
    if (avoidTokens.has(t)) s -= 0.5
  }
  if (entry.usable === false) s -= 5
  return s
}

// corpus: cover_layout_corpus.json 배열. queryText: 책 제목/설명/요약/키워드/의도를 합친 문자열.
// 반환: 점수 내림차순 top N개 (전체 레코드, 프롬프트에 그대로 넣을 수 있게 zones/instruction 포함)
export function matchCoverLayouts(corpus, queryText, topN = 3) {
  const queryTokens = tokenize(queryText)
  return corpus
    .map((entry) => ({ entry, score: score(entry, queryTokens) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topN)
    .map(({ entry, score }) => ({ ref_id: entry.ref_id, score: Math.round(score * 100) / 100, ...entry }))
}

export default matchCoverLayouts
