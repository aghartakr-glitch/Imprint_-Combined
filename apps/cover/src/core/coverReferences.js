// =====================================================================
// Imprint(Cover) — 표지 데이터셋(data/dataset_rules.json) 선별·서식 (순수 함수)
// 책 정보와 맞는 실제 표지 몇 건을 골라 AI 프롬프트에 참고로 붙인다.
// 같은 입력에 늘 같은 표지만 나가지 않도록, 후보군 안에서는 무작위로 뽑는다.
// =====================================================================

const STOPWORDS = new Set(['표지', '디자인', '중심', '그리고', '위한'])

const tokenize = (s) => (String(s || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])
  .filter((w) => w.length >= 2 && !STOPWORDS.has(w))

// 한국어는 조사가 붙으므로("시집을") 토큰 일치가 아니라 "질의 글에 포함되는가"로 본다.
const hits = (query, ...fields) => [...new Set(tokenize(fields.filter(Boolean).join(' ')))]
  .filter((w) => query.includes(w)).length

function score(rule, query) {
  return hits(query, rule.대상분류, rule.적합용도) * 2
    + hits(query, rule.생성키워드, rule.레이아웃유형)
    - hits(query, rule.비추천용도) * 2
}

function sample(pool, n, random) {
  const rest = [...pool]
  const out = []
  while (out.length < n && rest.length) out.push(...rest.splice(Math.floor(random() * rest.length), 1))
  return out
}

export function selectCoverReferences(rules, info = {}, { topN = 3, excludeIds = new Set(), random = Math.random } = {}) {
  const query = [info.title, info.subtitle, info.description, info.intent, info.reference_style, info.keywords, info.대상분류]
    .filter(Boolean).join(' ').toLowerCase()
  const scored = rules
    .filter((r) => !excludeIds.has(r.레퍼런스번호))
    .map((r) => ({ r, s: score(r, query) }))

  // 1) 맞는 표지: 상위 topN*3 안에서 뽑는다. 2) 모자라면 점수 0, 3) 그래도 모자라면 나머지.
  const matched = scored.filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, topN * 3)
  const out = sample(matched, topN, random)
  out.push(...sample(scored.filter((x) => x.s === 0), topN - out.length, random))
  out.push(...sample(scored.filter((x) => x.s < 0), topN - out.length, random))
  return out.map((x) => x.r)
}

export function formatReferenceText(rules) {
  return rules.map((r) => [
    `[${r.레퍼런스번호}] ${r.대표제목 || ''} | ${r.대상분류 || ''} | ${r.레이아웃유형 || ''}`,
    `  판형: ${r.실제가로밀리미터}×${r.실제세로밀리미터}mm | 열${r.추정열수 || '?'}×행${r.추정행수 || '?'} | 빈공간 ${r.빈공간비율 || '?'}%`,
    `  여백(상/좌/우/하): ${r.상단여백밀리미터}/${r.좌측여백밀리미터}/${r.우측여백밀리미터}/${r.하단여백밀리미터}mm`,
    `  제목위치: ${r.제목영역상대좌표 || '-'} | 부제: ${r.소제목영역상대좌표 || '-'} | 저자: ${r.저자영역상대좌표 || '-'}`,
    `  서체지시: ${r.서체생성지시 || '-'}`,
    `  레이아웃지시: ${r.레이아웃생성지시 || '-'}`,
    `  키워드: ${r.생성키워드 || '-'}`,
    `  분석 신뢰도: ${r.analysis_confidence || '표시 없음'} (이미지 분석 모델 자체 표시; 사람 검수나 최종 승인을 뜻하지 않음)`,
  ].join('\n')).join('\n\n')
}

// 결과 화면(App.jsx 의 layoutMatches)이 읽는 형태.
export function toLayoutMatches(rules) {
  return rules.map((r) => ({
    ref_id: r.레퍼런스번호,
    title: r.대표제목,
    genre_raw: r.대상분류,
    grid: { type: r.레이아웃유형, columns: r.추정열수, rows: r.추정행수 },
    rule: { suitable_for: String(r.적합용도 || '').split(',').map((s) => s.trim()).filter(Boolean) },
    analysis_confidence: r.analysis_confidence ?? null,
    confidence_source: r.confidence_source ?? null,
    human_reviewed: r.human_reviewed ?? false,
    previous_exclusion_reason: r.previous_exclusion_reason ?? null,
  }))
}
