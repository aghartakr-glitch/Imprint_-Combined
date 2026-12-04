#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const fontsData = JSON.parse(readFileSync('outputs/_font_extract/fonts.json', 'utf8'))

// 폰트 이름을 snake_case font_id로 변환
function nameToId(name) {
  return name
    .toLowerCase()
    .replace(/[&™®]/g, '')
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_]/g, '')
    .substring(0, 50)
}

// description과 type에서 mood 추출
function extractMoods(type, description) {
  const moodMap = {
    '현대적': ['contemporary', 'modern'],
    '기계적': ['mechanical', 'systematic'],
    '고전적': ['classic', 'traditional'],
    '부드러운': ['gentle', 'soft'],
    '세련': ['refined', 'elegant'],
    '권위': ['authoritative'],
    '강한': ['strong', 'bold'],
    '실험': ['experimental', 'artistic'],
    '디스플레이': ['display', 'headline'],
    '본문': ['readable', 'text'],
    '중립적': ['neutral'],
    '수직': ['vertical'],
    '조용한': ['quiet', 'subdued'],
    '무게감': ['heavy', 'bold'],
    '넉넉': ['generous', 'spacious'],
    '차분': ['calm', 'serene'],
    '신문형': ['journalistic', 'editorial'],
    '근대': ['vintage', 'retro'],
    '단정': ['neat', 'clean'],
  }

  const moods = []
  const fullText = `${type} ${description}`.toLowerCase()

  for (const [key, values] of Object.entries(moodMap)) {
    if (fullText.includes(key)) moods.push(...values)
  }

  // 기본 mood (script별)
  if (type.includes('고딕') || type.includes('산세리프')) moods.push('sans_serif')
  if (type.includes('명조') || type.includes('세리프')) moods.push('serif')

  return [...new Set(moods)].slice(0, 5)
}

// type/description에서 genres 추출
function extractGenres(type, description, roles) {
  const genreMap = {
    '문학': ['문학', '소설', '시'], '인문': ['철학', '인문', '교양'],
    '실용': ['가이드', '매뉴얼', '참고서'], '건축': ['건축', '공간'],
    '디자인': ['디자인', '그래픽'], '예술': ['예술', '미술'],
    '기록': ['기록', '아카이브', '역사'], '데이터': ['데이터', '통계'],
    '보고서': ['보고서', '기업'], '교육': ['교육', '학술'],
  }

  const genres = []
  const fullText = `${type} ${description}`.toLowerCase()

  for (const [key, values] of Object.entries(genreMap)) {
    if (values.some(v => fullText.includes(v))) genres.push(key)
  }

  // roles 기반 genres
  if (roles.includes('제목')) genres.push('전시')
  if (roles.includes('본문')) genres.push('문학', '교육')

  return [...new Set(genres)].slice(0, 6) || ['일반']
}

// roles 점수에서 roles_allowed 결정
function extractRoles(titleScore, subtitleScore, authorScore, bodyScore) {
  const roles = []
  if (titleScore >= 3) roles.push('title')
  if (subtitleScore >= 3) roles.push('subtitle')
  if (authorScore >= 3) roles.push('author')
  if (bodyScore >= 3) roles.push('publisher')
  if (bodyScore >= 4) roles.push('body')
  return roles.length ? roles : ['title']
}

// title 길이 적합성 판단
function titleLengthFit(titleScore, rolesStr) {
  if (rolesStr.includes('디스플레이') || rolesStr.includes('초굵은')) return 'short'
  if (rolesStr.includes('신문') || rolesStr.includes('좁은')) return 'long'
  return 'any'
}

// script 판단 (kr/en)
function detectScript(type, name) {
  const krKeywords = ['한글', '고딕', '명조', '산세리프']
  const typeStr = `${type} ${name}`.toLowerCase()

  if (krKeywords.some(k => typeStr.includes(k))) return 'kr'
  if (['adobe', 'garamond', 'baskerville', 'times'].some(e => name.toLowerCase().includes(e))) return 'en'

  // 한글 문자 확인
  for (const char of name) {
    if (char.charCodeAt(0) >= 0xAC00 && char.charCodeAt(0) <= 0xD7A3) return 'kr'
  }
  return 'en'
}

// font_registry 엔트리 생성
function createEntry(font, index) {
  const fontId = nameToId(font.name)
  const script = detectScript(font.type, font.name)
  const title = parseInt(font.title) || 3
  const subtitle = parseInt(font.subtitle) || 3
  const author = parseInt(font.author) || 3
  const body = parseInt(font.body) || 2

  const rolesAllowed = extractRoles(title, subtitle, author, body)
  const moods = extractMoods(font.type, font.description)
  const genres = extractGenres(font.type, font.description, font.roles)

  // 파일 경로 (실제 폰트 파일이 assets/fonts/{script}/{fontId}.ttf 형식으로 존재한다고 가정)
  const ext = script === 'kr' ? 'ttf' : 'otf'

  return {
    [fontId]: {
      font_id: fontId,
      script,
      files: {
        regular: { file: `${fontId}`, ext },
        bold: { file: `${fontId}-Bold`, ext },
      },
      classification: font.type,
      mood: moods,
      genres,
      roles_allowed: rolesAllowed,
      roles_banned: [],
      title_length_fit: titleLengthFit(title, font.type),
      fallback_font_id: script === 'en' ? 'helvetica_neue' : 'pretendard',
      license_status: font.exposed === '기본 추천' ? 'confirmed' : 'conditional',
    }
  }
}

// 전체 레지스트리 생성
const registry = {}
const krFonts = []
const enFonts = []

for (let i = 0; i < fontsData.length; i++) {
  const font = fontsData[i]
  if (!font.name) continue

  const entry = createEntry(font, i)
  const fontId = Object.keys(entry)[0]
  const entryObj = entry[fontId]

  Object.assign(registry, entry)

  if (entryObj.script === 'kr') krFonts.push(fontId)
  else enFonts.push(fontId)
}

// 아이디 배열 생성
const allIds = Object.keys(registry).sort()
const krIds = allIds.filter(id => registry[id].script === 'kr')
const enIds = allIds.filter(id => registry[id].script === 'en')

// 출력
const output = `// =====================================================================
// fontRegistry.js — 업데이트된 82개 폰트 레지스트리
// =====================================================================

export const FONT_REGISTRY = ${JSON.stringify(registry, null, 2)}

export const FONT_REGISTRY_KR_IDS = ${JSON.stringify(krIds, null, 2)}

export const FONT_REGISTRY_EN_IDS = ${JSON.stringify(enIds, null, 2)}
`

writeFileSync('src/core/fontRegistry.js', output, 'utf8')
console.log(`✓ fontRegistry.js 업데이트 완료 (${allIds.length}개: KR ${krIds.length}, EN ${enIds.length})`)
