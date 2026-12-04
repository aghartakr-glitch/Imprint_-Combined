// =====================================================================
// Imprint(Cover) - spreadsheet row builders
// Pure helpers: run/feedback data -> objects keyed by the REAL Google Sheet
// header strings (bilingual, e.g. "Run ID / 실험 ID"). 헤더 문자열은
// docs/sheet-schema.json 의 실제 시트 구조와 1:1로 맞춰야 한다 — 임의로
// 칸을 추가하지 않는다(추가 정보는 *Notes 칸에 한 줄로 압축).
// =====================================================================
const join = (a) => (Array.isArray(a) ? a.filter(Boolean).join(', ') : (a || ''))

export function orderRow(headers, obj) {
  return headers.map((h) => {
    const v = obj[h]
    return v == null ? '' : String(v)
  })
}

// cover.tex 의 \begin{textblock}{...}(...)...\end{textblock} 중 특정 명령(\CoverTitle 등)이
// 들어있는 구간만 추출 — Code_Output 탭의 "Title/Subtitle/Author Block Code" 칸용.
// 문서 전체를 textblock 단위로 먼저 쪼갠 뒤 명령어를 포함하는 블록만 골라야 한다 —
// 단일 정규식으로 begin~end를 욕심 없이 매칭하면 이전 블록의 begin부터 잡혀버린다.
function extractTextblock(tex = '', command) {
  const blocks = tex.match(/\\begin\{textblock\}[\s\S]*?\\end\{textblock\}/g) || []
  return blocks.find((b) => b.includes(`\\${command}`)) || ''
}

// cover_style.sty 의 \geometry{...} 블록 추출 — "Margin Code" 칸용.
function extractGeometry(sty = '') {
  const m = sty.match(/\\geometry\{[\s\S]*?\}/m)
  return m ? m[0] : ''
}

// cover_style.sty 의 그리드 관련 길이 설정(\setlength{\TP...Module})만 추출 — "Grid Code" 칸용.
function extractGridCode(sty = '') {
  const m = sty.match(/\\setlength\{\\TPHorizModule\}[\s\S]*?\\setlength\{\\TPVertModule\}\{[^}]*\}/m)
  return m ? m[0] : ''
}

export function rowUserInput(runId, info = {}, contentAnalysis = {}, aiDesign = null) {
  return {
    'Run ID / 실험 ID': runId,
    'Title / 제목': info.title,
    'Subtitle / 부제': info.subtitle,
    'Author / 저자': info.author,
    'Editor / 편집자': info.editor,
    'Publisher / 출판사': info.publisher,
    'Project Name / 프로젝트명': info.project_name,
    'Summary / 요약문': info.summary,
    'Book Info / 책 정보': [info.description, info.body_text].filter(Boolean).join('\n\n'),
    'Keywords / 키워드': info.keywords,
    'Book Type / 책 종류': contentAnalysis.content_type || '',
    'Genre Description / 장르·내용 성격': info.intent || contentAnalysis.genre || '',
    'Size Feeling / 판형 감각': '', // 구버전 드롭다운 전용 — 지금 입력 경로 없음
    'Cover Mood / 표지 분위기': join(contentAnalysis.tone),
    'Information Density / 정보 밀도': contentAnalysis.information_density || '',
    'Title Treatment / 제목 처리 방식': '', // 구버전 드롭다운 전용 — 지금 입력 경로 없음
    'Layout Direction / 레이아웃 방향': '', // 구버전 드롭다운 전용 — 지금 입력 경로 없음
    'Typography Feeling / 타이포그래피 감각': aiDesign?.font_class || '',
    'Reference Style / 참고 스타일': info.reference_style,
    'User Free Prompt / 자유 입력': [info.intent, info.avoid].filter(Boolean).join(' / '),
  }
}

export function rowSystemInterpretation(runId, content = {}, direction = {}, aiDesign = null) {
  const systemNotes = aiDesign
    ? `engine=ai-llm, title_scale=${aiDesign.title_scale}, density_scale=${aiDesign.density_scale}`
    : 'engine=rule-fallback'
  return {
    'Run ID / 실험 ID': runId,
    'Interpreted Book Type / 해석된 책 종류': content.content_type || '',
    'Interpreted Genre / 해석된 장르': aiDesign?.genre || content.genre || '',
    'Interpreted Mood / 해석된 분위기': join(content.tone),
    'Interpreted Density / 해석된 정보 밀도': content.information_density || '',
    'Interpreted Size / 해석된 판형': '', // 판형 자체는 Design_Parameters 탭에 mm로 기록
    'Interpreted Layout / 해석된 레이아웃': content.reading_mode || '',
    'Interpreted Typography / 해석된 타이포그래피': aiDesign?.font_class || '',
    'Design Direction Summary / 디자인 방향 요약': direction.design_concept || '',
    'Design Rationale / 디자인 판단 근거': aiDesign?.rationale || direction.format_reason || '',
    'Unclear Points / 불명확한 부분': join(content.avoid),
    'System Notes / 시스템 메모': systemNotes,
  }
}

