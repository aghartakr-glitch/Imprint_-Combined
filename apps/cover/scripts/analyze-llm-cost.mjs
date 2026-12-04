#!/usr/bin/env node
import Anthropic from '@anthropic-ai/sdk'

// 각 LLM 호출별 토큰 사용량 측정

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

const testInfo = {
  title: '머무르지 않는 사람의 노래',
  subtitle: '시 모음집',
  author: '이 시인',
  publisher: '출판사',
  description: '한국 현대 시의 흐름을 담은 시 모음집입니다.',
  summary: '현대인의 삶과 감정을 섬세하게 담아낸 32편의 시를 수록했습니다.',
  intent: '조용하고 문학적인 분위기',
}

async function measureCall(name, fn) {
  console.log(`\n[${name}]`)
  const start = Date.now()
  try {
    const resp = await fn()
    const inputTokens = resp.usage.input_tokens
    const outputTokens = resp.usage.output_tokens
    const totalTokens = inputTokens + outputTokens

    // Anthropic 가격 (2024년 기준)
    // Claude 3.5 Sonnet: input $3/MTok, output $15/MTok
    // Claude 3.5 Haiku: input $0.80/MTok, output $4/MTok
    const sonnetInputCost = (inputTokens / 1000000) * 3
    const sonnetOutputCost = (outputTokens / 1000000) * 15
    const haikuInputCost = (inputTokens / 1000000) * 0.80
    const haikuOutputCost = (outputTokens / 1000000) * 4

    console.log(`  Input: ${inputTokens.toLocaleString()} tokens`)
    console.log(`  Output: ${outputTokens.toLocaleString()} tokens`)
    console.log(`  Total: ${totalTokens.toLocaleString()} tokens`)
    console.log(`  Sonnet cost: $${(sonnetInputCost + sonnetOutputCost).toFixed(5)}`)
    console.log(`  Haiku cost: $${(haikuInputCost + haikuOutputCost).toFixed(5)}`)
    console.log(`  Time: ${Date.now() - start}ms`)

    return { name, inputTokens, outputTokens, totalTokens, sonnetCost: sonnetInputCost + sonnetOutputCost, haikuCost: haikuInputCost + haikuOutputCost }
  } catch (e) {
    console.error(`  ERROR: ${e.message}`)
    return { name, error: e.message }
  }
}

const results = []

// 1. inferStyle (claude-sonnet-4-6, 300 tokens)
results.push(await measureCall('inferStyle (Sonnet, 300 tokens)', async () => {
  return await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 300,
    system: '책의 표지 스타일을 추론하는 편집 디자이너입니다.',
    messages: [{
      role: 'user',
      content: `제목: ${testInfo.title}\n부제: ${testInfo.subtitle}\n설명: ${testInfo.description}`,
    }],
  })
}))

// 2. selectCoverFonts (claude-haiku-4-5, 500 tokens)
results.push(await measureCall('selectCoverFonts (Haiku, 500 tokens)', async () => {
  return await client.messages.create({
    model: 'claude-haiku-4-5',
    max_tokens: 500,
    system: '표지 서체를 선택합니다.',
    messages: [{
      role: 'user',
      content: `제목: ${testInfo.title}\n저자: ${testInfo.author}`,
    }],
  })
}))

// 3. selectCoverColors (claude-haiku-4-5, 500 tokens)
results.push(await measureCall('selectCoverColors (Haiku, 500 tokens)', async () => {
  return await client.messages.create({
    model: 'claude-haiku-4-5',
    max_tokens: 500,
    system: '책 표지의 색상 분석을 합니다.',
    messages: [{
      role: 'user',
      content: `제목: ${testInfo.title}\n설명: ${testInfo.description}\n요약: ${testInfo.summary}`,
    }],
  })
}))

// 4. generateCoverDesignLite (claude-sonnet-4-6, 4000 tokens) - 간단한 버전
const designSystemLite = `당신은 텍스트 기반 표지 디자이너다. 사용자 의도를 먼저 읽고 blocks[] 배열로 표지를 설계하라.

blocks 규칙: 각 요소는 독립 블록. 최소 2개는 다른 column_start 사용.
content_source: title/subtitle/author/publisher/custom
font_size_pt: 7~300pt (제목 80pt, 저자 8pt 같은 대비 권장)
grid: width_mm×height_mm(148×210 기준), grid_columns(2~12), grid_rows(2~24)
column_start/span, row_start/span로 블록 위치 지정.
절대좌표: absolute_x_mm/y_mm (edge_clip=true 시 경계 무시)

제목이 길면 어절 단위로 쪼갠다. 불필요한 요소는 blocks에 넣지 마라. 사용자 의도 최우선.`

results.push(await measureCall('generateCoverDesignLite (Sonnet, 4000 tokens)', async () => {
  return await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 4000,
    system: designSystemLite,
    messages: [{
      role: 'user',
      content: `제목: ${testInfo.title}\n부제: ${testInfo.subtitle}\n저자: ${testInfo.author}\n원하는 분위기: ${testInfo.intent}`,
    }],
  })
}))

// 비용 합계
console.log('\n\n=== TOTAL COST ESTIMATE ===')
const totalSonnet = results.reduce((sum, r) => sum + (r.sonnetCost || 0), 0)
const totalHaiku = results.reduce((sum, r) => sum + (r.haikuCost || 0), 0)
const totalTokens = results.reduce((sum, r) => sum + (r.totalTokens || 0), 0)

console.log(`Total Tokens: ${totalTokens.toLocaleString()}`)
console.log(`Sonnet-only cost: $${totalSonnet.toFixed(5)}`)
console.log(`Haiku cost (as used): $${totalHaiku.toFixed(5)}`)

// 크레딧으로 환산 (1 크레딧 = $0.01)
console.log(`\nCost in credits (Sonnet): ${(totalSonnet / 0.01).toFixed(2)} credits`)
console.log(`Cost in credits (Haiku mix): ${(totalHaiku / 0.01).toFixed(2)} credits`)

// 각 호출의 비율
console.log('\n=== BREAKDOWN BY CALL ===')
results.forEach(r => {
  if (r.totalTokens) {
    const pct = ((r.totalTokens / totalTokens) * 100).toFixed(1)
    console.log(`${r.name}: ${r.totalTokens.toLocaleString()} tokens (${pct}%)`)
  }
})
