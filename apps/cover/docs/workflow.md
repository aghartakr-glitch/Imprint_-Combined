# Imprint(Cover) 워크플로

본문 생성기 **Imprint**의 자매 시스템. 텍스트 입력 → 표지 컨셉/스타일 추론 → `.sty` + `.tex` 생성 → % 기반 수정 실험 → 시트 기록.

```
표지 정보 입력 (제목/부제/저자/설명/요약/키워드)
        ↓
책 성격 입력 (자연어/카테고리: 책 종류·장르·판형 감각·분위기·제목 처리·레이아웃·밀도·참고 스타일)
        ↓
[resolveParams] — 자연어 → 내부 수치 파라미터 자동 산출 (결정론적 룰, src/core/)
        ↓
시스템 변환값 표시 (판형/여백/위치/크기/행간/자간/정렬/그리드) — 기본 화면은 읽기 전용
        ↓
[표지 생성]  — LLM으로 컨셉·스타일 가이드 보강   (※ 이번 단계 미구현)
        ↓
[스타일 코드 생성] — cover_style_template.sty 치환 → cover_style.sty
        ↓
[LaTeX 출력] — cover_template.tex 치환 → cover.tex (+ preview.pdf, 가능 시)
        ↓
outputs/run_YYYYMMDD_HHMMSS/ 에 저장
        ↓
[스프레드시트 기록] — Cover_Input / Style_Input / LLM_Output / Style_Output
        ↓
[% 기반 수정 실험] — 특정 파라미터를 %로 조정 → 새 run_id, parent_run_id로 연결
                     → Feedback_Percent 기록
```

## run 출력 폴더 구조

```
outputs/run_YYYYMMDD_HHMMSS/
├── cover.tex
├── cover_style.sty
├── cover_content.txt
├── input.json
├── output.json
├── preview.pdf        (가능하면)
└── experiment_log.md
```

## % 기반 수정 실험

- 수정 가능 항목: 제목/부제/저자 크기, 제목·부제 위치 x/y, 여백, 행간, 자간, 그리드 간격
- 기록: `original_value` / `percent_change` / `new_value` 모두 저장
- 예: `title_font_size` 48pt, `+10%` → 52.8pt
- 결과는 새 `run_id`로 저장하고 `parent_run_id`로 원본과 연결

## 입력의 두 층위 (시트 기록)

- **사용자 자연어 입력값** → `Cover_Input` 탭 (book_type, genre_nl, format_sense, density, moods, title_treatments, layout_directions, reference_style ...)
- **시스템 변환값(수치)** → `Style_Input` 탭 (page_size, width/height_mm, margin_*, 위치, 크기, 행간, 자간 ...)
- 두 층위를 모두 남겨 "자연어 의도 ↔ 산출 수치"의 관계를 실험 데이터로 추적한다.

## 백엔드 (server/) — 비밀값/도구가 필요한 3개 기능을 한 서버로

- `npm run server` (기본 포트 8787). Vite dev 가 `/api`·`/outputs` 를 프록시.
- 자격증명/도구가 없으면 각 라우트가 `ok:false` + 안내로 응답(앱은 alert로 표시).
- 라우트: `GET /api/status`, `POST /api/generate|llm|compile|record|feedback`, `GET /outputs/...`(PDF 서빙)
- LLM: Anthropic 공식 SDK, 모델 `claude-opus-4-8`, 구조화 출력(JSON schema). 키는 `.env.local`.

## 구현 상태 (0.4.0)

| 기능 | 상태 |
|------|------|
| 인터페이스(React+Vite, Imprint 미러링) | 완료 |
| 자연어 입력 → 수치 변환 레이어 (`src/core/`) | 완료 |
| 직접 수치 입력 숨김 + 고급 수정 모드 분리 | 완료 |
| % 기반 수정 + 기본 자연어 nudge | 완료 |
| **.sty/.tex 치환 생성 + outputs/run_*/** | 완료 (브라우저 다운로드 + CLI) |
| **PDF 컴파일 (XeLaTeX)** | 완료 (서버, 서체 없으면 기본 서체로 graceful) |
| **LLM 컨셉/스타일 보강** | 완료 (ANTHROPIC_API_KEY 필요) |
| **스프레드시트 실연동** (두 층위 기록) | 완료 (서비스 계정 JSON 필요) |
| 시트 탭 셋팅 스크립트 | 완료 |
| 테스트 | 16개 통과 (resolveParams 8 + generate 4 + sheetRows 4) |
