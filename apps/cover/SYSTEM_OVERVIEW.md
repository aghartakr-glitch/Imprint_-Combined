# Imprint(Cover) 표지 생성 시스템 — 구조 개요

책 정보와 자연어 의도를 입력받아, LLM(Claude)이 표지의 텍스트 배치를 직접 설계하고
XeLaTeX로 실제 PDF를 만들어내는 텍스트 전용(도형·사진 없음) 표지 생성기.

---

## 1. 시스템 구조

### 1-1. 계층

```
[브라우저 — React/Vite, 5174번]
   │  fetch('/api/generate') / fetch('/api/compile')
   ▼
[Vite dev 프록시] ── /api, /outputs, /reference → 8787번으로 전달 (timeout 180s)
   ▼
[백엔드 — Node 내장 http, server/index.mjs, 8787번]
   │
   ├─ server/intentAnalyzer.mjs   자연어 → 키워드 기반 힌트(비용 0, LLM 아님)
   ├─ server/llm.mjs              Anthropic SDK로 Claude Sonnet 호출(구조화 출력)
   ├─ server/layoutGenerators.mjs API 키 없음/LLM 실패 시 규칙 기반 안전망
   ├─ server/compile.mjs          xelatex 실행 → PDF
   │
   ▼
[src/core/aiPipeline.js]  LLM 응답(blocks[]) 또는 폴백 → 파이프라인 오케스트레이션
   │
   ├─ src/core/resolveParams.js   blocks[] 좌표(칸/행 또는 절대mm) → 실제 mm 수치로 변환
   ├─ src/core/generate.js        수치 파라미터 → LaTeX 코드 문자열 조립
   ├─ src/core/grid.js            컬럼/로우 그리드 ↔ mm 좌표 변환 유틸
   ├─ src/core/fontRegistry.js    선별된 폰트 파일 매핑(현재 코드엔 있으나 LLM에 미노출)
   │
   ▼
[templates/*.sty, *.tex]  플레이스홀더 템플릿 — {{TOKEN}} 치환 방식
   ▼
[outputs/run_YYYYMMDD_HHMMSS/]  cover.tex, cover_style.sty, output.json,
                                  generation_log.md, cover.pdf(컴파일 성공 시) 등
```

### 1-2. 프론트엔드
- `src/App.jsx` 단일 페이지. 사용자는 "디자인 옵션"이 아니라 **책 내용(제목/부제/저자/출판사/설명/요약/본문/참고스타일)과 의도(원하는 분위기/피할 것)만** 입력한다. 판형·그리드·색 같은 수치는 생성 전엔 아예 안 보여준다.
- 생성 버튼 → `/api/generate` → 성공 시 자동으로 `/api/compile` 호출 → PDF 미리보기.

### 1-3. 백엔드
- 별도 프레임워크 없이 Node.js `http` 모듈로 직접 구현(→ 빌드 단계 없음, 재시작만 하면 반영).
- 비밀값(ANTHROPIC_API_KEY, 구글 서비스 계정)은 서버에만 존재, 프론트에 노출 안 됨.
- `server_out.log`/`server_err.log`로 표준출력을 리다이렉트해 디버깅(이번 세션에서 도입).

### 1-4. 렌더링
- XeLaTeX 전용(fontspec/xeCJK가 XeTeX 필요 — pdflatex 사용 불가).
- 텍스트 블록은 `textpos` 패키지의 `\begin{textblock}{width}(x,y)...\end{textblock}`로 절대 mm 좌표에 배치.
- 구분선은 별도 그래픽 패키지 없이 `\rule{width}{thickness}` 프리미티브로 그림.
- 색상은 `\color[HTML]{RRGGBB}`로 블록별 즉석 지정(전역 `\definecolor` 불필요).

---

## 2. 판단 순서 (요청 1건이 처리되는 흐름)

