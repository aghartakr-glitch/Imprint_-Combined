# 서체 실측 컴파일 검증 설계 (4단계)

**날짜:** 2026-07-20
**범위:** `FONT_REGISTRY`에 등록된 35개 서체 각각으로 짧은 제목 하나가 들어간 표지를 생성해 실제 xelatex로 컴파일하고, 성공/실패와 글자 누락 여부를 자동으로 확인해 보고서 하나로 정리한다. AI 호출 없음(Anthropic API 크레딧 미사용) — 순수 로컬 xelatex 컴파일.

## 배경

1~3단계에서 서체 큐레이션, 역할별 렌더링 기계, AI 선택 로직을 만들었지만, 35개 서체 파일이 실제로 xelatex에서 깨짐 없이 컴파일되는지는 아직 실측하지 않았다. 폰트 파일이 정상적으로 로드돼도 특정 글리프(한글 또는 영문)가 없을 수 있고, 이는 파일명만 보고는 알 수 없다 — 반드시 실제 문장을 컴파일해 확인해야 한다(지시문 14장 "주의할 점" 1번).

## 검증 방식(합의된 범위)

- 서체당 **테스트 1개**(짧은 제목 하나) — 지시문의 7개 시나리오 전체 매트릭스(서체×7)는 이번 범위에서 제외, 필요시 이후 별도 확장.
- 제목 텍스트는 한글 서체는 한글 제목("기록되지 않은 도시"), 영문 서체는 영문 제목("The Unrecorded City")으로 — 각 서체의 스크립트에 맞는 실제 글리프를 실측한다.
- 검사 항목:
  1. **컴파일 성공 여부** — `xelatex` 종료 코드/PDF 생성 여부(`server/compile.mjs`의 기존 `compile()` 함수 재사용).
  2. **글자 누락 여부** — xelatex는 폰트에 없는 글리프를 만나면 로그에 `Missing character: There is no ... in font ...!` 형태의 경고를 남긴다. 컴파일 로그에서 이 패턴을 검색해 누락 여부를 판정한다.
- **AI 호출 없음** — 표지 레이아웃도 실제 LLM을 부르지 않고, 최소한의 고정 blocks[] 하나(제목 블록 하나만 있는 표지)를 코드로 직접 만들어 각 서체에 적용한다. 이러면 2~3단계 로직(role_font_overrides, enforceFontFamilyLimit 등)과 완전히 독립적으로 "이 서체 파일 자체가 실제로 인쇄되는가"만 순수하게 검증할 수 있다.

## 처리 흐름

새 스크립트 `scripts/verify-fonts.mjs` (Node, `node scripts/verify-fonts.mjs`로 직접 실행):

```
FONT_REGISTRY의 35개 항목을 순회
  각 항목마다:
    1. 최소 blocks[] 하나 구성 — title 역할 블록 1개, font_class는 그 서체의 script('kr'|'en')에
       맞춰 sans/serif 아무거나 기본값으로 두되, role_font_overrides.title에 이 서체 하나만 강제 지정
       (resolveBlocksLayout의 aiDesign.font_overrides.title = { [script]: font_id } 형태로 넘김)
    2. resolveBlocksLayout + buildRun으로 cover.tex/cover_style.sty 생성 (기존 generate.js 재사용)
    3. outputs/font_verify_<font_id>/ 폴더에 파일 기록
    4. server/compile.mjs의 compile()로 실제 xelatex 컴파일
    5. 컴파일 로그에서 "Missing character" 패턴 검색
    6. 결과 기록: { font_id, script, compile_ok, missing_glyphs: [...], log_tail }
전체 결과를 docs/font-verification-report.md에 표(성공/실패/글자 없음) + 요약으로 저장
```

## 실패 처리

- xelatex가 이 환경에 없으면(`hasXelatex()` false) 스크립트는 즉시 명확한 메시지와 함께 종료한다(현재 환경엔 설치돼 있음을 이미 확인했으나, 재실행 환경이 다를 수 있으므로 방어 코드는 유지).
- 개별 서체 컴파일이 실패해도 스크립트 전체는 멈추지 않고 다음 서체로 계속 진행한다(35개 중 일부 실패해도 나머지 결과는 봐야 하므로).

## 검증 범위 (4단계 한정)

- 이 스크립트 자체의 핵심 로직(최소 blocks 구성, 로그 파싱)은 소규모 단위 테스트로 검증한다 — 다만 실제 xelatex 호출 부분은 (a) 이 프로젝트 CI 환경에 xelatex가 없을 수 있고 (b) 35회 전체 컴파일은 느리므로, 자동 테스트 스위트(`npm test`)에는 포함하지 않는다. 대신 사람이 `node scripts/verify-fonts.mjs`를 직접 실행해 결과 보고서를 확인하는 방식으로 운용한다(다른 실측/생성 스크립트인 `scripts/generate.mjs`와 같은 성격).
- 로그 파싱 함수(`findMissingGlyphs(log)`처럼 순수 문자열 처리 부분)만 `npm test`에 포함되는 단위 테스트 대상으로 삼는다.

## 다음 단계

승인되면 `writing-plans`로 구현 계획을 세운다. 이 4단계가 끝나면 애초에 계획했던 4단계 전체(폰트 큐레이션 → 역할별 렌더링 → AI 선택 → 실측 검증)가 완료된다.
