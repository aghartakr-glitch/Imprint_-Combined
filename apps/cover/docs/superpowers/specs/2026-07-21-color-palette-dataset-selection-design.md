# 색상 팔레트 데이터셋 기반 배색 선택 설계

**날짜:** 2026-07-21
**이 문서는 `2026-07-20-ai-color-selection-design.md`(AI가 hex를 자유롭게 만드는 방식)를 대체한다.** 사용자가 업로드한 `book_genre_ab_color_pairs.xlsx`(20개 장르 × 장르당 20개 배색 = 400개 A/B 배색 세트, 실제 데이터 확인 완료)를 진짜 데이터 소스로 쓴다 — AI는 더 이상 hex를 직접 만들지 않는다.

## 배경 및 실측 확인

`book_genre_ab_color_pairs.xlsx`를 직접 열어 구조를 확인했다. 시트 "AB 배색 400"에 다음 20개 열이 있다: 장르, 장르 내 번호, 세트명, 장르 분위기, 세트 분위기, A 컬러, A Pantone 참조, A HEX, A RGB, A 샘플, B 컬러, B Pantone 참조, B HEX, B RGB, B 샘플, 대비율, 가독성 판단, 배색 설명, 추천 용도, 주의/검증 메모. 장르는 정확히 20개(문학소설/로맨스/스릴러/미스터리/판타지/SF/역사소설/에세이/자기계발/비즈니스/인문교양/시집/아동/청소년/요리/여행/예술·디자인/공포/그래픽노블/철학·사상), 장르당 20개 세트 = 총 400행. 예: "문학소설 01 - 클래식 고대비" = A 북 아이보리 `#F4EFE4` / B 미드나이트 네이비 `#1F2A44`, 대비율 12.43.

## 처리 흐름 (기존 서체 선택과 같은 패턴: AI는 판단만, 코드는 결정)

```
buildAiDesign(info) [server/index.mjs]
  ...
  1. selectCoverColors(info, { titleFont }) [수정, llm.mjs]
     → { primary_genre, core_themes, core_emotions, desired_moods, avoid_moods, brightness_direction, reason }
     ※ AI는 hex를 절대 출력하지 않는다 — primary_genre도 실제 20개 장르 중 enum으로만 고른다.
  2. design.color_analysis = { primary_genre, core_themes, core_emotions, desired_moods, avoid_moods, brightness_direction }
  3. resolveBlocksLayout이 color_analysis를 읽어 pickBestColorSet()으로 실제 배색을 코드에서 결정
```

- 이전 설계처럼 서체 선택과 별개의 호출을 유지한다(스키마 작게, 실패 위험 낮게).
- `selectCoverColors`가 실패하면 `design.color_analysis`를 설정하지 않고 넘어간다 — `resolveBlocksLayout`이 흰/검정으로 안전하게 폴백(기존 원칙과 동일).

## 데이터 저장 방식

- `scripts/build-color-palette-data.mjs` — xlsx(zip) 내부 XML을 직접 파싱해 400행을 JSON으로 변환하는 1회성 스크립트(실측 확인에 이미 쓴 파서 재사용). `node scripts/build-color-palette-data.mjs <xlsx경로>`로 실행하면 `src/core/colorPaletteData.json`을 생성/갱신한다.
- `src/core/colorPaletteData.json` — 400개 객체 배열. 커밋 대상(런타임에 xlsx를 다시 읽지 않는다 — `FONT_REGISTRY`가 폰트 파일을 매번 디스크에서 파싱하지 않고 정적 등록해두는 것과 같은 이유).
- `src/core/colorPaletteRegistry.js` — `COLOR_PALETTE_DATA`, `GENRES`(20개 장르 목록, 데이터에서 도출), `getSetsForGenre(genre)`, `pickBestColorSet(genre, analysis)`를 내보낸다.

## AI 입력/출력 (기존보다 훨씬 작아짐 — hex 관련 필드 전부 제거)

```json
{
  "primary_genre": "문학소설",
  "core_themes": ["상실", "기억"],
  "core_emotions": ["멜랑콜리", "고요함"],
  "desired_moods": ["절제된", "차분한"],
  "avoid_moods": ["귀여운", "화려한"],
  "brightness_direction": "light | medium | dark",
  "reason": "2~3문장"
}
```
`primary_genre`는 데이터에 실제 있는 20개 장르 문자열만 enum으로 허용 — AI가 없는 장르를 지어낼 수 없다. 지시문 원안의 `secondary_genre`/`saturation_direction`/`temperature_direction`은 뺐다 — 코드의 점수 계산 로직이 실제로 쓰지 않는 필드를 AI에게 만들게 하지 않는다(쓰지 않을 출력을 요구하면 스키마만 커지고 실익이 없음). 장르 간 교차 배색(section 7의 "장르 내 재조합")은 이번 범위에서 제외(사용자 확인 완료) — 필요 시 이후 별도 확장.