1. **키워드 힌트 분석** (`intentAnalyzer.mjs`, LLM 미사용, 비용 0)
   사용자 텍스트에서 정규식/키워드 매칭으로 `compositionMode` 등을 추정. 이 값은 **강제가 아니라 LLM 프롬프트에 "참고 힌트"로만 전달**되며, 의도 텍스트와 충돌하면 의도 텍스트가 우선한다.

2. **레퍼런스 데이터 선별** (토큰 겹침 스코어링, `pickRelevantRules`)
   `data/dataset_rules.json`(289건 실측 표지 데이터)에서 사용자 입력과 겹치는 키워드가 많은 상위 5건만 골라 프롬프트에 첨부. (매번 전체를 넣지 않음 — 토큰 절약 + 관련성 향상.)

3. **LLM 호출** (`generateCoverDesignLite`, `server/llm.mjs`)
   - 모델: `claude-sonnet-4-6` (환경변수로 override 가능)
   - 시스템 프롬프트(`DESIGN_SYSTEM`): "콘텐츠 의미 해석 → 정보 선별 → 판형 선택 → 구도 전략(12종 중 택1) → 블록 배치 → 글자크기 → 서체혼용 → 제목효과" 순서로 사고하도록 유도. "매번 같은 기본 템플릿으로 수렴하지 말라"는 명시적 금지 규칙 포함.
   - 출력은 `output_config.format: json_schema`로 **구조화 강제**(자유 텍스트가 아니라 스키마를 반드시 만족하는 JSON).
   - 응답의 핵심은 `blocks[]` 배열 — 각 블록이 독립적으로 `content_source/column_start·span/row_start·span 또는 absolute_x_mm·y_mm/font_size_pt/text_align/bold/color_hex/layout_mode(text·rule·glyph_matrix)`를 가진다. 슬롯형(제목→부제→저자 항상 세로 스택)이 아니라 **완전 자유배치**.

4. **좌표 변환** (`resolveBlocksLayout`, `resolveParams.js`)
   - grid_columns/grid_rows 기준 칸 좌표 → 실제 mm으로 환산(`grid.js`).
   - 폰트 크기 대비 자간(letter_spacing) 반영한 단어단위 줄바꿈(`wrapByWordLines`).
   - 블록 실제 줄 수 기반으로 높이를 재계산(AI가 준 row_span보다 실제 내용이 크면 그쪽을 채택) — 같은 블록 내부의 텍스트 넘침은 방지하나, **형제 블록 간 충돌은 자동 보정하지 않음**(알려진 한계, 아래 4장 참고).
   - `\n`으로 구분된 여러 단락은 먼저 분리해 각각 독립적으로 줄바꿈한 뒤 합침(연속 `\\` LaTeX 크래시 방지).

5. **LaTeX 코드 조립** (`generate.js` → `buildBlocksLatex`)
   블록 배열 → `textblock` 코드 문자열들을 순서대로 이어붙임. 블록 종류에 따라 `buildOneBlockLatex`(일반 텍스트)/`buildRuleLatex`(구분선)/`buildGlyphMatrixLatex`(음절 단위 대괄호 매트릭스, TikZ) 중 분기.

6. **규칙 기반 검증** (`aiPipeline.js`의 3개 "Supervisor" 함수)
   - `StyleSupervisorAI`: `.sty`에 판형/여백/폰트패키지가 실제로 들어갔는지 문자열 포함 여부로 체크.
   - `LatexContentSupervisorAI`: `.tex`에 제목 텍스트가 실제로 반영됐는지 체크.
   - `DesignReviewAI`: 참고 패턴과의 정합성 점수 산출.
   - **주의:** 이름은 "AI"지만 실제로는 **LLM 호출 없는 정규식/문자열 매칭 규칙 검증기**다. `auto_revision_count`는 현재 코드에서 항상 0으로 고정되어 있어, 검증 실패 시 자동 재생성 루프는 실제로 동작하지 않는다(필드만 존재).

7. **파일 출력** — `outputs/run_YYYYMMDD_HHMMSS/`에 `cover.tex`, `cover_style.sty`, `output.json`(입력·파라미터·설계근거 전체), `generation_log.md`(사람이 읽기 좋은 로그), 감독관 리포트 JSON들을 씀.

