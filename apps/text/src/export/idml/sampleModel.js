// 검증과 수동 확인에 쓰는 작은 샘플 문서 모델입니다.
// 값은 임의로 정한 예시이며, 실제 Imprint 설정(.sty)에서 가져온 값이 아닙니다.

import { MODEL_SCHEMA_VERSION } from './docModel.js'

export function sampleModel() {
  return {
    schemaVersion: MODEL_SCHEMA_VERSION,
    page: {
      widthPt: 431,
      heightPt: 638,
      marginsPt: { top: 50, bottom: 60, inside: 45, outside: 40 },
      columns: { count: 1, gutterPt: 12 },
    },
    colors: {
      Accent: [0, 70, 100, 0],
    },
    styles: {
      paragraph: {
        Heading: {
          fontFamily: 'Pretendard',
          fontStyle: 'Bold',
          sizePt: 18,
          leadingPt: 24,
          spaceBeforePt: 12,
          spaceAfterPt: 8,
          justification: 'left',
          color: 'Accent',
        },
        Body: {
          fontFamily: 'Pretendard',
          fontStyle: 'Regular',
          sizePt: 10,
          leadingPt: 16,
          spaceBeforePt: 0,
          spaceAfterPt: 4,
          justification: 'justify',
          color: 'Black',
        },
      },
      character: {
        Emphasis: { fontStyle: 'Bold' },
      },
    },
    blocks: [
      {
        type: 'paragraph',
        style: 'Heading',
        runs: [{ text: '샘플 제목 — IDML 기반 확인' }],
      },
      {
        type: 'paragraph',
        style: 'Body',
        runs: [
          { text: '이 문단은 단락 스타일 Body를 씁니다. ' },
          { text: '굵은 글자', characterStyle: 'Emphasis' },
          { text: '와 "따옴표", 그리고 & < > 같은 문자도 이스케이프되어야 합니다.' },
        ],
      },
      {
        type: 'paragraph',
        style: 'Body',
        runs: [{ text: '두 번째 본문 문단입니다. 줄바꿈은 블록 단위로 나눕니다.' }],
      },
    ],
  }
}
