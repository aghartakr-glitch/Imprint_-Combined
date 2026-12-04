# Imprint(Cover) — 인수인계 문서

이 문서는 다른 AI(또는 개발자)가 이 프로젝트를 이어받아 작업할 수 있도록 시스템 구조, 데이터, 최근 수정 이력, 알려진 한계를 정리한 것이다.

> **2026-06-30 전면 개편**: 텍스트 배치 방식을 슬롯형(title_align_left 등 역할이 이름 붙은
> 필드)에서 **blocks[] 자유배치**로 완전히 바꿨다. 아래 1~2번 섹션은 새 구조 기준으로
> 다시 썼다. 옛 슬롯형 코드(`resolveParamsFromIntent`, `\CoverTitle` 등)는 AI 호출이
> 실패했을 때의 규칙 기반 폴백 경로에서만 쓰이고, 평소 AI 생성 경로는 더 이상 쓰지 않는다.

## 0. 프로젝트가 하는 일

책 정보(제목/부제/저자/설명/요약/키워드/디자인 의도)를 입력받아, Claude(Anthropic API)가 **실제 편집 디자인 통계와 98~199개의 실측 표지 좌표 데이터**를 참고해 표지의 판형·여백·그리드·타이포그래피 수치를 직접 결정하고, 그 수치로 LaTeX(.tex/.sty) 코드를 생성해 xelatex로 PDF까지 컴파일한다. "디자인 옵션을 고르는 앱"이 아니라 "책 내용을 읽고 디자이너처럼 직접 수치를 정하는 AI"가 핵심 컨셉이다.

---

## 1. 시스템 구조

```
프론트엔드 (React, src/App.jsx)
  └─ 책 정보 입력 → POST /api/generate
        │
백엔드 (Node.js, server/index.mjs — 의존성 없는 순수 http 서버)
  ├─ buildAiDesign(info)
  │    ├─ matchCoverLayouts() → config/cover_layout_corpus.json 에서 책 내용과
  │    │   가장 가까운 실측 표지 5개 선택 (zone 좌표 % 포함)
  │    ├─ selectRelevantReferenceNotes() → config/reference_catalog.json 에서
  │    │   관련 노트 4개 선택
  │    ├─ selectRelevantProfiles() → config/editorial_profiles.json 에서
  │    │   관련 장르 통계 최대 3개 선택
  │    └─ server/llm.mjs: generateCoverDesign()
  │         └─ Anthropic API 호출 (claude-sonnet-4-6, JSON Schema 구조화 출력)
  │              AI가 reference_calculation(좌표 계산식) → 판형/그리드/요소별
  │              크기·정렬·굵기·위치·서체·제목효과를 직접 숫자로 결정
  │
  ├─ src/core/resolveParams.js: resolveBlocksLayout(aiDesign, info)  ← 2026-06-30 새 경로
  │    AI가 만든 blocks[](각 블록의 column_start/span, row_start/span, font_size_pt,
  │    text_align, bold)를 그리드 칸/행 좌표로 환산해 mm 단위로 배치.
  │    "같은 축이면 자동 세로 스택" 같은 보정 없음 — 페이지 밖 완전 이탈만 방지.
  │    (aiDesign.blocks가 없으면 — AI 호출 실패로 규칙 기반 폴백이 된 경우 — 옛
  │     resolveParamsFromIntent/resolveParams(nl) 경로로 떨어진다. 이건 그대로 유지됨.)
  │
  ├─ src/core/generate.js: buildRun()
  │    blocks 모드면 buildBlocksLatex()가 블록마다 textblock 하나씩 만든 코드 한 덩어리를
  │    {{TEXT_BLOCKS_LATEX}} 토큰에 끼움. 레거시 폴백이면 옛 토큰 방식(TITLE/SUBTITLE/...)
  │    그대로. 제목 글자단위 효과(title_effect)는 두 경로 모두에서 TikZ로 끼워 넣음.
  │
  ├─ outputs/run_<timestamp>/ 에 파일 저장
  │
  ├─ /api/compile → server/compile.mjs → xelatex 실행 → cover.pdf
  │
  └─ (선택) server/sheets.mjs → 구글 시트에 실행 로그 기록 (서비스 계정)

구글 시트 (사용자가 직접 표지 좌표 데이터를 계속 추가하는 원본)
  └─ scripts/fetch-cover-layout-sheet.mjs (시트 API로 읽기)
       → scripts/build-cover-layout-corpus.py (파싱)
       → config/cover_layout_corpus.json (앱이 실제로 쓰는 파일)
```

