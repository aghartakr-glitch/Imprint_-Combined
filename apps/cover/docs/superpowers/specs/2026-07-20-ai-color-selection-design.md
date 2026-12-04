# AI 배경색·글자색 선택 설계

**날짜:** 2026-07-20
**범위:** 표지 레이아웃/서체가 이미 정해진 뒤, 별도의 3차 LLM 호출로 배경색 1개 + 글자색 1개를 AI가 고르게 한다. 코드가 명도 대비를 검사해 부족하면 같은 색조를 유지한 채 밝기만 조정해 구제한다. 표지 전체에 이미 존재하는 "배경색/글자색 각 1개, 전역 1회 적용" LaTeX 장치를 그대로 재사용한다.

## 배경

이 프로젝트는 2026-07-02에 "색상 기능 제거 — 항상 흰 배경/검정 글자만 쓴다"는 사용자 요청으로 색상 선택 기능을 의도적으로 꺼둔 이력이 있다(`src/core/resolveParams.js`의 `paper_color_hex`/`text_color_hex` 하드코딩 주석). 이번 요청은 그 결정을 **의도적으로 되돌려**, 책 내용 분석 기반으로 AI가 색을 고르는 기능을 다시 켠다(사용자 확인 완료).

조사 결과, `templates/cover_style_template.sty`에는 이미 배경색/글자색을 표지 전체에 한 번만 선언해 적용하는 장치(`\definecolor{CoverPaper}`, `\definecolor{CoverText}`, `\pagecolor`, `\color`)가 완전히 남아있었다 — 2026-07-02 제거 당시 LaTeX 쪽 장치는 안 지우고 `resolveParams.js`가 넘기는 hex 값만 하드코딩했었다. 따라서 이번 작업은 지시문이 우려한 것보다 훨씬 작다: **LaTeX 재구조화가 필요 없고**, `resolveBlocksLayout`이 하드코딩된 두 값 대신 AI가 고른 값(+ 대비 보정)을 넘기게만 하면 된다.

## 처리 흐름

```
buildAiDesign(info) [server/index.mjs]
  1. generateCoverDesignLite(...) → design(blocks[] 등 레이아웃)       ※ 기존 그대로
  2. selectCoverFonts(info) → font_overrides                          ※ 3단계에서 이미 구현
  3. selectCoverColors(info, { titleFont }) [신규, llm.mjs]
     → { content_analysis, background_hex, text_hex, reason }
  4. design.color_selection = { background_hex, text_hex }
  5. resolveBlocksLayout이 color_selection을 읽어 ensureContrast()로 검증/보정 후
     paper_color_hex/text_color_hex/author_color_hex로 반영
```

- `selectCoverColors`는 `selectCoverFonts`와 별도의 3차 호출이다(질문이 작아야 실패 위험이 낮다는, 서체 선택 때 이미 검증된 원칙을 그대로 따름).
- 실패(API 에러, 파싱 실패 등)해도 표지 생성 전체를 막지 않는다 — `design.color_selection`을 비운 채 진행하면 `resolveBlocksLayout`이 기존처럼 `#FFFFFF`/`#000000`로 안전하게 폴백한다(2026-07-02 이전 동작과 동일한 안전망).
- 모델은 서체 선택과 같은 저렴한 모델(`claude-haiku-4-5`)을 쓴다.

## AI 입력/출력

**입력:** 제목/부제/저자/출판사, 책 설명/요약(가능한 것), 장르, 원하는 분위기, 피할 것, 참고 스타일, 그리고 직전에 고른 제목용 서체의 `classification`/`mood`(`FONT_REGISTRY`에서 조회 — 지시문 6장의 "서체 성격과 색의 관계" 반영).

