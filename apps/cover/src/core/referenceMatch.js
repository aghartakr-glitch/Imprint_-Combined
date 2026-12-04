// =====================================================================
// Imprint(Cover) — 참고 샘플 매칭(순수 함수)
// resolveParams 가 산출한 구조적 특징(분위기/서체/밀도/그리드/여백/구성)을
// config/reference_catalog.json 의 태그와 비교해 가장 가까운 샘플을 고른다.
// "복제"가 아니라 "구조적으로 가장 가까운 참고"를 찾는 용도.
// =====================================================================

const DENSITY_ORDER = ['아주 적은 정보', '적은 정보', '보통', '많은 정보', '아주 많은 정보']

function densityDistance(a, b) {
  const ia = DENSITY_ORDER.indexOf(a)
  const ib = DENSITY_ORDER.indexOf(b)
  if (ia < 0 || ib < 0) return 0.5
  return Math.abs(ia - ib) / (DENSITY_ORDER.length - 1)
}

function score(entry, target) {
  let s = 0
  // 분위기 키워드 겹침(자카드 유사도, 가중치 큼)
  const tMoods = new Set(target.moodKeys || [])
  const eMoods = new Set(entry.moods || [])
  const inter = [...tMoods].filter((m) => eMoods.has(m)).length
  const union = new Set([...tMoods, ...eMoods]).size || 1
  s += (inter / union) * 3

  if (entry.font === target.fontClass) s += 1.5
  s += (1 - densityDistance(entry.density, target.density)) * 1.2
  s += (1 - Math.abs(entry.gridStrict - target.gridStrict)) * 1
  s += (1 - Math.abs(entry.whitespace - target.whitespace)) * 1
  if (entry.composition && target.composition && entry.composition === target.composition) s += 0.8
  return s
}

// catalog: reference_catalog.json 의 배열. target: resolveParams 결과의 _derived(+fontClass).
// 반환: 점수 내림차순 top N개 [{ filename, score, note }]
export function matchReferences(catalog, target, topN = 3) {
  return catalog
    .map((entry) => ({ filename: entry.filename, note: entry.note, score: Math.round(score(entry, target) * 100) / 100 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topN)
}

export default matchReferences
