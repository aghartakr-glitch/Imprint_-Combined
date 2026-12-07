// 요청 하나가 쓰는 타이포 프로필을 비동기 흐름 전체에 걸쳐 보관한다 (Node 전용).
// 동시에 여러 요청이 와도 서로의 프로필이 섞이지 않도록 AsyncLocalStorage 를 쓴다.
import { AsyncLocalStorage } from 'node:async_hooks'

const als = new AsyncLocalStorage()

export function runWithTypography(profile, fn) {
  return als.run(profile, fn)
}

/** 지금 요청의 프로필. 설정된 게 없으면 undefined (호출한 쪽이 기본값으로 대체한다). */
export function activeTypography() {
  return als.getStore()
}
