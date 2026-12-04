// 폰트 사전검증(pre-flight) 검증 (node tests/fontValidation.test.mjs)
import assert from 'node:assert'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateFontFilesExist } from '../src/core/fontValidation.js'
import { FONT_REGISTRY } from '../src/core/fontRegistry.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const FONTS_DIR = join(ROOT, 'assets', 'fonts')

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

t('실제로 존재하는 role_font_overrides면 통과한다', () => {
  const params = {
    role_font_overrides: {
      title: { kr: FONT_REGISTRY.hungeul, en: FONT_REGISTRY.gotham },
    },
  }
  assert.doesNotThrow(() => validateFontFilesExist(params, FONTS_DIR))
})

t('role_font_overrides가 비어있으면 통과한다', () => {
  assert.doesNotThrow(() => validateFontFilesExist({ role_font_overrides: {} }, FONTS_DIR))
  assert.doesNotThrow(() => validateFontFilesExist({}, FONTS_DIR))
})

t('존재하지 않는 파일을 가리키면 FONT_FILE_NOT_FOUND 에러를 던진다', () => {
  const fakeEntry = {
    font_id: 'ghost_font',
    files: { regular: { file: 'DoesNotExist12345', ext: 'otf' }, bold: null },
  }
  const params = { role_font_overrides: { title: { kr: fakeEntry, en: null } } }
  assert.throws(
    () => validateFontFilesExist(params, FONTS_DIR),
    (err) => {
      assert.ok(err.message.includes('FONT_FILE_NOT_FOUND'))
      assert.ok(err.message.includes('ghost_font'))
      assert.ok(err.message.includes('role: title'))
      assert.ok(err.message.includes('script: kr'))
      return true
    },
  )
})

t('bold 파일이 존재하지 않으면(regular은 정상) bold만 잡아낸다', () => {
  const fakeEntry = {
    font_id: 'partial_font',
    files: {
      regular: FONT_REGISTRY.hungeul.files.regular,
      bold: { file: 'NoBoldHere999', ext: 'ttf' },
    },
  }
  const params = { role_font_overrides: { author: { kr: fakeEntry, en: null } } }
  assert.throws(
    () => validateFontFilesExist(params, FONTS_DIR),
    (err) => {
      assert.ok(err.message.includes('kind: bold'))
      assert.ok(err.message.includes('role: author'))
      return true
    },
  )
})

t('여러 역할에 걸쳐 여러 개가 누락되면 모두 보고한다', () => {
  const ghost = (id) => ({ font_id: id, files: { regular: { file: `Ghost_${id}`, ext: 'otf' }, bold: null } })
  const params = {
    role_font_overrides: {
      title: { kr: ghost('a'), en: null },
      author: { kr: null, en: ghost('b') },
    },
  }
  assert.throws(
    () => validateFontFilesExist(params, FONTS_DIR),
    (err) => {
      assert.ok(err.message.includes('Ghost_a'))
      assert.ok(err.message.includes('Ghost_b'))
      return true
    },
  )
})

console.log(`\n${pass} passed`)
