# Imprint(Cover)

텍스트 기반 **책 앞표지** LaTeX 스타일 생성기. 본문 생성기
[**Imprint**](../Imprint)의 자매 시스템으로, 같은 인터페이스 계열(React + Vite, 단일 `App.jsx`,
공통 테마)을 따른다. 사용자의 의도를 데이터로 기록하고 % 기반 수정 실험으로 발전시킨다.

> 현재 버전 `0.4.0` — 자연어 입력 → 수치 변환 + 표지 코드 생성 + 백엔드(시트/LLM/PDF).
> 프론트(Vite SPA) + 얇은 Node 백엔드(`server/`). 백엔드는 비밀값(서비스 계정/Claude API 키)과
> XeLaTeX 컴파일을 담당하며, 미설정 시 해당 기능만 안내로 떨어진다(나머지는 정상).
>
> 실행: `npm run server` (백엔드, 포트 8787) + `npm run dev` (프론트, 포트 5174).
> 테스트: `npm test` (16개). CLI 생성: `npm run generate`.

## 핵심: 자연어 입력 → 시스템 수치 산출

InDesign처럼 수치를 직접 만지는 UI가 아니라, **사용자는 책의 성격을 자연어/카테고리로 입력**하고
시스템이 내부에서 판형·여백·위치·크기·그리드를 산출한다 (`src/core/resolveParams.js`).

- **기본 정보**: 제목, 부제, 저자/편집자, 출판사/프로젝트명, 책 설명, 요약문, 키워드
- **책 성격(자연어)**: 책의 종류 · 장르/내용 성격 · 판형 감각 · 표지 분위기 · 제목 처리 방식 · 레이아웃 방향 · 정보 밀도 · 참고 스타일
- **시스템 변환값(수치, 읽기 전용)**: page_size, width/height_mm, margin_*, 위치 x/y, 크기/행간 pt, 자간, 정렬, 그리드 — 직접 편집은 **고급 수정 모드**에서만
- **출력**: 표지 본문 텍스트, 표지 스타일 `.sty`, 컴파일 가능한 `.tex`, 실험 로그

## 폴더 구조

```
Imprint(Cover)/
├── src/            React 앱 (App.jsx = 인터페이스, Imprint 미러링)
├── public/         정적 자원 (favicon)
├── config/         default_cover_params.json (기본 스타일 값)
├── templates/      cover_template.tex / cover_style_template.sty
├── scripts/        setup-sheets.mjs (Google 시트 탭 셋팅)
├── docs/           workflow.md / sheet-schema.json / worklog.md
├── outputs/        실험별 run_YYYYMMDD_HHMMSS/ 결과 (git 추적 제외)
├── logs/           로컬 실험 로그 (git 추적 제외)
└── tests/          테스트 (추후)
```

## 실행

```
npm install
npm run dev            # 개발 서버 (localhost:5174 — 본문 Imprint 5173과 병행)
npm run setup-sheets   # Google 시트 탭 셋팅 (자격증명 필요, scripts/README.md 참고)
```

## 환경변수

`.env.example` 참고. 자격증명은 코드에 두지 말고 `.env.local` / `secrets/` 에 둘 것.

## 관련

- 본문 생성기: `../Imprint` (읽기 참고용, 수정 금지)
- 기록 시트: Google Spreadsheet (8개 탭, `docs/sheet-schema.json` 정의)
