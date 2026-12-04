// =====================================================================
// Imprint(Cover) — 자연어/카테고리 입력 → 내부 파라미터 변환 매핑 테이블
// 사용자는 자연어로 책의 성격을 고르고, 시스템이 수치를 산출한다.
// 이 파일은 옵션 목록과 매핑의 "단일 출처"다. UI와 resolveParams 가 함께 사용.
// 단위: mm(판형/여백/위치), pt(크기/행간), letter_spacing 은 LetterSpace 정수.
// =====================================================================

// ── 책의 종류 ─────────────────────────────────────────────────────────
// 각 종류는 기본 판형 감각 / 정보 밀도 / 분위기 / 서체 계열을 제안한다.
export const BOOK_TYPES = {
  '소설':         { format: '중간 크기 책', density: '적은 정보',   mood: ['차분한', '문학적인'],   font: 'serif' },
  '시집':         { format: '작은 책',      density: '아주 적은 정보', mood: ['조용한', '여백이 많은'], font: 'serif' },
  '에세이':       { format: '중간 크기 책', density: '적은 정보',   mood: ['차분한', '문학적인'],   font: 'serif' },
  '비평집':       { format: '중간 크기 책', density: '보통',        mood: ['학술적인', '문학적인'], font: 'serif' },
  '연구서':       { format: '큰 책',        density: '많은 정보',   mood: ['학술적인'],             font: 'serif' },
  '백서':         { format: '큰 책',        density: '많은 정보',   mood: ['건조한', '정보적인'],   font: 'sans' },
  '잡지':         { format: '잡지 같은 책', density: '많은 정보',   mood: ['현대적인', '정보적인'], font: 'sans' },
  '전시 도록':    { format: '도록 같은 책', density: '보통',        mood: ['현대적인', '여백이 많은'], font: 'sans' },
  '작품집':       { format: '도록 같은 책', density: '적은 정보',   mood: ['여백이 많은'],          font: 'sans' },
  '매뉴얼':       { format: '중간 크기 책', density: '많은 정보',   mood: ['정보적인', '건조한'],   font: 'sans' },
  '학회 자료집':  { format: '큰 책',        density: '아주 많은 정보', mood: ['학술적인', '건조한'],   font: 'sans' },
  '데이터 리포트': { format: '큰 책',       density: '아주 많은 정보', mood: ['정보적인', '건조한'],   font: 'sans' },
  '기타':         { format: '중간 크기 책', density: '보통',        mood: ['중립적인'],             font: 'sans' },
}

// ── 판형 감각 → 실제 치수(mm) + 여백/그리드 성향 ─────────────────────
export const FORMAT_SENSE = {
  '작은 책':         { w: 105, h: 148, marginScale: 0.95, gridDensity: 'low' },
  '중간 크기 책':    { w: 148, h: 210, marginScale: 1.0,  gridDensity: 'mid' },
  '큰 책':           { w: 176, h: 250, marginScale: 1.05, gridDensity: 'mid' },
  '세로가 긴 책':    { w: 130, h: 210, marginScale: 1.0,  gridDensity: 'low' },
  '가로가 긴 책':    { w: 210, h: 148, marginScale: 1.0,  gridDensity: 'mid' },
  '정사각형 책':     { w: 180, h: 180, marginScale: 1.0,  gridDensity: 'mid' },
  '잡지 같은 책':    { w: 210, h: 275, marginScale: 0.85, gridDensity: 'high' },
  '도록 같은 책':    { w: 220, h: 280, marginScale: 1.1,  gridDensity: 'high' },
}

// 판형 감각 → 대표 page_size 라벨(기록용)
export const FORMAT_TO_PAGESIZE = {
  '작은 책': 'A6', '중간 크기 책': 'A5', '큰 책': 'B5',
  '세로가 긴 책': '130×210', '가로가 긴 책': '210×148(가로)',
  '정사각형 책': '180×180', '잡지 같은 책': '210×275', '도록 같은 책': '220×280',
}

