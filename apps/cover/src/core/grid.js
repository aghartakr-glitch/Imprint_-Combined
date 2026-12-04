// =====================================================================
// Imprint(Cover) — 모듈러 컬럼 그리드
// 본문 박스(여백 안쪽)를 N개 컬럼으로 나누고, 텍스트 블록을
// "컬럼 시작 인덱스 + 스팬(몇 칸을 차지하는지)"으로 스냅한다.
// 연속값(x,y) 대신 그리드 단위로 배치 → 스위스 타이포그래피식
// 비대칭 구성(Müller-Brockmann)을 수치적으로 재현 가능하게 한다.
// =====================================================================

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const round1 = (v) => Math.round(v * 10) / 10

// 컬럼 그리드 계산: 본문 박스를 columns 개의 컬럼 + 거터로 분할.
// 거터는 거터 비율(컬럼 폭의 1/8)로 자동 산출 — 컬럼이 많을수록 거터도 좁아짐.
export function buildColumnGrid({ contentLeft, contentWidth, columns }) {
  const n = clamp(Math.round(columns), 2, 12)
  const gutter = round1(contentWidth / n * 0.12)
  const colWidth = round1((contentWidth - gutter * (n - 1)) / n)
  const starts = []
  for (let i = 0; i < n; i++) starts.push(round1(contentLeft + i * (colWidth + gutter)))
  return { columns: n, gutter, colWidth, starts }
}

// 컬럼 인덱스(0-base) + 스팬(몇 칸) → 실제 x(mm), width(mm)
export function columnsToBox(grid, colStart, colSpan) {
  const start = clamp(Math.round(colStart), 0, grid.columns - 1)
  const span = clamp(Math.round(colSpan), 1, grid.columns - start)
  const x = grid.starts[start]
  const lastStart = grid.starts[start + span - 1]
  const width = round1(lastStart + grid.colWidth - x)
  return { x, width, colStart: start, colSpan: span }
}

// 임의의 연속 x(mm) 좌표를 가장 가까운 컬럼 시작점에 스냅
export function snapXToColumn(grid, x) {
  let bestI = 0, bestD = Infinity
  grid.starts.forEach((s, i) => {
    const d = Math.abs(s - x)
    if (d < bestD) { bestD = d; bestI = i }
  })
  return bestI
}

// 연속 폭(mm)을 가장 가까운 스팬(컬럼 수)으로 스냅(최소 1칸)
export function snapWidthToSpan(grid, width) {
  const span = Math.round((width + grid.gutter) / (grid.colWidth + grid.gutter))
  return clamp(span, 1, grid.columns)
}

// 베이스라인 그리드에 y(mm)를 스냅 — baseline_grid 는 pt 단위이므로 mm 로 환산해 사용.
export function snapYToBaseline(yMm, baselineGridPt) {
  const baselineMm = baselineGridPt * 0.3528
  if (!baselineMm) return round1(yMm)
  return round1(Math.round(yMm / baselineMm) * baselineMm)
}

// blocks[] 기반 자유배치(2026-06-30)를 위한 행 그리드 — buildColumnGrid의 세로축 버전.
// 컬럼 그리드와 같은 비율의 거터를 두어 "칸"이 가로/세로 모두 같은 느낌으로 나뉘게 한다.
export function buildRowGrid({ contentTop, contentHeight, rows }) {
  const n = clamp(Math.round(rows), 2, 24)
  const gutter = round1(contentHeight / n * 0.08)
  const rowHeight = round1((contentHeight - gutter * (n - 1)) / n)
  const starts = []
  for (let i = 0; i < n; i++) starts.push(round1(contentTop + i * (rowHeight + gutter)))
  return { rows: n, gutter, rowHeight, starts }
}

// 행 인덱스(0-base) + 스팬(몇 칸) → 실제 y(mm), height(mm)
export function rowsToBox(grid, rowStart, rowSpan) {
  const start = clamp(Math.round(rowStart), 0, grid.rows - 1)
  const span = clamp(Math.round(rowSpan), 1, grid.rows - start)
  const y = grid.starts[start]
  const lastStart = grid.starts[start + span - 1]
  const height = round1(lastStart + grid.rowHeight - y)
  return { y, height, rowStart: start, rowSpan: span }
}

export default { buildColumnGrid, columnsToBox, snapXToColumn, snapWidthToSpan, snapYToBaseline, buildRowGrid, rowsToBox }