export function rowDesignParameters(runId, p = {}) {
  const d = p._derived || {}
  return {
    'Run ID / 실험 ID': runId,
    'Page Size Name / 판형 이름': p.page_size,
    'Width MM / 가로 mm': p.width_mm,
    'Height MM / 세로 mm': p.height_mm,
    'Margin Top / 위 여백': p.margin_top,
    'Margin Bottom / 아래 여백': p.margin_bottom,
    'Margin Left / 왼쪽 여백': p.margin_left,
    'Margin Right / 오른쪽 여백': p.margin_right,
    'Grid Columns / 그리드 컬럼 수': p.grid_columns,
    'Baseline Grid / 기준선 그리드': p.baseline_grid,
    'Title X / 제목 X 위치': p.title_position_x,
    'Title Y / 제목 Y 위치': p.title_position_y,
    'Subtitle X / 부제 X 위치': p.subtitle_position_x,
    'Subtitle Y / 부제 Y 위치': p.subtitle_position_y,
    'Author X / 저자 X 위치': p.author_position_x,
    'Author Y / 저자 Y 위치': p.author_position_y,
    'Title Font Size / 제목 크기': p.title_font_size,
    'Title Line Height / 제목 행간': p.title_line_height,
    'Subtitle Font Size / 부제 크기': p.subtitle_font_size,
    'Subtitle Line Height / 부제 행간': p.subtitle_line_height,
    'Author Font Size / 저자 크기': p.author_font_size,
    'Body Font Size / 본문 크기': '', // 표지엔 본문 활자가 없음 — 항상 빈칸
    'Letter Spacing / 자간': p.letter_spacing,
    'Text Align / 정렬': p.text_align,
    'Font Family / 서체': p.font_family,
    'Font Weight / 굵기': d.title_weight ?? '',
    'White Space Ratio / 여백 비율': d.whitespace ?? '',
    'Layout Density Score / 레이아웃 밀도 점수': d.gridStrict ?? '',
    'Parameter Notes / 파라미터 메모': '', // 판단 근거는 System_Interpretation 탭(Design Rationale)에 별도 기록
  }
}

export function rowCodeOutput(runId, files = {}, compile = null) {
  const tex = files['cover.tex'] || ''
  const sty = files['cover_style.sty'] || ''
  return {
    'Run ID / 실험 ID': runId,
    'TEX Filename / TEX 파일명': 'cover.tex',
    'STY Filename / STY 파일명': 'cover_style.sty',
    'Generated TEX Code / 생성된 TEX 코드': tex,
    'Generated STY Code / 생성된 STY 코드': sty,
    'Content Text / 본문 텍스트': files['cover_content.txt'] || '',
    'Title Block Code / 제목 블록 코드': extractTextblock(tex, 'CoverTitle'),
    'Subtitle Block Code / 부제 블록 코드': extractTextblock(tex, 'CoverSubtitle'),
    'Author Block Code / 저자 블록 코드': extractTextblock(tex, 'CoverAuthor'),
    'Margin Code / 여백 코드': extractGeometry(sty),
    'Grid Code / 그리드 코드': extractGridCode(sty),
    'Compile Status / 컴파일 상태': compile ? (compile.ok ? 'success' : 'failed') : '',
    'Compile Error / 컴파일 오류': compile && !compile.ok ? (compile.reason || compile.log || '') : '',
  }
}

export function rowExperimentLog(runId, info = {}, out = {}) {
  return {
    'Run ID / 실험 ID': runId,
    'Timestamp / 생성 시간': new Date().toISOString(),
    'Status / 상태': out.status || 'generated',
    'Experiment Type / 실험 유형': out.experiment_type || 'AI 표지 생성',
    'Parent Run ID / 원본 실험 ID': out.parent_run_id || '',
    'User Action / 사용자 행동': out.user_action || 'AI로 표지 생성',
    'Output Folder / 출력 폴더': out.output_folder || '',
    'TEX File / TEX 파일': out.output_folder ? `${out.output_folder}/cover.tex` : '',
    'STY File / STY 파일': out.output_folder ? `${out.output_folder}/cover_style.sty` : '',
    'PDF File / PDF 파일': out.pdf_path || '',
    'Notes / 메모': out.notes || (info.title ? `제목: ${info.title}` : ''),
  }
}

export function rowFeedback(fb = {}) {
  return {
    'Feedback ID / 피드백 ID': fb.feedback_id,
    'Parent Run ID / 원본 실험 ID': fb.parent_run_id,
    'New Run ID / 새 실험 ID': fb.new_run_id,
    'Timestamp / 생성 시간': fb.timestamp || new Date().toISOString(),
    'Feedback Type / 피드백 유형': fb.feedback_type || '퍼센트 수정',
    'Natural Language Feedback / 자연어 피드백': fb.natural_language_feedback || fb.user_feedback,
    'Target Parameter / 수정 대상 파라미터': fb.target_parameter,
    'Original Value / 원래 값': fb.original_value,
    'Percent Change / 수정 비율': fb.percent_change,
    'New Value / 새 값': fb.new_value,
    'Applied Result / 적용 결과': fb.applied_result || 'applied',
    'Notes / 메모': fb.notes || '',
    'Created By / 생성자': fb.created_by || 'Imprint(Cover)',
  }
}

// Backward-compatible exports for older tests/imports.
export const rowCoverInput = rowUserInput
export const rowStyleInput = rowDesignParameters
export const rowStyleOutput = rowCodeOutput
export const rowLLMOutput = (runId, llm = {}) => ({ 'Run ID / 실험 ID': runId, ...llm })