## 코드에서 배색 결정 (`pickBestColorSet`, AI 아님)

1. `genre`(AI가 고른 `primary_genre`)에 해당하는 20개 세트를 가져온다. 장르가 목록에 없으면(AI가 이상한 값을 냈거나 `color_analysis` 자체가 없으면) 즉시 흰/검정 폴백.
2. 각 세트에 점수를 매긴다: `장르 분위기`+`세트 분위기`+`배색 설명` 텍스트를 토큰화해 `core_themes`/`core_emotions`/`desired_moods`와 겹치면 가점, `avoid_moods`와 겹치면 감점, 데이터의 `대비율`이 높을수록 소폭 가점(상한을 둬 대비율만으로 항상 1등이 되지 않게 함). 무작위 선택 없음 — 항상 최고 점수 세트 하나를 결정론적으로 고른다(동점이면 세트 번호가 빠른 쪽).
3. **배경/글자 역할 반전**: 기본은 A=배경/B=글자(데이터 설명문이 그렇게 서술돼 있음). `brightness_direction`이 `dark`인데 A가 B보다 밝으면, 더 어두운 쪽을 배경으로 반전한다(반대는 `light`일 때 더 밝은 쪽을 배경으로). `medium`이면 반전하지 않는다.
4. 결과: `{ genre, set_number, set_name, set_mood, background: {source_role, hex, color_name, pantone_reference}, text: {...}, contrast_ratio, readability }`. 대비율은 데이터에 이미 계산돼 있는 값을 그대로 신뢰한다(반전해도 두 색 자체는 안 바뀌므로 대비율은 동일).
5. 이 두 hex는 **항상 데이터셋에 실제로 존재하는 값**이다(A/B 원본 그대로 쓰거나 역할만 바꿈 — 새 hex를 만들지 않음). 별도의 "데이터에 있는 색인지 검증" 함수는 필요 없다 —애초에 데이터에서 값을 가져오므로 존재 여부가 자명하게 보장된다(설계상 불변식).

## `resolveBlocksLayout` 변경

`aiDesign.color_analysis`가 있고 `primary_genre`가 실제 20개 장르 중 하나면 `pickBestColorSet()`을 호출해 그 결과의 background/text hex를 `paper_color_hex`/`text_color_hex`로 쓴다. 없거나 장르가 인식되지 않으면 기존처럼 `#FFFFFF`/`#000000`. `author_color_hex`는 계속 `text_color_hex`와 동일(모든 텍스트 같은 글자색, 기존 원칙 유지).

## 이전 설계(2026-07-20)에서 남기는 것 / 버리는 것

- **남김:** `hexToRgb`/`relativeLuminance`/`contrastRatio`(순수 대비 계산 함수) — 배경/글자 역할 반전 판단(3항)에 그대로 재사용.
- **버림:** `ensureContrast`(글자색 밝기를 임의로 밀어 올리는 보정 함수) — 이번 설계에서는 색을 절대 새로 만들 수 없으므로(데이터셋에 없는 색 금지) 부적합. 이전 설계 문서 작성 후 실제 구현은 아직 없었으므로(사용자가 구현 직전 작업을 중단시킴) 되돌릴 코드는 없다 — 계획 문서만 이 문서로 대체한다.
- 기존에 커밋된 `tests/colorContrast.test.mjs`(ensureContrast 테스트)는 이번 구현 단계에서 `hexToRgb`/`relativeLuminance`/`contrastRatio`만 검증하도록 다시 작성한다.

## 검증 범위

- `pickBestColorSet()` 단위 테스트: 장르별 20개 중 분위기 겹침이 가장 큰 세트가 선택되는지, `avoid_moods` 겹침 시 감점되는지, `dark`/`light` 방향에 따라 배경/글자가 반전되는지, 인식 못 하는 장르는 null(→ 폴백)을 반환하는지.
- `resolveBlocksLayout`의 `color_analysis` 유무/장르 인식 여부에 따른 반영·폴백 테스트.
- `selectCoverColors`의 스키마 구조(순수 데이터, 실제 API 호출 없음) — `primary_genre` enum이 실제 20개 장르와 정확히 일치하는지.
- 데이터 변환 스크립트(`build-color-palette-data.mjs`)가 만든 `colorPaletteData.json`이 정확히 400개, 각 항목에 hex 2개·대비율·세트명이 있는지 확인하는 테스트.

## 다음 단계

승인되면 `writing-plans`로 구현 계획을 세운다.