**출력 스키마(단순화):**
```json
{
  "content_analysis": {
    "core_themes": ["memory", "absence"],
    "core_emotions": ["melancholy", "quiet"],
    "color_temperature": "warm | cool | neutral",
    "brightness_direction": "light | medium | dark"
  },
  "background_hex": "#1C1C1E",
  "text_hex": "#F2EFE9",
  "reason": "2~3문장"
}
```
지시문 원안의 `rgb`/`cmyk` 중복 표현과 별도 `validation` 객체는 스키마에서 뺐다 — hex 하나면 렌더링에 충분하고(RGB/CMYK는 hex에서 항상 유도 가능, AI에게 셋 다 고르게 하면 서로 어긋날 위험만 생김), 대비 검사는 AI 자기 신고가 아니라 코드가 직접 계산해야 신뢰할 수 있다(서체 패밀리 수 제한을 AI 자기 신고 대신 코드로 강제한 것과 같은 이유).

`background_hex`/`text_hex`는 `^#[0-9A-Fa-f]{6}$` 형식만 허용 — 형식이 어긋나면 `resolveBlocksLayout`이 조용히 무시하고 기본값(`#FFFFFF`/`#000000`)으로 폴백한다.

## 명도 대비 검증 + 보정 (코드, AI 아님)

- WCAG 상대 휘도 공식으로 대비비를 계산한다. 기준은 4.5:1(작은 글자에도 안전한 기준을 표지 전체 텍스트에 동일 적용 — 지시문 8장 "작은 정보까지 다 읽혀야 함"과 일치).
- 대비비가 4.5 미만이면: **배경색은 그대로 두고, 글자색만** HSL의 밝기(L)를 5%씩 단계적으로 밀어 올리거나 내린다(방향은 글자색이 배경보다 어두우면 더 어둡게, 밝으면 더 밝게 — 배경과의 거리를 벌리는 쪽). 대비비가 4.5 이상이 되거나 밝기가 0%/100%에 닿으면 멈춘다. 색조(hue)와 채도(saturation)는 유지 — "같은 색을 조금 더 밝게/어둡게 조정해서 살린다"는 방향과 일치.
- 이 로직은 순수 함수(`ensureContrast(backgroundHex, textHex)`)로 만들어 AI 호출 없이 단위 테스트한다.

## 서버 연동

`server/index.mjs`의 `buildAiDesign`에서, `selectCoverFonts` 호출 직후(성공 여부와 무관하게 — 폰트 선택이 실패해도 색은 시도) `selectCoverColors`를 호출한다. `capabilities().llm`이 false거나 mock 모드면 건너뛴다(레이아웃/서체와 동일 조건). 실패 시 경고 로그만 남기고 `design.color_selection`을 설정하지 않는다.

## `resolveBlocksLayout` 변경

현재:
```js
const paper_color_hex = '#FFFFFF'
const text_color_hex = '#000000'
const author_color_hex = '#000000'
```
변경 후: `aiDesign.color_selection`이 있고 두 hex가 형식에 맞으면 `ensureContrast()`를 거친 값을 쓰고, 없거나 형식이 틀리면 기존 하드코딩 값(`#FFFFFF`/`#000000`)으로 폴백한다. `author_color_hex`는 지시문의 "모든 텍스트가 동일한 글자색" 원칙에 따라 `text_color_hex`와 항상 같은 값을 쓴다(별도 저자 색 개념 제거).

## 검증 범위

- `ensureContrast()` 단위 테스트: 대비 충분한 경우 안 건드림, 부족한 경우 보정 방향/색조 유지 확인, 극단(0%/100%)에서 멈추는지.
- `resolveBlocksLayout`이 `color_selection` 유무/형식에 따라 올바르게 반영·폴백하는지.
- `selectCoverColors`의 스키마 구조(순수 데이터 검증, 실제 API 호출 없이).
- 실제 xelatex 컴파일로 색이 진짜 반영되는지는 사람이 직접 표지 하나 생성해 눈으로 확인(이미 있는 LaTeX 장치를 재사용하므로 새 컴파일 경로 검증은 불필요 — 폰트 4단계처럼 별도 대규모 실측은 이번 범위 밖).

## 다음 단계

승인되면 `writing-plans`로 구현 계획을 세운다.