// ── 정보 밀도 → 크기/행간/여백 스케일 ────────────────────────────────
// sizeScale: 클수록 글자 큼. marginScale: 클수록 여백 큼(정보 적을수록 여백↑).
export const DENSITY = {
  '아주 적은 정보': { sizeScale: 1.22, marginScale: 1.25, leadingScale: 1.15, metadata: 'minimal' },
  '적은 정보':     { sizeScale: 1.10, marginScale: 1.12, leadingScale: 1.08, metadata: 'minimal' },
  '보통':          { sizeScale: 1.00, marginScale: 1.00, leadingScale: 1.00, metadata: 'normal' },
  '많은 정보':     { sizeScale: 0.90, marginScale: 0.88, leadingScale: 0.95, metadata: 'full' },
  '아주 많은 정보': { sizeScale: 0.80, marginScale: 0.78, leadingScale: 0.90, metadata: 'full' },
}

// ── 표지 분위기 → 누적 델타(여러 개 선택 시 평균) ────────────────────
// typoScale: 제목 크기 배수, marginScale: 여백 배수, weight: 제목 굵기,
// whitespace: 여백감(0~1), gridStrict: 0~1, tracking: 자간 델타, contrast: 0~1, tension: 0~1.
export const MOOD = {
  '조용한':     { typoScale: 0.92, marginScale: 1.10, weight: 400, whitespace: 0.75, gridStrict: 0.6, tracking: -10, contrast: 0.3, tension: 0.2 },
  '단정한':     { typoScale: 1.00, marginScale: 1.00, weight: 500, whitespace: 0.5,  gridStrict: 0.9, tracking: 0,   contrast: 0.4, tension: 0.2 },
  '날카로운':   { typoScale: 1.08, marginScale: 0.95, weight: 700, whitespace: 0.4,  gridStrict: 0.7, tracking: -20, contrast: 0.8, tension: 0.7 },
  '건조한':     { typoScale: 0.95, marginScale: 1.00, weight: 400, whitespace: 0.5,  gridStrict: 0.9, tracking: 0,   contrast: 0.2, tension: 0.2 },
  '차분한':     { typoScale: 0.96, marginScale: 1.08, weight: 400, whitespace: 0.65, gridStrict: 0.7, tracking: -5,  contrast: 0.3, tension: 0.2 },
  '실험적인':   { typoScale: 1.15, marginScale: 0.90, weight: 600, whitespace: 0.5,  gridStrict: 0.2, tracking: 10,  contrast: 0.7, tension: 0.9 },
  '학술적인':   { typoScale: 0.90, marginScale: 1.00, weight: 500, whitespace: 0.5,  gridStrict: 0.95, tracking: 0,  contrast: 0.4, tension: 0.2 },
  '문학적인':   { typoScale: 1.00, marginScale: 1.08, weight: 400, whitespace: 0.6,  gridStrict: 0.6, tracking: -5,  contrast: 0.4, tension: 0.3 },
  '정보적인':   { typoScale: 0.92, marginScale: 0.90, weight: 600, whitespace: 0.35, gridStrict: 0.85, tracking: 0,  contrast: 0.5, tension: 0.3 },
  '가벼운':     { typoScale: 1.02, marginScale: 1.10, weight: 400, whitespace: 0.7,  gridStrict: 0.4, tracking: 0,   contrast: 0.3, tension: 0.3 },
  '무거운':     { typoScale: 1.05, marginScale: 0.92, weight: 700, whitespace: 0.35, gridStrict: 0.7, tracking: -10, contrast: 0.7, tension: 0.4 },
  '고전적인':   { typoScale: 1.00, marginScale: 1.05, weight: 500, whitespace: 0.55, gridStrict: 0.8, tracking: 0,   contrast: 0.4, tension: 0.2 },
  '현대적인':   { typoScale: 1.05, marginScale: 0.95, weight: 600, whitespace: 0.5,  gridStrict: 0.6, tracking: -10, contrast: 0.6, tension: 0.5 },
  '중립적인':   { typoScale: 1.00, marginScale: 1.00, weight: 500, whitespace: 0.5,  gridStrict: 0.7, tracking: 0,   contrast: 0.4, tension: 0.3 },
  '낯선':       { typoScale: 1.10, marginScale: 0.95, weight: 600, whitespace: 0.5,  gridStrict: 0.3, tracking: 15,  contrast: 0.7, tension: 0.85 },
  '여백이 많은': { typoScale: 1.05, marginScale: 1.30, weight: 400, whitespace: 0.9,  gridStrict: 0.5, tracking: 0,   contrast: 0.4, tension: 0.3 },
  '밀도가 높은': { typoScale: 1.00, marginScale: 0.75, weight: 600, whitespace: 0.2,  gridStrict: 0.85, tracking: -10, contrast: 0.5, tension: 0.4 },
}

