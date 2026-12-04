# Imprint (Combined)

오프닝 화면 → 클릭 → 세 가지 버전 선택.

| # | 버전 | 폴더 | 프론트 | 백엔드 |
|---|------|------|--------|--------|
| 01 | 커버 | `apps/cover` | 5274 | 8887 |
| 02 | 텍스트 | `apps/text` | 5273 | 8889 |
| 03 | 텍스트 + 이미지 | `apps/image-text` | 5275 | 8888 |

랜딩(오프닝/선택)은 루트 `index.html` (포트 5170).

## 실행

```powershell
npm run install:all   # 최초 1회
npm run dev           # 랜딩 + 3개 앱 전부 실행 → http://localhost:5170
```

일부만: `node scripts/dev.mjs landing cover`

## 환경변수

각 앱의 `.env.example`을 복사해 `apps/<앱>/.env.local`(텍스트는 `.env`)을 만드세요. 키/비밀값은 커밋되지 않습니다.

## 배포 시

랜딩은 `window.IMPRINT_URLS = { cover, text, imageText }`로 각 앱 URL을 덮어쓸 수 있습니다.

> `apps/cover`의 폰트(`Fonts`, `assets/fonts`)가 약 1.5GB입니다. 저장소가 무거우면 Git LFS 사용을 검토하세요.
