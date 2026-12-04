# AI 서체 선택 로직 설계 (3단계)

**날짜:** 2026-07-20
**범위:** 표지 레이아웃(blocks[])이 이미 결정된 뒤, 별도의 2차 LLM 호출로 title/subtitle/author/publisher 4개 역할의 서체를 AI가 직접 고르게 한다. 코드에서 "서로 다른 글꼴 2개 초과" 규칙 위반을 자동 교정한다.

## 배경

2단계에서 `aiDesign.font_overrides` 값이 오면 실제로 역할별로 다른 서체가 렌더링되는 "기계"를 만들었다. 이번 3단계는 그 값을 사람이 아니라 AI가 채우게 만든다.

기존 표지 레이아웃 생성(`generateCoverDesignLite`)의 스키마에 서체 선택 필드를 같이 넣으면, 스키마 복잡도가 Anthropic 구조화 출력의 grammar 컴파일 한계를 넘어 요청 전체가 실패하는 사고가 실측된 바 있다(`llm.mjs` 기존 주석 참조). 그래서 서체 선택은 **레이아웃과 완전히 분리된 2차 API 호출**로 만든다 — 스키마가 작아서 실패 위험이 낮고, 레이아웃 호출이 실패해도 서체 선택은 영향받지 않는다.

## 처리 흐름

```
buildAiDesign(info) [server/index.mjs]
  1. generateCoverDesignLite(...) → design(blocks[] 등 레이아웃)  ※ 기존 그대로
  2. selectCoverFonts(info) [신규, llm.mjs] → { title, subtitle, author, publisher }
     각각 { kr: font_id, en: font_id, reason } — 34개 font_id 중에서만 선택(enum 강제)
  3. design.font_overrides = { title: {kr,en}, subtitle: {...}, ... } 로 합침
  4. (2단계에서 만든) resolveBlocksLayout이 family 개수 자동 교정 + 실제 렌더링
```

- 2차 호출이 실패(API 에러, 파싱 실패 등)해도 **표지 생성 전체를 막지 않는다** — `font_overrides`를 비운 채로 진행(2단계 로직이 이미 오버라이드 없을 때 기존 기본 서체로 안전하게 폴백하므로 자연히 동작).
- 모델은 저렴한 모델(`claude-haiku-4-5`, env `ANTHROPIC_MODEL_LITE`로 오버라이드 가능)을 쓴다 — 서체 선택은 레이아웃 결정보다 훨씬 단순한 판단이라 비싼 모델이 불필요.

## AI 입력/출력

**입력(프롬프트에 포함):** 제목/부제/저자/출판사/장르(추정)/분위기(의도 텍스트)/피할 것. 그리고 34개 `font_id`를 각각 `분류·성격·적합 장르` 한 줄 요약으로 나열(‑ `FONT_REGISTRY`에서 동적으로 생성, 하드코딩 중복 금지).

**출력 스키마:**
```json
{
  "title":     { "kr": "font_id", "en": "font_id", "reason": "2~3문장" },
  "subtitle":  { "kr": "font_id", "en": "font_id", "reason": "..." },
  "author":    { "kr": "font_id", "en": "font_id", "reason": "..." },
  "publisher": { "kr": "font_id", "en": "font_id", "reason": "..." }
}
```
`kr`/`en` 값은 각각 `FONT_REGISTRY_KR_IDS`/`FONT_REGISTRY_EN_IDS`의 enum으로 제한 — AI가 존재하지 않는 이름을 만들어낼 수 없다.

## 패밀리 개수 자동 교정 (코드, AI 아님)

지시문 1.1절 "표지 하나에 최대 2개 패밀리" 규칙을 **코드에서 강제**한다(AI에게 프롬프트로만 부탁하는 건 위반 가능성을 남기므로).

- 한글(`kr`)과 영문(`en`)을 **각각 독립적으로** 검사한다(제목의 한글 서체와 영문 서체는 이미 스크립트가 달라 별개로 센다).
- 검사 위치: `resolveBlocksLayout`(2단계에서 이미 `role_font_overrides`를 만드는 지점) — 4개 역할의 `font_id`를 모아 스크립트별 고유 개수를 센다.
- 고유 개수가 2개를 넘으면: **제목(title)의 값은 그대로 두고**, 부제/저자/출판사 3곳 중 **가장 많이 겹치는 값 하나로 통일**한다(동률이면 부제 값을 우선). AI가 실제로 무엇을 골랐는지, 교정 전/후 값을 로그로 남긴다(`_derived` 또는 `role_font_overrides._correction_log` 같은 필드 — 구현 단계에서 확정).

## 서버 연동

`server/index.mjs`의 `buildAiDesign(info)` 안, `generateCoverDesignLite` 호출이 성공한 직후에 `selectCoverFonts(info)`를 호출한다. API 키가 없거나(`capabilities().llm` false) mock 모드(`USE_MOCK_LLM`)면 이 호출 자체를 건너뛴다(레이아웃과 동일한 조건). 실패 시 `design.font_overrides`를 아예 설정하지 않고 넘어간다(경고 로그만 남김) — 표지 생성 자체는 항상 성공해야 한다는 기존 원칙(안전망 우선)과 일치.

## 검증 범위 (3단계 한정)

- `selectCoverFonts`의 스키마/프롬프트 생성 로직(순수 함수 부분만 — 실제 API 호출은 목 모드로 검증, 실제 Claude API 반복 호출 금지 원칙 준수).
- family 개수 자동 교정 함수의 단위 테스트(3개 초과 입력 시 올바르게 통일되는지, 2개 이하일 땐 안 건드리는지, 동률 처리).
- 2차 호출 실패 시 표지 생성이 안 끊기는지(fallback 경로) — 서버 통합 테스트가 아니라, `font_overrides`가 없을 때 2단계 로직이 이미 안전하다는 걸 기존 테스트로 이미 확인했으므로 재검증만.

## 다음 단계

승인되면 `writing-plans`로 구현 계획을 세운다. 4단계(35종 실측 xelatex 컴파일 테스트)는 3단계 이후 별도로 브레인스토밍한다.