// ── 제목 처리 방식 → 제목 크기 배수 / 수직 위치 / 정렬 / 폭 / 자간 ────
// yRule: 'top' | 'center' | 'bottom' (제목 수직 위치). titleScale: 제목 크기 배수.
// fill: 페이지 꽉 채움. float: 여백 안에 띄움. subEqual: 부제 비중 동등.
export const TITLE_TREATMENT = {
  '제목이 크게 보이게':          { titleScale: 1.5,  yRule: 'top' },
  '제목이 작고 조용하게':        { titleScale: 0.6,  yRule: 'top' },
  '제목이 위에 오게':            { titleScale: 1.0,  yRule: 'top' },
  '제목이 가운데 오게':          { titleScale: 1.0,  yRule: 'center' },
  '제목이 아래에 오게':          { titleScale: 1.0,  yRule: 'bottom' },
  '제목이 왼쪽에 붙게':          { titleScale: 1.0,  align: 'left' },
  '제목이 여백 안에 떠 있게':    { titleScale: 0.95, float: true, yRule: 'center' },
  '제목이 페이지를 꽉 차게':     { titleScale: 1.8,  fill: true, yRule: 'top' },
  '제목보다 분위기가 먼저 보이게': { titleScale: 0.55, yRule: 'bottom' },
  '제목과 부제가 같은 비중으로': { titleScale: 1.0,  subEqual: true },
}

// ── 레이아웃 방향 → 정렬 / 그리드 / 구성 / 클러스터 / 여백 ───────────
export const LAYOUT_DIRECTION = {
  '중앙 정렬':                  { align: 'center' },
  '왼쪽 정렬':                  { align: 'left' },
  '오른쪽 정렬':                { align: 'right' },
  '위쪽에 모으기':              { cluster: 'top' },
  '아래쪽에 모으기':            { cluster: 'bottom' },
  '넓게 흩뿌리기':              { composition: 'spread', whitespace: 0.85 },
  '한 덩어리로 묶기':           { composition: 'grouped' },
  '그리드가 보이게':            { gridStrict: 0.95, gridColumns: 8 },
  '그리드는 있지만 티나지 않게': { gridStrict: 0.3,  gridColumns: 6 },
  '비대칭':                     { composition: 'asymmetric', align: 'left' },
  '대칭':                       { composition: 'symmetric', align: 'center' },
  '여백 중심':                  { whitespace: 0.9 },
  '정보 중심':                  { whitespace: 0.25 },
}

// ── 서체 계열 → 실제 폰트 파일 ────────────────────────────────────────
// 한글(CJK)과 영문(Latin)을 분리 지정 — .sty 가 xeCJK 로 스크립트별 자동 전환.
// (한글에 영문 폰트를 그대로 쓰면 글자가 깨지므로 절대 같은 키로 섞지 않음)
// 시스템 설치 폰트에 의존하지 않고 assets/fonts/ 에 내장된 실제 폰트 파일을 직접 지정.
// kr/en은 표시용 이름, *File/*Bold는 assets/fonts/ 안의 파일명(확장자 제외), *Ext는 확장자.
export const FONT_FAMILY = {
  serif: {
    kr: 'KoPub World Batang', krFile: 'KR-Serif-Regular', krBold: 'KR-Serif-Bold', krExt: 'ttf',
    en: 'Garamond', enFile: 'EN-Serif-Regular', enBold: 'EN-Serif-Bold', enExt: 'otf',
  },   // 명조/세리프 — 문학/학술
  sans: {
    kr: 'Pretendard', krFile: 'KR-Sans-Regular', krBold: 'KR-Sans-Bold', krExt: 'otf',
    en: 'Helvetica Neue', enFile: 'EN-Sans-Regular', enBold: 'EN-Sans-Bold', enExt: 'otf',
  },  // 고딕/산세리프 — 정보/현대
}