**중요**: 구글 시트 → corpus.json 갱신은 **자동이 아니다**. 시트에 새 행을 추가해도 위 두 스크립트를 수동으로 다시 돌려야 반영된다.

```bash
node scripts/fetch-cover-layout-sheet.mjs <spreadsheetId>
python scripts/build-cover-layout-corpus.py config/cover_layout_raw_tables.live.json
```

---

## 2. AI 판단 순서 (DESIGN_SYSTEM 프롬프트가 강제하는 순서)

`server/llm.mjs`의 `DESIGN_SCHEMA`는 JSON 필드 **선언 순서대로** 모델이 값을 채운다(Anthropic 구조화 출력 특성). 이 순서가 틀리면 "계산은 그럴듯한데 실제 숫자는 다른" 사고가 난다(섹션 6의 #1 참고). 그래서 순서를 이렇게 강제했다:

1. **`reference_calculation`** (스키마 첫 필드) — 참고 표지의 zone.x%를 그리드 칸 인덱스로 환산하는 계산을 글로 먼저 적게 강제
2. `genre`, `composition_type` — composition_type은 `single_column`(세로 한 줄 스택)이 기본값이 되지 않도록 enum에서 그 외 옵션(multi_column/asymmetric/modular_grid/type_dominant)을 먼저 권장
3. `width_mm/height_mm`, `margin_*`, `grid_columns`(2~12)/`grid_rows`(2~24)/`baseline_grid`
4. `font_class`, `letter_spacing`, `font_strategy`, `font_mix_pattern`, `keywords_separator`, `title_effect*`
5. **`blocks`** — 배열. 각 블록: `id`, `content_source`(title/subtitle/author/publisher/keywords/summary/custom), `custom_text`(제목을 구절로 쪼갰을 때), `column_start/column_span`, `row_start/row_span`, `text_align`, `font_size_pt`, `bold`. 필요 없는 요소는 배열에 아예 안 넣으면 됨(별도의 "표시 여부" 필드 없음).
6. `rationale` (마지막) — 2~3문장 요약

`resolveBlocksLayout`(src/core/resolveParams.js) 내부 처리 순서:
1. 판형/여백/그리드 확정 → `buildColumnGrid`(가로, 기존)와 `buildRowGrid`(세로, 신규)로 칸/행 좌표 계산
2. 각 블록의 `column_start/span`, `row_start/span`을 그리드 좌표(mm)로 환산 — **AI가 정한 칸/행을 그대로 믿는다.** "같은 축이면 자동 스택" 같은 보정이 전혀 없다(예전 슬롯형 경로에는 있었음, 새 경로엔 의도적으로 없음).
3. 블록마다 `font_size_pt`가 그 블록의 가장 긴 어절보다 커서 음절이 쪼개질 것 같으면만 축소(폭 기준 보정 — 모든 블록에 일괄 적용, 예전엔 제목에만 있었음)
4. 줄바꿈은 어절 단위로만(`wrapByWordLines`, latexEscape 적용 후 — 추정과 실제 렌더링이 같은 함수를 씀)
5. **겹침 보정은 페이지 밖으로 완전히 벗어나는 것만** 막는다 — 블록끼리 겹치거나 빡빡해도 그대로 둔다(의도적 설계 — 자동 재정렬이 다단/나란히 배치를 다시 한 줄로 무너뜨리지 않게 하려고). 그래서 **AI가 font_size_pt를 row_span에 비해 너무 크게 잡으면 실제로 겹친다** — 이게 새 구조의 트레이드오프다.

---

## 3. 핵심 파일 책임

| 파일 | 역할 |
|---|---|
| `server/llm.mjs` | Claude 호출, DESIGN_SCHEMA(AI가 채우는 JSON 스키마), 프롬프트 텍스트 |
| `server/index.mjs` | HTTP 라우팅, 참고 데이터 선택(matchCoverLayouts 등), 파이프라인 오케스트레이션 |
| `server/compile.mjs` | xelatex 실행 |
| `server/llm-mock.mjs` | API 비용 없는 테스트용 가짜 AI 응답 (`USE_MOCK_LLM=true`) |
| `src/core/resolveParams.js` | AI 출력(비율/퍼센트) → 실제 mm/pt 숫자로 환산하는 핵심 로직. 거의 모든 버그가 여기 있었음 |
| `src/core/generate.js` | 숫자 → LaTeX 토큰 문자열. `latexEscape`, `wrapByWord`, `buildTitleCharEffect` 등 순수 함수 |
| `src/core/grid.js` | 컬럼 그리드 계산(폭/스팬용, 위치 스냅 아님) |
| `templates/cover_style_template.sty` | LaTeX 스타일(폰트 선언, `\Cover*` 명령) — `{{TOKEN}}` 치환 |
| `templates/cover_template.tex` | LaTeX 본문 — `{{TOKEN}}`, `{{#FLAG}}...{{/FLAG}}` 조건부 블록 |
| `src/App.jsx` | React 프론트엔드. PDF 미리보기(`/api/compile` 자동 호출) + HTML 모형 토글 |

---

## 4. 데이터 소스 (구체적)

| 파일 | 항목 수 | 용도 | 비고 |
|---|---|---|---|
| `config/cover_layout_corpus.json` | 199개 (usable=116) | 실측 표지의 title/subtitle/author/publisher zone 좌표(x/y/w/h, % 단위) + 적합 장르 + 레이아웃 지시문 | 구글 시트에서 수동 동기화. **AI 위치 결정의 핵심 데이터** |
| `config/editorial_profiles.json` | 11개 장르 | 253권 집계, 장르별 판형/여백/그리드/폰트크기/행간/자간 평균·범위 | `Editorial_Style_Data.xlsx` 기반 |
| `config/reference_catalog.json` | 10개 (전체 270장 중) | 참고 이미지의 mood/font/density/composition 분석 | **260장 미분석 — 알려진 한계, 사용자가 보류 결정** |
| `data/reference_style_knowledge.json` | 규칙 기반 | AI 호출이 실패했을 때만 쓰이는 폴백 데이터 | `aiDesign === null`일 때 경로 분기 |
| `assets/fonts/*.otf, *.ttf` | 4 패밀리 | 아래 5번 항목 참고 | |

`Reference(Book Cover_Text)/` 폴더: 270개 원본 참고 표지 이미지(jpg). `reference_catalog.json`이 그중 10개만 분석한 상태.

---

## 5. 폰트 (실제 임베드된 폰트, fontTools로 직접 확인함)

| 분류 | 한글 | 영문 |
|---|---|---|
| 고딕(sans) | Pretendard | Helvetica Neue LT Std |
| 명조(serif) | KoPubWorldBatang | Adobe Garamond |

⚠️ Helvetica Neue LT Std, Adobe Garamond는 **상업용 라이선스 폰트**. 실제 출판/배포 용도라면 라이선스 확보 여부를 확인해야 한다.

폰트 패밀리는 요소(제목/부제/저자/요약/키워드/출판사) 6개가 각각 독립적으로 선언된다(`src/core/generate.js`의 `elementFontTokens`) — 자간(LetterSpace)이 폰트 로드 시점에 고정되는 LaTeX 특성 때문에, 요소마다 다른 자간을 쓰려면 폰트 패밀리 자체를 따로 선언해야 했음.

---

## 6. 이번 세션에서 발견·수정한 버그 (원인 중심, 중요도순)

1. **AI의 계산과 실제 출력 필드가 어긋남** — `rationale`(계산을 설명하는 텍스트)이 스키마 마지막 필드라, AI가 좌표 숫자(`title_align_left` 등)를 먼저 찍고 나서야 계산을 글로 썼다. 그래서 "rationale엔 1.8mm라고 적혀있는데 실제 값은 0"인 사고가 반복됨. → `reference_calculation`을 스키마 **첫 필드**로 추가해 계산을 먼저 시키고, 뒤의 숫자 필드가 그 결과와 일치해야 한다고 명시.
2. **그리드 칸 수가 적으면(특히 1열) 위치가 전부 margin_left로 뭉개짐** — 한때 "위치도 그리드 선에 스냅"하게 만들었는데, 칸이 1개뿐이면 스냅할 자리가 하나뿐이라 AI가 계산한 미세한 들여쓰기가 0으로 사라짐. → 그리드는 폭/스팬에만 쓰고, 위치(x)는 AI 계산값을 그대로 사용하도록 되돌림.
3. **제목에 `&` 등 특수문자가 있으면 줄 수 추정이 실제 렌더링과 어긋남** — `resolveParams.js`의 줄바꿈 줄 수 추정이 원문(raw) 텍스트로 계산했는데, 실제 렌더링은 `latexEscape`된 텍스트(`&`→`\&`, 1자→2자)로 줄바꿈한다. 추정이 실제보다 적은 줄 수로 나와 아래 요소와 겹침. → 추정에도 `latexEscape`를 동일하게 적용(제목/부제/저자/요약/키워드/출판사 전부).
4. **부제/저자 글자 크기가 고정 비율** — `subtitle_font_size = title_font_size * 0.40` (하드코딩), `author_font_size`도 3단계 고정 배수뿐이었음. 실측: 서로 다른 책 3권에서 비율이 전부 0.399로 동일 → AI 입력이 반영 안 되고 있었음을 증명. → `subtitle_scale`/`author_scale`을 AI가 직접 정하게 하고 범위도 위로 크게 열었음(부제가 제목보다 커도 됨).
5. **부제가 "다른 칸"에 있어도 무조건 제목 높이만큼 아래로 내려감** — 같은 축이 아닌 경우에도 `title_position_y + titleBlockH`를 베이스로 써서, 다단 레이아웃에서 부제가 절대 제목과 나란히 못 갔음. → 다른 축이면 제목과 같은 y에서 시작하도록 수정(진짜 나란히 배치).
6. **저자/출판사가 항상 맨 아래 고정** — 분기 없이 무조건 `contentBottom - 행높이`. → `author_zone`(top/middle/bottom) 추가.
7. **정렬(text_align)이 전역 하나** — 모든 요소가 같은 정렬만 가능했음. → 요소별 독립 필드 추가.
8. **글자 굵기 조절 자체가 없었음** — 템플릿에 bold 켜는 수단이 아예 없었음(BoldFont는 선언돼 있었지만 호출 안 됨). → 요소별 `_bold` 필드 + `\bfseries` 토큰 추가.
9. **참고 표지 노트가 항상 같은 8개** — `cat.slice(0, 8)`로 책 내용과 무관하게 항상 앞에서부터 8개를 보냄. → 토큰 겹침 점수 기반 선택으로 변경.
10. **TikZ 좌표 단위 미지정** — 제목 글자단위 효과(title_effect) 구현 중 발견. mm로 계산한 좌표를 TikZ 기본 단위(1unit=1cm)로 읽어 11배 커져 페이지 밖으로 밀려남. → `[x=1mm,y=1mm]` 명시.
11. **백엔드 코드 수정이 실제로 반영 안 됨** — Node.js는 ES 모듈을 핫리로드하지 않는다. 서버 프로세스를 재시작하지 않으면 `server/*.mjs` 수정 사항이 무시된 채 이전 코드로 계속 응답한다. **백엔드 파일을 고칠 때마다 반드시 서버 프로세스를 재시작할 것.**
12. **`Grammar compilation timed out` (Anthropic API 400 에러)** — DESIGN_SCHEMA가 자간/정렬/굵기/효과 등 필드로 너무 커지고 복잡해져(특히 `font_details`라는 6개 enum을 가진 중첩 객체) API가 구조화 출력 문법을 컴파일하는 데 시간초과가 났다. → `font_details`(중첩 객체)를 `font_mix_pattern`(enum 하나)으로 압축하는 등 1차 대응을 했었으나, 근본 원인(슬롯형 스키마 자체가 필드를 추가할 때마다 계속 커지는 구조)은 13번 항목의 전면 개편으로 해결됨. **스키마에 필드를 추가할 때마다 이 한계를 염두에 둘 것** — 중첩 객체(`type: 'object'`)는 단일 enum보다 훨씬 비싸 보인다.
13. **(2026-06-30) 슬롯형 → blocks[] 자유배치 전면 개편** — `title_align_left`처럼 "역할이 이름 붙은 필드"만으로는 AI가 자유도를 받아도 결국 "제목 위·부제 그 아래·저자 맨 아래"라는 안전한 한 줄 스택형으로 계속 수렴했다(실측: 서로 다른 책에서도 거의 항상 같은 x좌표, 저자는 거의 항상 하단). 프롬프트만 고쳐서는(여러 차례 시도) 해결 안 됨 — **스키마 자체가 슬롯형인 한 모델은 그 틀을 못 벗어난다.** `blocks[]` 배열(각 블록이 독립적인 grid column/row 좌표·크기·정렬·굵기를 가짐)로 완전히 바꾸고, "같은 축이면 자동 스택" 보정을 전부 제거해서야 실제로 다단/나란히 배치가 나왔다(로컬 검증: 제목+저자가 같은 행 다른 칸에 나란히, 출판사+키워드가 하단에 나란히, 전부 확인). 부작용: 보정이 약해진 만큼 **AI가 font_size_pt를 row_span에 비해 너무 크게 잡으면 실제로 겹친다** — 이건 의도된 트레이드오프(겹침 자동보정이 오히려 다단 배치를 무너뜨렸었음).

---

## 7. 알려진 한계 / 미해결

- **참고 이미지 270장 중 10장만 분석됨**(`reference_catalog.json`). 나머지 260장 분석은 비전 API 비용이 들어 사용자가 보류함.
- **글자단위 효과(title_effect)는 `content_source: 'title'` 블록에만 적용**. 제목을 `custom`(구절 분할)으로 여러 블록으로 쪼갰을 때는 효과가 적용되지 않음(v1 한계, 확장 가능).
- **title_effect가 baseline_jitter로 쏠리는 경향** — 4가지 효과 중 AI가 특정 효과를 과대표집하는 경향이 관찰됨. 프롬프트에 변주 지시를 추가했지만 완전히 해결됐는지는 실사용으로 확인 필요.
- **blocks 모드는 겹침을 자동 보정하지 않는다(의도적)** — AI가 `font_size_pt`를 `row_span`에 비해 너무 크게 잡으면 실제로 텍스트가 겹친다. 페이지 밖으로 완전히 벗어나는 것만 막는다. AI 프롬프트 품질에 더 의존하게 됐다 — 실사용 중 겹침이 자주 발생하면, "이 폭/행 수에 이 폰트크기가 맞는지" 가늠하는 지침을 프롬프트에 보강할 것.
- **`DesignReviewAI`/`StyleSupervisorAI`(aiPipeline.js)가 blocks 모드의 일부 필드(title_font_size 등)를 못 찾아 `design_review.json`/`style_supervisor_report.json`에 약간 부정확한 문구가 남을 수 있음** — 파이프라인을 막지는 않는 cosmetic 이슈(생성은 정상 완료됨), 다만 그 리포트 내용을 신뢰하면 안 됨.
- **레거시 슬롯형 경로(`resolveParamsFromIntent`, `\CoverTitle` 등)는 AI 호출 실패 시 폴백으로만 남아있음** — 평소엔 안 타는 경로라 회귀 테스트가 소홀해지기 쉽다. 폴백 경로를 고칠 일이 생기면 `aiPipeline.js`의 `isBlocksMode` 분기를 확인할 것.

---

## 8. 비용

- 기본 모델: `claude-sonnet-4-6` (이전엔 Opus였음 — 약 5배 비쌈, Sonnet으로 전환 완료)
- 호출당 대략 입력 다수 천 토큰(시스템 프롬프트 + 참고 데이터 5개 + 장르 통계) + 출력 1000~1500 토큰
- 절감을 위해: 참고 노트 8→4개, rationale 분량 4~5문장→2~3문장으로 축소. `layoutMatches`(실측 좌표, 5개)는 다양성의 핵심이라 유지함.
- **반드시 지킬 규칙**: 코드 검증/디버깅 목적으로는 절대 실제 API를 호출하지 말 것. `USE_MOCK_LLM=true` 환경변수의 mock 모드(`server/llm-mock.mjs`) 또는 `resolveParamsFromIntent`/`buildRun`을 Node에서 직접 호출 + xelatex 로컬 컴파일로 대부분 검증 가능하다. 실제 API 호출은 **사용자가 직접 생성 버튼을 눌렀을 때만** 일어나야 한다.

---

## 9. 로컬 검증 패턴 (비용 없이)

**blocks 모드(현재 기본 경로)** — `generateCoverPipeline`까지 통째로 거치는 게 가장 실제와 가깝다:

```js
import { generateCoverPipeline } from './src/core/aiPipeline.js'
import { readFile, mkdir, writeFile } from 'node:fs/promises'

const aiDesign = {
  reference_calculation: 'test', genre: '...', composition_type: 'asymmetric',
  width_mm: 170, height_mm: 240, margin_top: 16, margin_bottom: 18, margin_left: 14, margin_right: 14,
  grid_columns: 6, grid_rows: 10, baseline_grid: 14,
  font_class: 'sans', letter_spacing: -2, font_strategy: 'default', font_mix_pattern: 'all_same',
  title_effect: 'none', title_effect_intensity: 0.5, keywords_separator: 'slash', rationale: 'test',
  blocks: [
    { id: 'title', content_source: 'title', column_start: 1, column_span: 4, row_start: 1, row_span: 2, text_align: 'left', font_size_pt: 34, bold: true },
    { id: 'author', content_source: 'author', column_start: 5, column_span: 2, row_start: 1, row_span: 1, text_align: 'right', font_size_pt: 11, bold: false },
  ],
}
const info = { title: '...', subtitle: '...', author: '...' }

const sty = await readFile('templates/cover_style_template.sty', 'utf8')
const tex = await readFile('templates/cover_template.tex', 'utf8')
const result = generateCoverPipeline({
  runId: 'test_x', info, referenceKnowledge: {}, referenceCatalog: [],
  styTemplate: sty, texTemplate: tex, fontsDir: '../../assets/fonts', aiDesign,
})
// result.files['cover.tex'] 등을 outputs/test_x/ 에 쓰고
// cd outputs/test_x && xelatex -interaction=nonstopmode -halt-on-error cover.tex
```

이 스크립트는 프로젝트 루트(`Imprint(Cover)/`) 안에 `.mjs` 파일로 저장해서 `node 파일명.mjs`로
실행해야 한다(Windows 절대경로를 import 경로로 쓰면 `ERR_UNSUPPORTED_ESM_URL_SCHEME` 에러가 남 —
import는 항상 상대경로로).

**레거시 슬롯형 경로(폴백 전용)를 검증할 때만**:
```js
import { resolveParamsFromIntent } from './src/core/resolveParams.js'
import { buildRun } from './src/core/generate.js'
// intent에 옛 슬롯형 필드(title_align_left 등)를 채워서 resolveParamsFromIntent → buildRun
```

이후 PDF를 Read 도구로 직접 열어 시각적으로 확인한다. 테스트 폴더/스크립트는 확인 후 삭제할 것.

---

## 10. 환경/실행

- 개발 서버: `npm run dev:all` (백엔드 :8787 + 프론트 :5174 동시 실행, `scripts/dev.mjs`)
- 필수 환경변수(`.env.local`): `ANTHROPIC_API_KEY`, `GOOGLE_SERVICE_ACCOUNT_JSON`, `GOOGLE_SHEET_ID`(실행 로그 기록용 시트, 좌표 데이터 시트와는 다름)
- xelatex 필수 (pdflatex 아님 — fontspec/xeCJK가 XeTeX 전용)
