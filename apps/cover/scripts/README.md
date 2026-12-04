# scripts/setup-sheets.mjs — 시트 탭 셋팅

대상 Google 시트에 `docs/sheet-schema.json` 의 8개 탭(README / Experiment_Log / Cover_Input /
Style_Input / LLM_Output / Style_Output / Feedback_Percent / Final_Output)을 만들고
각 탭 1행에 헤더를 채운 뒤 1행을 고정한다. **기존 탭/데이터는 변경하지 않는다.**

## 준비

1. 의존성 설치
   ```
   npm install
   ```
2. GCP 서비스 계정 준비
   - [console.cloud.google.com](https://console.cloud.google.com) → 프로젝트 → **Google Sheets API** 사용 설정
   - 서비스 계정 생성 → 키(JSON) 생성/다운로드
   - 다운로드한 JSON을 `secrets/service-account.json` 으로 저장 (이미 .gitignore 처리됨)
3. 시트 공유
   - 서비스 계정 JSON의 `client_email` 값을 복사
   - 대상 시트 → 공유 → 그 이메일을 **편집자**로 추가
4. 환경변수
   ```
   cp .env.example .env.local
   # GOOGLE_SHEET_ID, GOOGLE_SERVICE_ACCOUNT_JSON 확인
   ```

## 실행

```
npm run setup-sheets -- --dry-run   # 계획만 출력 (시트 변경 없음)
npm run setup-sheets                 # 실제 적용
```
