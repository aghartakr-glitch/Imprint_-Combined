# 작업 로그

## 2026-06-22 — 초기 스캐폴딩

- **생성 경로**: `C:\Users\mjungpk\Desktop\Imprint(Cover)`
- **참고(읽기 전용)**: `C:\Users\mjungpk\Desktop\Imprint` (본문 생성기, React+Vite)
- **안전 확인**:
  - 작업 시작 시 `Imprint(Cover)` 미존재 확인 후 생성
  - 기존 `Imprint` 스냅샷(시작): 파일 700개(node_modules 제외), 최종 수정 `2026-06-20 17:53:06`
  - 기존 `Imprint`는 읽기만 함 (이동/삭제/덮어쓰기 없음)
- **결정 사항** (사용자 확인):
  1. 아키텍처: 기존 Imprint 미러링 (React + Vite, 단일 App.jsx, 인라인 테마 T)
  2. 시트 연동: 서비스 계정 API 방식 (`googleapis`)
  3. 탭 생성: 이번 세션에 실제 시트에 생성 — 단, **자격증명 부재로 보류** (스크립트/스키마는 완성)
- **블로커**: 이 PC에 서비스 계정 JSON 자격증명 없음 → 실제 탭 생성 불가. `secrets/service-account.json` 제공 + 시트 공유 후 `npm run setup-sheets` 한 번으로 적용 가능.

## 2026-06-22 — v0.2.0 자연어 입력 구조로 전환

- **방향 전환**: InDesign식 직접 수치 입력 → 자연어/카테고리 입력 + 시스템이 내부에서 수치 산출.
- **추가**: `src/core/mappings.js`(옵션·매핑 테이블), `src/core/resolveParams.js`(결정론적 변환 함수). LLM 추론은 이후 단계.
- **App.jsx 재작성**: 기본 화면=자연어 입력(책 종류/장르/판형 감각/분위기/제목 처리/레이아웃/밀도/참고 스타일), 우측=시스템 변환값(읽기 전용), 수치 직접 편집·% 수정은 "고급 수정 모드"로 분리, 기본 자연어 nudge 버튼 추가.
- **시트 스키마**: `Cover_Input`에 자연어 입력 컬럼 추가, `Style_Input`은 시스템 변환 수치(두 층위 모두 기록).
- **검증**: `node tests/resolveParams.test.mjs` 8개 통과, `npm run build` 성공(18 모듈), dev 렌더링 콘솔 에러 0.
- **기존 Imprint**: 변경 없음(700파일, 2026-06-20 17:53:06 유지).

## 2026-06-22 — v0.4.0 백엔드(시트/LLM/PDF) 추가

- **방향**: 남은 3개 기능(스프레드시트 실연동·PDF 컴파일·LLM 보강)이 모두 서버측 비밀값/도구가 필요 → 얇은 Node 백엔드 하나(`server/index.mjs`, 내장 http)로 통합. 자격증명/도구 없으면 graceful 안내.
- **추가 파일**: `server/{index,env,sheets,llm,compile}.mjs`, `src/core/sheetRows.js`(순수 행 빌더), `tests/sheetRows.test.mjs`, `config/sample_input.json`.
- **LLM**: Anthropic 공식 SDK(`@anthropic-ai/sdk`), 모델 `claude-opus-4-8`, 구조화 출력(JSON schema)로 컨셉/요약/근거/스타일 가이드 보강. `claude-api` 스킬 참고.
- **시트**: setup-sheets 와 동일 서비스계정 인증 재사용, Cover_Input/Style_Input/Style_Output/Experiment_Log/LLM_Output append + Feedback_Percent.
- **PDF**: xelatex 자식프로세스. 버그 발견·수정 — `.tex` 의 `\usepackage{cover-style}`(하이픈)가 산출물 `cover_style.sty`(언더스코어)를 못 찾음 → 컴파일 시 하이픈 별칭 생성. 서체 미설치 시 `\IfFontExistsTF` 로 기본 서체 fallback(항상 PDF 생성).
- **App.jsx**: 헤더에 백엔드 가용성 배지(시트/LLM/TeX), 액션바에 PDF 생성·스프레드시트 기록 연결, 책 성격 탭에 "AI로 컨셉/스타일 보강" 버튼+결과 패널. Vite 프록시 `/api`·`/outputs` → 8787.
- **검증**: 테스트 16개 통과. 빌드 성공. 백엔드 기동 후 브라우저에서 status/generate/compile 라운드트립 확인(PDF 1페이지 생성·application/pdf 서빙). LLM/시트는 자격증명 없어 `ok:false` 안내 정상.
- **이 PC 상태**: TeX Live 2026 설치됨(PDF 동작). ANTHROPIC_API_KEY·서비스계정 JSON 없음 → 해당 기능은 키 추가 시 동작.
- **기존 Imprint**: 변경 없음.