8. **XeLaTeX 컴파일** (`/api/compile`, `compile.mjs`) — 프론트가 생성 성공 직후 자동 호출. `cover.pdf` 생성.

**실패 시 폴백 경로:** API 키가 없거나(2단계 이전 체크) LLM 호출이 예외를 던지면(스키마 위반/타임아웃/네트워크 오류 등) `generateSafeLocalFallback`(`layoutGenerators.mjs`)이 규칙 기반으로 title/subtitle/author/publisher 4블록짜리 안전한 비대칭 레이아웃을 즉석에서 만든다. **이 경우 API 비용이 들지 않는다** — 실패 원인은 `aiDesignError`로 프론트에 전달되어 UI에 경고 배너로 표시된다.

---

## 3. 기반 데이터

| 데이터 | 파일 | 규모 | 용도 |
|---|---|---|---|
| 실측 표지 규칙 데이터셋 | `data/dataset_rules.json` | **289건** | 판형(mm)·여백·그리드·정렬전략·색상지침·생성키워드 등 실측치. 토큰 겹침으로 상위 5건만 매 요청 프롬프트에 첨부. |
| 장르별 편집 통계 | `config/editorial_profiles.json` | 약 143개 장르/서브장르 키 | 판형 평균, 여백 분포 등 통계. 질의어와 겹치는 상위 3개 장르만 선별해 프롬프트에 포함(전부 넣지 않음, 무관한 숫자로 토큰 낭비 방지). |
| 소규모 표지 카탈로그 | `config/reference_catalog.json` | 10건 | 무드/구성 키워드로 매칭하는 보조 레퍼런스. |
| 참고 스타일 지식 요약 | `data/reference_style_knowledge.json` | 소형(~3.8KB) | 버전 태그(`reference-style-knowledge-2026-06-23`)가 붙은 패턴 요약. |
| 표지 이미지 원본 분석 | `Reference(Book Cover_Text)/` (서버 status의 `total_files:271`) | 270장 이미지 + 스프레드시트 1건 | 실제 표지 이미지를 분석해 만든 원천 자료(대부분 위 dataset_rules.json/editorial_profiles로 가공되어 쓰임). |
| 폰트 | `assets/fonts/` | 26개 파일(EN/KR × Sans/Serif 기본 4쌍 + Futura/Gotham/Didot/Baskerville/Gill Sans/News Gothic/Helvetica Neue/Pretendard/IBM Plex Sans KR 등 선별 서체) | 실제 렌더링에 쓰이는 폰트. 원본은 `Fonts/`(1GB+, gitignore 처리)에 100여 개 서체가 더 있으나 코드가 실제로 참조하는 건 `assets/fonts/`뿐. |
| 폰트 선택 레지스트리 | `src/core/fontRegistry.js` | EN 9종/KR 4종 | 오버라이드 배관은 만들어져 있으나, **grammar 컴파일 타임아웃 문제로 현재 LLM 스키마에는 노출하지 않음**(4장 참고). |

프롬프트 구성 시 이 데이터들은 **매번 전체를 다 넣지 않고**, 사용자 입력 텍스트와의 토큰 겹침 점수로 관련성 높은 항목만 골라 넣는다(`pickRelevantRules`, `selectRelevantProfiles`, `selectRelevantReferenceNotes`) — 이는 비용 절감과 "책마다 다른 근거가 실리게" 하기 위한 설계.

---

## 4. 장단점