// ── 참고 스타일 자유 입력 → 구조적 특징 키워드(복제가 아닌 해석) ─────
// 자연어에 포함된 단어로 분위기/밀도 플래그만 가볍게 보정한다.
export const REFERENCE_HINTS = [
  { match: ['세계문학', '문학', '소설'], mood: ['차분한', '문학적인'], font: 'serif' },
  { match: ['도록', '전시'],            mood: ['여백이 많은', '현대적인'], font: 'sans' },
  { match: ['학회', '자료집', '연구'],  mood: ['학술적인', '건조한'], font: 'serif' },
  { match: ['잡지', '저널'],            mood: ['현대적인', '정보적인'], font: 'sans' },
  { match: ['백서', '리포트', '데이터'], mood: ['정보적인', '건조한'], font: 'sans' },
  { match: ['독립출판', '독립'],        mood: ['실험적인', '여백이 많은'], font: 'sans' },
  { match: ['포스터'],                  mood: ['날카로운'], title: '제목이 페이지를 꽉 차게' },
  { match: ['오래된', '고전'],          mood: ['고전적인'], font: 'serif' },
  { match: ['현대', '미니멀'],          mood: ['현대적인', '여백이 많은'], font: 'sans' },
]

// ── Pantone 색 (종이/글자색 선택용) ───────────────────────────────────
// 팬톤 별색은 라이선스 데이터라 정확한 분광값 대신, 디자인 도구에서 흔히 쓰는
// sRGB 근사값(hex)을 사용한다 — 화면 미리보기/일반 인쇄 근사용. 정밀 매칭이
// 필요하면 실제 팬톤 북(인쇄)으로 별색 지정 후 대조해야 한다.
export const PANTONE_COLORS = {
  'PANTONE White':        '#FFFFFF',
  'PANTONE 7506 C':       '#EFE1CE', // 크림/아이보리 (종이용)
  'PANTONE 11-4201 TPX':  '#D8DADE', // Cloud Dancer (종이용)
  'PANTONE 7527 C':       '#D6CFC7', // 웜그레이 (종이용)
  'PANTONE 7541 C':       '#D9E1E2', // 페일 블루그레이 (종이용)
  'PANTONE Cool Gray 1 C': '#D9D9D6',
  'PANTONE Cool Gray 5 C': '#B1B3B3',
  'PANTONE Cool Gray 9 C': '#75787B',
  'PANTONE Warm Gray 1 C': '#D7D2CB',
  'PANTONE 425 C':        '#51514D',
  'PANTONE Black 6 C':    '#2D2926',
  'PANTONE Red 032 C':    '#EF3340',
  'PANTONE 199 C':        '#D0103A',
  'PANTONE 186 C':        '#C8102E',
  'PANTONE Orange 021 C': '#FE5000',
  'PANTONE 1375 C':       '#FF8200',
  'PANTONE Yellow C':     '#FEDD00',
  'PANTONE 109 C':        '#FFD100',
  'PANTONE 376 C':        '#84BD00',
  'PANTONE Green C':      '#00AB84',
  'PANTONE 3275 C':       '#00B2A9',
  'PANTONE Process Blue C': '#0085CA',
  'PANTONE 286 C':        '#0033A0',
  'PANTONE Reflex Blue C': '#001489',
  'PANTONE 2685 C':       '#330072',
  'PANTONE 528 C':        '#93328E',
  'PANTONE 219 C':        '#D6006C',
  'PANTONE 448 C':        '#44362D',
}

// 기본 정렬값
export const DENSITY_LIST = Object.keys(DENSITY)
export const PANTONE_LIST = Object.keys(PANTONE_COLORS)
export const BOOK_TYPE_LIST = Object.keys(BOOK_TYPES)
export const FORMAT_LIST = Object.keys(FORMAT_SENSE)
export const MOOD_LIST = Object.keys(MOOD)
export const TITLE_TREATMENT_LIST = Object.keys(TITLE_TREATMENT)
export const LAYOUT_LIST = Object.keys(LAYOUT_DIRECTION)
