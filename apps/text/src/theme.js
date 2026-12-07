// Imprint 디자인 시스템 — 공용 테마 토큰
// 자매 시스템(Imprint(Cover), Imprint(Image+Text))에도 동일한 내용을 복사해서 씁니다.
// 색/폰트 등을 바꿀 땐 이 파일을 고친 뒤, 다른 두 앱의 theme.js에도 같은 내용을 반영하세요.

export const T = {
  bg:      "#EDEDEB",
  surface: "#FFFFFF",
  border:  "#E4E4E1",
  muted:   "#6E6E68",
  ink:     "#111111",
  accent:  "#111111",
  deep:    "#111111",
  lime:    "#14C98B",
  glass:   "rgba(255,255,255,0.07)",
  glassLine: "rgba(255,255,255,0.14)",
  soft:    "#9A9A95",
  error:   "#C0392B",
  warning: "#B45309",
  code:    "#F6F6F4",
  tagBg:   "#F0F0EE",
  mono:    "'JetBrains Mono','Fira Code',monospace",
  sans:    "'Pretendard Variable','Pretendard',system-ui,-apple-system,sans-serif",
};

// 타이포 스케일 — 위계용 5단계 (라벨 → 본문 → 소제목 → 제목 → 헤드라인)
export const FS = { xs:11, sm:12, base:13, md:16, lg:22 };

// 글자 역할 — 같은 역할은 같은 크기·굵기로 쓴다
//   헤드라인 22/700 (로고) · 화면 강조 16/600 · 빈 상태 제목 14/600 · 패널 제목 13/600
//   본문 13/400 · 보조 설명 12/400 · 라벨·그룹 캡션 11~12/500~600
// 반경 규칙 — 헤더 필·단계 필 999 / 패널 16 / 입력 12 / 버튼·칩 10
export const RADIUS = { pill: 999, panel: 16, field: 12, control: 10 };

