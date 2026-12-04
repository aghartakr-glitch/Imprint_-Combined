// 목 LLM — USE_MOCK_LLM=true 시 실제 Claude API 대신 사용.
// blocks[] 자유배치 포맷으로 응답한다. API 크레딧 0원.
// "기후의 격자" scatter 레이아웃을 기본 예시로 사용.

export async function generateCoverDesign({ info = {} }) {
  const title = info?.title || '제목 없음'

  // scatter 레이아웃: 숫자 토큰들이 지면 사방에 흩뿌려지고, 일부는 가장자리에서 잘림
  return {
    reference_calculation: 'Mock — absolute_x_mm/absolute_y_mm 직접 좌표 사용. 그리드 칸 환산 불필요.',
    genre: '데이터 리포트',
    composition_type: 'free_typographic_field',
    width_mm: 148,
    height_mm: 210,
    margin_top: 14,
    margin_bottom: 14,
    margin_left: 14,
    margin_right: 14,
    grid_columns: 12,
    grid_rows: 24,
    baseline_grid: 13,
    font_class: 'sans',
    letter_spacing: 0,
    font_strategy: 'sans',
    font_mix_pattern: 'all_same',
    keywords_separator: 'slash',
    title_effect: 'none',
    title_effect_intensity: 0,
    blocks: [
      // 앵커 블록: 제목이 좌상단에 고정
      {
        id: 'anchor_title',
        content_source: 'title',
        column_start: 2, column_span: 6,
        row_start: 1, row_span: 2,
        text_align: 'left',
        font_size_pt: 9,
        bold: false,
        absolute_x_mm: 18,
        absolute_y_mm: 18,
      },
      // 숫자 토큰들 — 지면 사방에 무작위 산포
      { id: 'n_34',  content_source: 'custom', custom_text: '34',  column_start: 1, column_span: 1, row_start: 3,  row_span: 1, text_align: 'left', font_size_pt: 9, bold: false, absolute_x_mm: 32,  absolute_y_mm: 45 },
      { id: 'n_192', content_source: 'custom', custom_text: '192', column_start: 1, column_span: 1, row_start: 5,  row_span: 1, text_align: 'left', font_size_pt: 9, bold: false, absolute_x_mm: 87,  absolute_y_mm: 31 },
      { id: 'n_41',  content_source: 'custom', custom_text: '41',  column_start: 1, column_span: 1, row_start: 7,  row_span: 1, text_align: 'left', font_size_pt: 9, bold: false, absolute_x_mm: 112, absolute_y_mm: 58 },
      { id: 'n_129', content_source: 'custom', custom_text: '129', column_start: 1, column_span: 1, row_start: 9,  row_span: 1, text_align: 'left', font_size_pt: 9, bold: false, absolute_x_mm: 21,  absolute_y_mm: 92 },
      { id: 'n_254', content_source: 'custom', custom_text: '254', column_start: 1, column_span: 1, row_start: 11, row_span: 1, text_align: 'left', font_size_pt: 9, bold: false, absolute_x_mm: 67,  absolute_y_mm: 74 },
      { id: 'n_68',  content_source: 'custom', custom_text: '68',  column_start: 1, column_span: 1, row_start: 13, row_span: 1, text_align: 'left', font_size_pt: 9, bold: false, absolute_x_mm: 103, absolute_y_mm: 110 },
      { id: 'n_127', content_source: 'custom', custom_text: '127', column_start: 1, column_span: 1, row_start: 15, row_span: 1, text_align: 'left', font_size_pt: 9, bold: false, absolute_x_mm: 44,  absolute_y_mm: 131 },
      { id: 'n_83',  content_source: 'custom', custom_text: '83',  column_start: 1, column_span: 1, row_start: 17, row_span: 1, text_align: 'left', font_size_pt: 9, bold: false, absolute_x_mm: 76,  absolute_y_mm: 155 },
      { id: 'n_316', content_source: 'custom', custom_text: '316', column_start: 1, column_span: 1, row_start: 19, row_span: 1, text_align: 'left', font_size_pt: 9, bold: false, absolute_x_mm: 29,  absolute_y_mm: 178 },
      { id: 'n_55',  content_source: 'custom', custom_text: '55',  column_start: 1, column_span: 1, row_start: 21, row_span: 1, text_align: 'left', font_size_pt: 9, bold: false, absolute_x_mm: 118, absolute_y_mm: 144 },
      { id: 'n_207', content_source: 'custom', custom_text: '207', column_start: 1, column_span: 1, row_start: 4,  row_span: 1, text_align: 'left', font_size_pt: 9, bold: false, absolute_x_mm: 55,  absolute_y_mm: 196 },
      { id: 'n_11',  content_source: 'custom', custom_text: '11',  column_start: 1, column_span: 1, row_start: 6,  row_span: 1, text_align: 'left', font_size_pt: 9, bold: false, absolute_x_mm: 92,  absolute_y_mm: 88 },
      { id: 'n_448', content_source: 'custom', custom_text: '448', column_start: 1, column_span: 1, row_start: 8,  row_span: 1, text_align: 'left', font_size_pt: 9, bold: false, absolute_x_mm: 134, absolute_y_mm: 37 },
      { id: 'n_72',  content_source: 'custom', custom_text: '72',  column_start: 1, column_span: 1, row_start: 10, row_span: 1, text_align: 'left', font_size_pt: 9, bold: false, absolute_x_mm: 15,  absolute_y_mm: 62 },
      { id: 'n_189', content_source: 'custom', custom_text: '189', column_start: 1, column_span: 1, row_start: 12, row_span: 1, text_align: 'left', font_size_pt: 9, bold: false, absolute_x_mm: 48,  absolute_y_mm: 118 },
      // 가장자리 클리핑 토큰들 — edge_clip=true로 지면 경계를 넘어 잘림
      { id: 'n_clip_l1', content_source: 'custom', custom_text: '637', column_start: 1, column_span: 1, row_start: 2,  row_span: 1, text_align: 'left', font_size_pt: 9, bold: false, absolute_x_mm: -8,  absolute_y_mm: 53,  edge_clip: true },
      { id: 'n_clip_l2', content_source: 'custom', custom_text: '21',  column_start: 1, column_span: 1, row_start: 14, row_span: 1, text_align: 'left', font_size_pt: 9, bold: false, absolute_x_mm: -5,  absolute_y_mm: 167, edge_clip: true },
      { id: 'n_clip_r1', content_source: 'custom', custom_text: '503', column_start: 1, column_span: 1, row_start: 6,  row_span: 1, text_align: 'left', font_size_pt: 9, bold: false, absolute_x_mm: 143, absolute_y_mm: 78,  edge_clip: true },
      { id: 'n_clip_r2', content_source: 'custom', custom_text: '88',  column_start: 1, column_span: 1, row_start: 18, row_span: 1, text_align: 'left', font_size_pt: 9, bold: false, absolute_x_mm: 145, absolute_y_mm: 192, edge_clip: true },
      // 출판사 — 우하단 작게
      { id: 'publisher', content_source: 'publisher', column_start: 9, column_span: 4, row_start: 23, row_span: 1, text_align: 'right', font_size_pt: 7, bold: false, absolute_x_mm: 100, absolute_y_mm: 200 },
    ],
    rationale: `Mock scatter 레이아웃. 제목("${title}")은 좌상단 앵커 블록 9pt, 숫자 토큰 20개가 지면 사방에 9pt 균일 크기로 산포. 4개 토큰은 edge_clip=true로 가장자리 잘림.`,
  }
}

export async function inferStyle({ info = {} }) {
  return {
    book_type: '기타',
    format_sense: '문고판',
    density: '보통',
    moods: ['중립적인'],
    title_treatments: ['상단정렬'],
    layout_directions: ['왼쪽정렬'],
    rationale: '목 응답',
  }
}

export async function selectCoverFonts({ info = {} }) {
  return {
    title: { kr: 'nanum_myeongjo', en: 'garamond', reason: '목 응답 — 문학적인 인상의 명조 서체' },
    subtitle: { kr: 'kr_sans', en: 'helvetica_neue', reason: '목 응답 — 제목과 경쟁하지 않는 중립 서체' },
    author: { kr: 'kr_sans', en: 'helvetica_neue', reason: '목 응답' },
    publisher: { kr: 'kr_sans', en: 'helvetica_neue', reason: '목 응답' },
  }
}

export async function selectCoverColors({ info = {} }) {
  return {
    primary_genre: '에세이',
    core_themes: ['목 응답'],
    core_emotions: ['목 응답'],
    desired_moods: ['절제된'],
    avoid_moods: [],
    brightness_direction: 'light',
    reason: '목 응답 — 절제된 분위기',
  }
}
