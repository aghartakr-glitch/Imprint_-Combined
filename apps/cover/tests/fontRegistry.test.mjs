// 폰트 레지스트리 검증 (node tests/fontRegistry.test.mjs)
import assert from 'node:assert'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FONT_REGISTRY, FONT_REGISTRY_EN_IDS, FONT_REGISTRY_KR_IDS } from '../src/core/fontRegistry.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const FONTS_DIR = join(ROOT, 'assets', 'fonts')
let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

const REQUIRED_FIELDS = [
  'font_id', 'display_name', 'script', 'files', 'classification', 'mood', 'genres',
  'roles_allowed', 'roles_banned', 'title_length_fit', 'fallback_font_id', 'license_status',
]

// 2026-07-24~: UwU(uw_u)·Cloudsofa_namgim 2종(81→83) + helvetica_neue_md_ex_o 1종(→84)
// + "신상" 폰트 14개 패밀리(→98) + 영문 전용 손글씨/캐주얼 디스플레이 7종(→105).
t('FONT_REGISTRY has exactly 105 entries', () => {
  assert.equal(Object.keys(FONT_REGISTRY).length, 105)
})

t('FONT_REGISTRY_EN_IDS has 40 entries, FONT_REGISTRY_KR_IDS has 65', () => {
  assert.equal(FONT_REGISTRY_EN_IDS.length, 40)
  assert.equal(FONT_REGISTRY_KR_IDS.length, 65)
})

t('every entry key matches its own font_id', () => {
  for (const [key, entry] of Object.entries(FONT_REGISTRY)) {
    assert.equal(entry.font_id, key, `key ${key} does not match font_id ${entry.font_id}`)
  }
})

t('every entry has all required fields', () => {
  for (const [id, entry] of Object.entries(FONT_REGISTRY)) {
    for (const field of REQUIRED_FIELDS) {
      assert.ok(field in entry, `${id} is missing field "${field}"`)
    }
  }
})

t('every entry has script "en" or "kr"', () => {
  for (const [id, entry] of Object.entries(FONT_REGISTRY)) {
    assert.ok(['en', 'kr'].includes(entry.script), `${id} has invalid script "${entry.script}"`)
  }
})

t('every entry has license_status "confirmed"', () => {
  for (const [id, entry] of Object.entries(FONT_REGISTRY)) {
    assert.equal(entry.license_status, 'confirmed', `${id} has license_status "${entry.license_status}"`)
  }
})

t('every entry mood/genres/roles_allowed/roles_banned are non-empty-or-empty arrays', () => {
  for (const [id, entry] of Object.entries(FONT_REGISTRY)) {
    assert.ok(Array.isArray(entry.mood), `${id}.mood is not an array`)
    assert.ok(Array.isArray(entry.genres), `${id}.genres is not an array`)
    assert.ok(Array.isArray(entry.roles_allowed) && entry.roles_allowed.length > 0, `${id}.roles_allowed must be a non-empty array`)
    assert.ok(Array.isArray(entry.roles_banned), `${id}.roles_banned is not an array`)
  }
})

t('every entry files.regular file exists on disk', () => {
  for (const [id, entry] of Object.entries(FONT_REGISTRY)) {
    const { file, ext } = entry.files.regular
    const path = join(FONTS_DIR, `${file}.${ext}`)
    assert.ok(existsSync(path), `${id}.files.regular points to missing file: ${path}`)
  }
})

t('every entry files.bold (when not null) exists on disk', () => {
  for (const [id, entry] of Object.entries(FONT_REGISTRY)) {
    if (entry.files.bold === null) continue
    const { file, ext } = entry.files.bold
    const path = join(FONTS_DIR, `${file}.${ext}`)
    assert.ok(existsSync(path), `${id}.files.bold points to missing file: ${path}`)
  }
})

t('every fallback_font_id (when not null) points to an existing entry', () => {
  for (const [id, entry] of Object.entries(FONT_REGISTRY)) {
    if (entry.fallback_font_id === null) continue
    assert.ok(FONT_REGISTRY[entry.fallback_font_id], `${id}.fallback_font_id "${entry.fallback_font_id}" does not exist in FONT_REGISTRY`)
  }
})

// 2026-07-24~: 실측 사고 재현 — font_id는 토큰화 규칙 때문에 원래 이름과 형태가 크게
// 달라진다("UwU" → "uw_u"). display_name이 없으면 참고 스타일에서 사용자가 "UwU 폰트로"라고
// 직접 요청해도 AI가 그 이름과 font_id를 연결할 방법이 없어서 요청이 완전히 무시됐다.
t('display_name이 모든 항목에 있고, 최소 하나는 font_id와 형태가 다른 실제 사례(UwU)를 포함한다', () => {
  for (const [id, entry] of Object.entries(FONT_REGISTRY)) {
    assert.ok(typeof entry.display_name === 'string' && entry.display_name.length > 0, `${id}에 display_name이 없음`)
  }
  assert.equal(FONT_REGISTRY.uw_u.display_name, 'UwU')
})

console.log(`\n${pass} passed`)