// 전역 CSS — hover/focus-visible/placeholder/스크롤바/폰트 상속.
// <style>{GLOBAL_CSS}</style> 형태로 최상위 컨테이너 안에 넣어서 사용.
export const GLOBAL_CSS = `
  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes blink { 0%,100%{opacity:1} 50%{opacity:0} }
  * { box-sizing: border-box; }
  ::-webkit-scrollbar { width:4px; } ::-webkit-scrollbar-track { background:transparent; }
  ::-webkit-scrollbar-thumb { background:#D0D0CC; border-radius:2px; }
  textarea, input, select { outline:none; resize:none; font-family:inherit; }
  textarea:focus-visible, input:focus-visible, select:focus-visible {
    outline: 2px solid #111111; outline-offset: 1px;
  }
  button { font-family:inherit; border-radius:0; transition: opacity 120ms; }
  button:not(:disabled):hover { opacity: 0.75; }
  button:not(:disabled):active { opacity: 0.6; }
  button:focus-visible {
    outline: 2px solid #111111; outline-offset: 1px;
  }

  @keyframes fadeUp { from{opacity:0;transform:translateY(16px)} to{opacity:1;transform:none} }
  @keyframes floaty { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-9px)} }
  @keyframes tilt { 0%,100%{transform:rotateX(58deg) rotateZ(-34deg)} 50%{transform:rotateX(58deg) rotateZ(-28deg)} }
  @keyframes pulse { 0%,100%{opacity:.45;transform:scale(1)} 50%{opacity:1;transform:scale(1.25)} }
  .rv { animation: fadeUp .8s cubic-bezier(.2,.7,.2,1) both; }
  .chip { animation: floaty 7s ease-in-out infinite; }
  .stack { animation: tilt 10s ease-in-out infinite; }
  .glass-btn { transition: background .2s; cursor:pointer; }
  .glass-btn:hover { background: rgba(255,255,255,.16) !important; }
  .cta { transition: transform .25s, box-shadow .25s; }
  .cta:not(:disabled):hover { transform: translateY(-2px); box-shadow: 0 14px 30px rgba(5,35,27,.28); opacity:1; }
  .cta:not(:disabled):hover .arw { transform: translateX(3px) scale(1.06); }
  .arw { transition: transform .25s; }
  textarea, input, select { transition: border-color .2s, box-shadow .2s; }
  textarea:focus, input:focus { box-shadow: 0 0 0 4px rgba(23,22,20,.10); }
  @media (prefers-reduced-motion: reduce) { * { animation:none !important; transition:none !important; } .imp-spin, .imp-progress { animation: spin .7s linear infinite !important; } }
  ::placeholder { color: #A3A39E; opacity: 1; }

  /* ── 모션: 호버 / 누름 / 로딩 (버튼이 눌렸는지, 작업 중인지 바로 보이도록) ── */
  button { transition: opacity 120ms, transform 160ms cubic-bezier(.2,.7,.2,1), background-color 200ms, color 200ms, border-color 200ms, box-shadow 200ms; }
  button:not(:disabled):hover { opacity: .85; }
  button:not(:disabled):active { transform: scale(.96); opacity: 1; }
  button:disabled { cursor: not-allowed; opacity: .4; }
  .imp-spin { display:inline-block; width:12px; height:12px; border:2px solid currentColor; border-right-color:transparent; border-radius:50%; animation: spin .7s linear infinite; vertical-align:-2px; margin-right:6px; }
  .imp-busy { position:relative; overflow:hidden; }
  .imp-busy::after { content:""; position:absolute; inset:0; background:linear-gradient(100deg, transparent 30%, rgba(255,255,255,.35) 50%, transparent 70%); transform:translateX(-100%); animation: imp-sheen 1.3s ease-in-out infinite; pointer-events:none; }
  @keyframes imp-sheen { to { transform: translateX(100%); } }
  .imp-enter { animation: imp-in .32s cubic-bezier(.2,.7,.2,1) both; }
  @keyframes imp-in { from { opacity:0; transform:translateY(6px); } to { opacity:1; transform:none; } }
  .imp-progress { height:2px; width:100%; background:linear-gradient(90deg, transparent, #111 50%, transparent); background-size:200% 100%; animation: imp-bar 1.2s linear infinite; }
  @keyframes imp-bar { from { background-position:200% 0; } to { background-position:-200% 0; } }

  /* ── 공용 본문 그리드: 세 앱이 같은 칼럼 폭을 쓴다 ── */
  :root { --imp-left: clamp(300px, 26vw, 380px); --imp-right: clamp(280px, 24vw, 340px); --imp-rail: 44px; }
  .imp-cols-3 { grid-template-columns: var(--imp-left) minmax(0, 1fr) var(--imp-right); }
  .imp-cols-2 { grid-template-columns: var(--imp-left) minmax(0, 1fr); }
  .imp-cols-rail { grid-template-columns: var(--imp-rail) minmax(0, 1fr) var(--imp-right); }

  /* ── 반응형: 1100px 이하 → 화면 제목은 숨기고, 가운데 단계 필을 흐름 안으로 (버튼과 겹침 방지) ── */
  @media (max-width: 1100px) { .imp-sub { display: none !important; } }
  @media (max-width: 1100px) and (min-width: 761px) {
    .imp-steps { position: static !important; transform: none !important; order: 0; }
    .imp-header { gap: 10px !important; }
  }

  /* ── 모바일 패널 탭: 760px 이하에서는 한 번에 한 패널만 보인다 ── */
  .imp-mtabs { display: none; }
  @media (max-width: 760px) {
    .imp-mtabs { display: flex !important; }
    .imp-rail { display: none !important; }
    .imp-steps { display: none !important; }
    .imp-body[data-mpane] > [data-pane] { display: none !important; }
    .imp-body[data-mpane="input"] > [data-pane="input"],
    .imp-body[data-mpane="preview"] > [data-pane="preview"],
    .imp-body[data-mpane="result"] > [data-pane="result"],
    .imp-body[data-mpane="style"] > [data-pane="style"] { display: flex !important; }
  }

  /* ── 반응형: 760px 이하 → 단일 칼럼, 헤더 줄바꿈, 페이지 전체 스크롤 ── */
  @media (max-width: 760px) {
    .imp-root { height: auto !important; min-height: 100vh; overflow: visible !important; }
    .imp-header { height: auto !important; flex-wrap: wrap; padding: 12px 14px !important; row-gap: 8px; }
    .imp-spacer { display: none !important; }
    .imp-steps { position: static !important; transform: none !important; order: 9; width: 100%; justify-content: center; }
    .imp-steps > span { flex: 1; text-align: center; padding: 7px 8px !important; }
    .imp-body { grid-template-columns: 1fr !important; overflow: visible !important; padding: 4px 12px 24px !important; }
    .imp-body > * { min-height: auto !important; overflow: visible !important; }
    .imp-scroll { overflow: visible !important; }
  }
`;

// index.html <head>에 넣을 폰트 링크(Pretendard, jsDelivr):
// <link rel="preconnect" href="https://fonts.googleapis.com" />
// <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