### 장점
- **진짜 자유배치**: 슬롯(제목/부제/저자 고정 순서) 대신 블록 배열이라, LLM이 2단 그리드·구분선·대형 타이포·산포형 등 실측 레퍼런스에 있는 구조 다양성을 실제로 재현할 수 있다(이번 세션에서 "회사 소개 웹사이트" 스타일을 구조적으로 거의 동일하게 재현한 사례로 확인).
- **비용 통제**: 키워드 분석은 로컬(비용 0), LLM은 최종 디자인 1회 호출뿐. API 키가 없거나 호출이 실패해도 규칙 기반 안전망이 있어 앱 자체는 항상 응답한다.
- **실측 데이터 기반**: 289건의 실제 표지 수치(mm 단위 판형·여백·좌표)를 근거로 삼아, LLM이 "그럴듯하지만 근거 없는" 수치 대신 실제 편집 관행에 가까운 값을 참고할 수 있다.
- **점진적 디버깅 가능**: 모든 생성 결과가 `outputs/run_*/`에 `.tex`/`.json`/로그로 고스란히 남아, 실패 원인을 사후에 정확히 추적할 수 있다(이번 세션의 여러 버그도 이 로그로 근본 원인을 찾았다).
- **텍스트 전용이라 가벼움**: 이미지/그래픽 자산이 없어 파이프라인이 단순하고, 폰트만 있으면 어떤 서버에서도 재현 가능.

### 단점 / 한계
- **구조화 출력 스키마의 취약한 복잡도 상한**: enum 필드를 늘리면(예: 폰트 선택 13개 enum 추가) Anthropic 쪽 grammar 컴파일이 타임아웃(400 에러)나며 전체 생성이 실패한다. 기능을 넓히려 할수록 스키마가 커지고, 이 한계에 부딪힐 위험이 상존한다 — 실제로 이번 세션에서 폰트 선택 기능을 추가했다가 시스템 전체가 멈췄다.
- **형제 블록 간 충돌 자동방지 없음**: 한 블록 내부의 텍스트가 넘치는 건 막지만, LLM이 서로 다른 두 블록의 좌표를 잘못 계산해 겹치는 경우(예: 리스트가 자기 라벨보다 위에 위치)는 코드가 못 잡는다. 2단 레이아웃(같은 y, 다른 x가 정상)과 진짜 겹침을 구분하기 어려워 일반적인 자동 보정 로직을 넣기 까다롭다.
- **"AI 감독관"이 실제 AI가 아님**: `StyleSupervisorAI`/`LatexContentSupervisorAI`/`DesignReviewAI`는 이름과 달리 규칙/문자열 매칭 검증기이고, 자동 재수정 루프(`auto_revision_count`)는 필드만 있고 실제로는 항상 0 — 즉 "검증 실패 시 AI가 스스로 고친다"는 기대와 달리 실패를 감지만 하고 고치지는 않는다.
- **LLM 호출 실패 시 디자인 품질 급락**: 폴백은 안전하지만 "제목/부제/저자/출판사 4블록 비대칭 배치"로 고정되어, 사용자가 준 자연어 의도를 전혀 반영하지 못한다. 실패 원인(`aiDesignError`)이 UI에 노출되긴 하나 사용자가 원인을 직접 진단하긴 어렵다.
- **응답 지연이 큼**: 시스템 프롬프트가 매우 길고(구도 전략 12종 설명, 극단적 레이아웃 예시 등) 레퍼런스 데이터까지 첨부하다 보니 1~2분 이상 걸릴 수 있다. 이 세션에서도 Vite 프록시 기본 타임아웃(60초)에 걸려 "무한 로딩"처럼 보인 사고가 있었다(현재 180초로 완화했으나 근본적으로 느림).
- **개발 환경이 손으로 관리됨**: 백엔드/프론트가 별도 프로세스로 수동 기동되고, 파일 경로에 괄호(`Imprint(Cover)`)가 있어 일부 셸 도구가 깨지는 등 로컬 운영 마찰이 있다.
- **회귀 테스트가 API 비용과 직결**: LLM 응답 자체(블록 배치 품질)를 검증하려면 실제 API 호출이 필요해, 순수 로직(좌표 변환, LaTeX 이스케이프 등)은 목(mock) 테스트로 커버되지만 "AI가 실제로 좋은 디자인을 냈는가"는 매번 사람이 눈으로 확인해야 한다.
