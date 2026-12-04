// Test generateCoverDesignLite with actual pyramid intent
import { readFileSync } from 'fs'

const env = readFileSync('.env.local', 'utf8')
process.env.ANTHROPIC_API_KEY = env.match(/ANTHROPIC_API_KEY=(.+)/)?.[1]?.trim()
process.env.ANTHROPIC_MODEL = 'claude-sonnet-4-6'

const { generateCoverDesignLite } = await import('./server/llm.mjs')

const info = {
  title: '[ROUTE-3AM]',
  subtitle: '새벽 세 시의 경로',
  author: '박민정',
  publisher: 'UNIST Press',
  intent: '고요하고 차가운 밤의 무드. 중앙의 가상 수직 축을 기준으로 좌측은 우측 정렬, 우측은 좌측 정렬되어 피라미드 형태로 화면을 가득 채우는 데칼코마니 무드.',
  reference_style: '중앙 축 고정형 데칼코마니 시스템. 기호와 타임스탬프 숫자를 조밀하게 배치, 피라미드 대칭 구조.',
}

console.log('Calling generateCoverDesignLite...')
try {
  const design = await generateCoverDesignLite({ info, referenceText: '' })
  console.log('blocks count:', design?.blocks?.length ?? 'undefined')
  console.log('composition_type:', design?.composition_type)
  if (design?.blocks?.length > 0) {
    console.log('BLOCKS OK - first 2:', JSON.stringify(design.blocks.slice(0, 2), null, 2))
  } else {
    console.log('FULL RESULT:', JSON.stringify(design, null, 2).slice(0, 500))
  }
} catch (e) {
  console.error('Error:', e.message)
}
