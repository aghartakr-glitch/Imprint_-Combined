import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildTypographyProfile, pickTypographyProfile, profileToTemplateValues, TYPOGRAPHY_PRESET_IDS, DEFAULT_TYPOGRAPHY,
} from './typographyProfile.js'
import { runWithTypography, activeTypography } from './typographyContext.js'
import { ROLE_FONT_SIZE_PT, ROLE_LEADING_PT, charWidthMm, lineHeightMm } from '../layoutConstants.js'
import { buildStyleTex } from '../buildLatex.js'

test('classic preset equals the old fixed values', () => {
  const p = buildTypographyProfile('classic')
  assert.equal(p.bodyPt, 9); assert.equal(p.bodyLeadingPt, 15)
  assert.equal(p.titlePt, 28); assert.equal(p.titleLeadingPt, 36)
  assert.equal(p.sectionPt, 14); assert.equal(p.captionPt, 6.5)
})

test('presets differ in body size, leading, scale and family', () => {
  const ps = TYPOGRAPHY_PRESET_IDS.map(buildTypographyProfile)
  assert.ok(new Set(ps.map((p) => p.bodyPt)).size >= 3)
  assert.ok(new Set(ps.map((p) => p.titlePt)).size >= 4)
  assert.ok(ps.some((p) => p.bodyFamily === 'serif') && ps.some((p) => p.bodyFamily === 'sans'))
  for (const p of ps) {
    assert.ok(p.titlePt > p.sectionPt && p.sectionPt > p.caseKoPt && p.caseKoPt > p.bodyPt, `${p.id} hierarchy`)
    assert.ok(p.bodyLeadingPt / p.bodyPt >= 1.4 && p.bodyLeadingPt / p.bodyPt <= 1.8, `${p.id} leading ratio`)
  }
})

test('auto pick is deterministic per seed and varies across seeds', () => {
  const a = pickTypographyProfile({ textDensity: 'medium', imageCount: 2, seed: 'x' })
  const b = pickTypographyProfile({ textDensity: 'medium', imageCount: 2, seed: 'x' })
  assert.equal(a.id, b.id)
  const ids = new Set(Array.from({ length: 40 }, (_, i) => pickTypographyProfile({ textDensity: 'medium', imageCount: 2, seed: `s${i}` }).id))
  assert.ok(ids.size >= 3, `only ${ids.size} variants`)
})

test('long text leans compact; explicit preset wins', () => {
  const ids = new Set(Array.from({ length: 30 }, (_, i) => pickTypographyProfile({ textDensity: 'long', seed: `s${i}` }).bodyPt))
  assert.ok([...ids].every((v) => v <= 9.5))
  assert.equal(pickTypographyProfile({ preset: 'airy-sans', textDensity: 'long' }).id, 'airy-sans')
})

test('active profile drives role tables, char width and the generated .sty', () => {
  const p = buildTypographyProfile('literary-serif')
  assert.equal(ROLE_FONT_SIZE_PT.body, 9) // 프로필 없음 → 예전 값
  runWithTypography(p, () => {
    assert.equal(activeTypography().id, 'literary-serif')
    assert.equal(ROLE_FONT_SIZE_PT.body, 10)
    assert.equal(ROLE_LEADING_PT.body, 16.5)
    assert.equal(ROLE_FONT_SIZE_PT.title, p.titlePt)
    assert.ok(charWidthMm() > 0 && lineHeightMm() > 0)
    const sty = buildStyleTex({ fontsDir: 'fonts', geometry: { pageWidthMm: 148, pageHeightMm: 210, marginTopMm: 16, marginBottomMm: 16, marginInnerMm: 18, marginOuterMm: 14 } })
    assert.match(sty, /GowunBatang-Regular/)
    assert.match(sty, new RegExp(`fontsize\{${p.bodyPt}pt\}\{${p.bodyLeadingPt}pt\}`))
    assert.doesNotMatch(sty, /\{\{[A-Z_]+\}\}/, 'unfilled template token')
  })
  assert.equal(activeTypography(), undefined)
})

test('default style output still has no unfilled tokens and uses Noto Sans KR', () => {
  const sty = buildStyleTex({ fontsDir: 'fonts', geometry: { pageWidthMm: 148, pageHeightMm: 210, marginTopMm: 16, marginBottomMm: 16, marginInnerMm: 18, marginOuterMm: 14 } })
  assert.doesNotMatch(sty, /\{\{[A-Z_]+\}\}/)
  assert.match(sty, /NotoSansKR-Regular/)
  assert.equal(profileToTemplateValues(DEFAULT_TYPOGRAPHY).BODY_LEADING, 15)
})
