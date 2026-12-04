# 역할별 서체 렌더링 구조 설계 (2단계)

**날짜:** 2026-07-20
**범위:** `blocks[]` 기반 표지 생성 경로에서, title/subtitle/author/publisher 4개 역할에 각각 다른 서체를 지정해 실제로 렌더링되게 만든다. (전체 표지가 sans/serif 대분류 하나로만 정해지던 기존 방식을 대체)

## 배경

1단계(폰트 큐레이션 & 레지스트리, `docs/superpowers/specs/2026-07-20-font-curation-registry-design.md`)에서 35개 서체를 메타데이터와 함께 `FONT_REGISTRY`에 등록했다. 하지만 그 서체들을 실제로 표지에 적용하는 경로가 아직 없다 — 현재 `resolveBlocksLayout`/`generate.js`는 표지 전체에 `font_class`(sans 또는 serif) 하나만 적용하고, `block_font_override`가 있어도 그 클래스(sans 또는 serif) 전체 단위로만 바뀐다(제목만 바뀌는 게 아니라 그 클래스에 속한 모든 블록이 같이 바뀜).

이 설계는 역할(title/subtitle/author/publisher) 단위로 독립적인 서체 지정이 실제로 렌더링에 반영되게 하는 "기계"를 만든다. AI가 이 값을 자동으로 고르는 로직(3단계)은 이후 별도로 설계한다 — 이번 단계는 값이 주어졌을 때 올바르게 렌더링되는지만 다룬다.

## 범위

- **적용 경로:** `blocks[]` 경로만(`resolveBlocksLayout` in `resolveParams.js`, `buildOneBlockLatex`/`blockFontTokens` in `generate.js`). 슬롯형(`resolveParamsFromIntent`)은 legacy 폴백이라 손대지 않는다.
- **지원 역할:** `title`, `subtitle`, `author`, `publisher` 4개만. `keywords`/`summary`/`custom` 등 그 외 역할은 기존 `font_class` 그대로 사용.
- **이번 단계에 포함하지 않는 것:**
  - AI가 `font_overrides` 값을 직접 고르는 로직 (3단계)
  - 패밀리 수 2개 이하 코드 강제 검증 (3단계 — AI가 실제로 값을 넣기 시작해야 위반 위험이 생기므로 그 시점에 검증)

## 입력 형식

```js
aiDesign.font_overrides = {
  title:     { kr: 'nanum_myeongjo', en: 'garamond' },
  subtitle:  { kr: 'kr_sans',        en: 'helvetica_neue' },
  author:    { kr: 'kr_sans',        en: 'helvetica_neue' },
  publisher: { kr: 'kr_sans',        en: 'helvetica_neue' },
}
```

- 4개 키 모두 선택적(optional) — 없는 역할은 기존 `font_class` 그대로 렌더링.
- 각 값(`kr`/`en`)은 `FONT_REGISTRY`에 등록된 `font_id` 문자열.

## 처리 흐름

1. **`resolveBlocksLayout`(resolveParams.js)**: `aiDesign.font_overrides`를 받아, 각 역할별로 `FONT_REGISTRY[font_id]`를 조회한다.
   - `font_id`가 레지스트리에 없으면 → 해당 역할의 override를 무시하고 기본 `font_class`로 폴백(경고 로그 없이 조용히 무시 — LLM이 존재하지 않는 이름을 만들어낼 경우를 대비한 안전장치).
   - `FONT_REGISTRY[font_id].files.regular`가 가리키는 파일이 실제로 없는 극단적 상황은 1단계 테스트가 이미 걸러내므로 여기서는 재검사하지 않는다.
   - 결과를 `params.role_font_overrides = { title: {...}, subtitle: {...}, author: {...}, publisher: {...} }` (역할별로 실제 파일 정보 + bold 유무)로 변환해 반환값에 포함시킨다. override가 없는 역할은 키 자체를 생략한다(존재 여부로 오버라이드 유무 판별).

2. **`generate.js`**:
   - 새 함수 `roleFontTokens(params, role)` — `role_font_overrides[role]`가 있으면 그 폰트 파일로, 없으면 기존 `blockFontTokens`가 쓰는 `BLOCK_SANS_*`/`BLOCK_SERIF_*` 토큰과 동일한 이름 패턴으로 `TITLE_OVERRIDE_*`/`SUBTITLE_OVERRIDE_*`/`AUTHOR_OVERRIDE_*`/`PUBLISHER_OVERRIDE_*` 토큰을 만든다.
   - override가 없는 역할도 토큰 자체는 항상 채운다(기본 `BLOCK_SANS_FONT_FILE_KR` 값으로) — `.sty`의 매크로 정의가 항상 유효해야 컴파일이 깨지지 않는다(1단계 설계 문서의 "안 쓰이는 값이라도 기본값을 둔다" 원칙과 동일).
   - `buildOneBlockLatex`: `b.role`이 title/subtitle/author/publisher 중 하나이고 해당 역할에 override가 있으면 `\{Role}OverrideFontSet`을 쓰고, 없으면 기존 `BlockSansFontSet`/`BlockSerifFontSet`을 그대로 쓴다.
   - **Bold 안전장치**: override된 폰트의 `files.bold`가 `null`(1단계 레지스트리에 이미 이런 폰트들이 있음 — Song Myung, Gugi 등)이면, 그 역할 블록에 `bold: true`가 와도 `\bfseries`를 걸지 않는다(지시문 6장 "존재하지 않는 굵기를 LaTeX가 인위적으로 합성하지 않는다" 규칙).

3. **`cover_style_template.sty`**: 4개 역할용 폰트 패밀리 매크로(`\TitleOverrideFontSet` 등)를 항상 선언한다(오버라이드 여부와 무관하게). 기존 `\BlockSansFontSet`/`\BlockSerifFontSet` 선언 방식과 동일한 패턴(`\newfontfamily`+`\newCJKfontfamily`+`\newcommand`)을 4세트 추가한다.

## 검증 범위 (2단계 한정)

- `resolveBlocksLayout`이 `font_overrides`를 올바르게 `role_font_overrides`로 변환하는지 단위 테스트.
- 존재하지 않는 `font_id`가 들어왔을 때 해당 역할이 조용히 기본값으로 폴백하는지 테스트.
- `files.bold === null`인 폰트가 override됐을 때 `bold: true` 요청에도 `\bfseries`가 안 걸리는지 테스트.
- 실제 xelatex 컴파일 검증은 4단계 몫(이번 단계는 로직/토큰 생성만 확인).

## 다음 단계

이 설계가 승인되면 `writing-plans`로 넘어가 구현 계획을 세운다. 3단계(AI가 `font_overrides` 값을 직접 고르는 로직 + 패밀리 수 검증)와 4단계(실측 컴파일 테스트)는 이후 각각 별도로 브레인스토밍한다.
