import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// dev 프록시: /api 와 /outputs 요청을 얇은 Node 백엔드(server/index.mjs)로 넘긴다.
// 백엔드가 비밀값(서비스 계정/Claude API 키)과 xelatex 실행을 담당한다.
// 백엔드를 띄우려면 별도 터미널에서 `npm run server` (기본 포트 8787).
const BACKEND = `http://localhost:${process.env.SERVER_PORT || 8787}`
export default defineConfig({
  plugins: [react()],
  server: {
    // 하네스가 PORT 환경변수로 포트를 할당하면 그걸 우선 쓴다(autoPort). 없으면 로컬
    // 개발 시 기본값 5174(본문 Imprint의 5173과 동시에 띄울 수 있도록 별도 포트).
    port: Number(process.env.PORT) || 5174,
    proxy: {
      // Sonnet 호출(레퍼런스 매칭 포함) + xelatex 컴파일이 60초를 넘길 수 있어, 예전
      // 60초 타임아웃에서는 백엔드가 정상 완료해도 프록시가 먼저 연결을 끊어 브라우저가
      // 응답을 영영 못 받고 무한 로딩처럼 보였다(실측: 백엔드는 파일까지 다 썼는데
      // 프론트는 busy 상태에서 멈춤). 3분으로 넉넉히 늘린다.
      '/api': { target: BACKEND, changeOrigin: true, timeout: 180000, proxyTimeout: 180000 },
      '/outputs': { target: BACKEND, changeOrigin: true },
      '/reference': { target: BACKEND, changeOrigin: true },
    },
  },
})
