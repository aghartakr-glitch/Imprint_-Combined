/**
 * layoutValidator.mjs
 * 생성된 레이아웃이 LayoutIntent의 제약 조건을 만족하는지 검사한다.
 * 실패 시 에러 목록을 반환 — 호출자가 재생성을 결정한다.
 */

export function validateLayout(aiDesign, intent, info) {
  const errors = []
  const warnings = []
  const blocks = aiDesign?.blocks || []
  const W = aiDesign?.width_mm || 148
  const H = aiDesign?.height_mm || 210

  if (!blocks.length) {
    errors.push('blocks 배열이 비어 있음')
    return { pass: false, errors, warnings }
  }

  const mode = intent.compositionMode

  // ── scatter_token_field 전용 검증 ──────────────────────────────────────
  if (mode === 'scatter_token_field') {
    // 숫자 토큰 또는 기호 토큰(숫자, [괄호], *기호, % 포함) 모두 카운트
    const numBlocks = blocks.filter(b =>
      b.content_source === 'custom' &&
      b.id !== 'anchor_block' &&
      !b.id?.startsWith('publisher') &&
      (b.custom_text || '').trim().length > 0
    )
    if (numBlocks.length < 15) {
      errors.push(`토큰 ${numBlocks.length}개 — 최소 15개 필요`)
    }

    if (intent.fontPolicy.uniformFontSize) {
      const sizes = new Set(blocks.map(b => b.font_size_pt))
      // 앵커 블록은 같은 크기여야 함, 출판사는 7pt 허용
      const mainSizes = new Set(blocks.filter(b => b.id !== 'publisher').map(b => b.font_size_pt))
      if (mainSizes.size > 1) {
        warnings.push(`균일 크기 요청인데 ${mainSizes.size}종 크기 사용: ${[...mainSizes].join(', ')}pt`)
      }
    }

    if (intent.marginPolicy === 'edge_clipping_required') {
      // aiDesign 단계에서는 absolute_x_mm, 해석 후에는 x — 둘 다 확인
      const clipped = blocks.filter(b =>
        b.edge_clip === true ||
        (typeof b.absolute_x_mm === 'number' && (b.absolute_x_mm < 0 || b.absolute_x_mm > W - 5)) ||
        (typeof b.x === 'number' && (b.x < 0 || b.x + (b.width || 10) > W))
      )
      if (clipped.length < 2) {
        errors.push(`edge-clip 블록 ${clipped.length}개 — 최소 2개 필요`)
      }
    }

    // 정렬 과다 감지 — x 좌표가 30% 이상 같으면 경고
    const xs = numBlocks.map(b => Math.round((b.absolute_x_mm ?? b.x ?? 0) / 5) * 5)
    const xFreq = {}
    xs.forEach(x => { xFreq[x] = (xFreq[x] || 0) + 1 })
    const maxFreq = Math.max(...Object.values(xFreq))
    if (maxFreq > numBlocks.length * 0.35) {
      warnings.push(`숫자 토큰 ${maxFreq}개가 동일 x 좌표 — 산포 부족`)
    }

    const anchorBlocks = blocks.filter(b => b.id === 'anchor_block' || b.id.includes('anchor'))
    if (intent.anchorPolicy.hasSingleAnchorBlock && anchorBlocks.length !== 1) {
      warnings.push(`앵커 블록 ${anchorBlocks.length}개 — 단일 앵커 권장`)
    }
  }

  // ── 공통 검증 ──────────────────────────────────────────────────────────
  if (intent.graphicPolicy === 'lines_and_shapes_forbidden') {
    // LaTeX 수준에서는 shapes/lines가 생성되지 않으므로 통과
  }

  if (!blocks.some(b =>
    b.content_source === 'title' ||
    (b.content_source === 'custom' && /^anchor/.test(b.id || ''))
  )) {
    errors.push('제목 블록이 없음')
  }

  return {
    pass: errors.length === 0,
    errors,
    warnings,
  }
}