## 2026-06-22 — v0.5.0 실제 PDF 렌더 + 인앱 미리보기

- **목표**: 이 도구의 핵심인 "실제 표지"를 눈으로 확인 + 이 Claude/앱 안에서 미리보기.
- **한글 폰트 디버깅(3단계)**: ① 매핑이 `Noto Serif CJK KR`/`Pretendard`라 미설치 → 시스템 서체로 교체. ② `\IfFontExistsTF{ 이름 }` 의 앞뒤 공백이 룩업 실패 유발 → 공백 제거(`{{{FONT_FAMILY}}}`). ③ `Noto Serif/Sans KR` 은 가변폰트(-VF.ttf)라 `xdvipdfmx:fatal: Invalid font` → 정적 서체로 변경: serif=`Batang`(바탕), sans=`Malgun Gothic`(맑은 고딕). 결과: 한글 표지 PDF 정상 생성(missing char 0, fallback 0).
- **정렬 LaTeX 연동**: text_align 이 .tex 에 반영 안 되던 갭 수정 — `ALIGN_CMD`(center→\centering 등) 토큰 + `\CoverAlign` 매크로. "중앙 정렬" 표지가 실제로 가운데 정렬됨.
- **인앱 PDF 미리보기**: `compilePdf` 가 새 탭 대신 가운데 패널에 `<embed>` 로 PDF 표시(닫기→CSS 미리보기 복귀, 새 탭 링크). 브라우저 검증: 버튼→컴파일→embed 등장, 콘솔 에러 0.
- **% 피드백 시트 연동**: `applyChanges` 가 `/api/feedback`(Feedback_Percent)로 기록(서버/자격증명 없으면 조용히 무시).
- **통합 실행**: `npm run dev:all`(scripts/dev.mjs) — 백엔드+프론트 동시(새 의존성 없음).
- **검증**: 테스트 16개 통과, 빌드 성공. 에세이(Batang/중앙)·데이터리포트(Malgun/좌측·B5) 2종 실제 PDF 렌더링 확인(PNG로 시각 확인).
- **남은 것**: LLM·시트 실키 검증(ANTHROPIC_API_KEY/서비스계정 JSON 필요 — 코드는 완비, 키만 넣으면 동작).
- **기존 Imprint**: 변경 없음.

## 2026-06-22 — v0.5.1 입력 UI 정리 (사용자 피드백)

- **칩 → 드롭다운**: 표지 분위기·제목 처리·레이아웃을 복수 칩 → 단일 드롭다운으로(옵션이 너무 많아 압도적이라는 피드백). 책 종류·판형·밀도 포함 모든 카테고리에 **"기타(직접 입력)" 선택 시 자연어 입력칸** 노출(`Picker` 컴포넌트).
- **자유 입력 해석 연결**: genre_nl + 참고 스타일 + 모든 기타 텍스트를 resolveParams 가 키워드로 해석(분위기/서체 보정). 비표준 "기타: ..." 값은 무시하고 책 종류 기본값으로 graceful fallback.
- **고급 수정 % 드롭다운 한글화**: `title_font_size` 같은 영문 → "제목 크기" 등 PARAM_LABELS 한글 라벨(초보자 이해).
- nl 상태를 단일값+기타 구조로 재편, `normNl` 로 변환기/기록/백엔드에 정규화 전달.
- 검증: 테스트 16개 통과, 빌드 성공, dev에서 드롭다운·기타칸·한글 % 확인, 콘솔 에러 0.
- **시트**: 여전히 비어 있음 — 이 PC에 Google 서비스계정/ADC 없음(확인). 채우려면 service-account.json + 시트 편집자 공유 + GOOGLE_SHEET_ID 필요.
