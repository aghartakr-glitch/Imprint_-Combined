import test from 'node:test'
import assert from 'node:assert/strict'
import { pickTypographyProfile, usableCases, profileFromCase, profileToTemplateValues } from './typographyProfile.js'

const cases = usableCases()
const all = () => cases.flatMap((c) => [1.2, 1.333, 1.5].map((scale) => profileFromCase(c, scale)))

test('enough real cases survive the legibility rules', () => {
  assert.ok(cases.length >= 150, `only ${cases.length}`)
})

test('every case-based profile obeys basic typography rules', () => {
  for (const p of all()) {
    const at = `${p.id} ${JSON.stringify(p)}`
    assert.ok(p.bodyPt >= 7.5 && p.bodyPt <= 11, `body size ${at}`)
    const ratio = p.bodyLeadingPt / p.bodyPt
    assert.ok(ratio >= 1.4 && ratio <= 2, `leading ${at}`)
    assert.ok(p.titlePt > p.sectionPt && p.sectionPt > p.caseKoPt && p.caseKoPt > p.bodyPt, `hierarchy ${at}`)
    assert.ok(p.caseEnPt >= p.bodyPt && p.caseEnPt <= p.caseKoPt, `case en ${at}`)
    for (const k of ['captionPt', 'creditPt', 'runningHeadPt']) assert.ok(p[k] >= 6 && p[k] <= p.bodyPt, `${k} ${at}`)
    assert.ok(p.folioPt >= 6.5 && p.folioPt <= p.bodyPt + 1, `folio ${at}`)
    assert.ok(p.titlePt <= 36, `title max ${at}`)
    for (const v of Object.values(profileToTemplateValues(p))) assert.ok(v !== undefined && !Number.isNaN(v), `token ${at}`)
  }
})

test('auto selection produces wide variety, not a handful of presets', () => {
  const seen = new Set(Array.from({ length: 600 }, (_, i) => {
    const p = pickTypographyProfile({ textDensity: 'medium', imageCount: 2, seed: `run${i}` })
    return [p.bodyPt, p.bodyLeadingPt, p.titlePt, p.sectionPt, p.captionPt, p.bodyFamily, p.headingFamily].join('|')
  }))
  assert.ok(seen.size >= 100, `only ${seen.size} distinct`)
})

test('long text stays compact and short text avoids tiny body size', () => {
  for (let i = 0; i < 200; i += 1) {
    assert.ok(pickTypographyProfile({ textDensity: 'long', seed: `s${i}` }).bodyPt <= 9.5)
    assert.ok(pickTypographyProfile({ textDensity: 'short', seed: `s${i}` }).bodyPt >= 9)
  }
})

test('auto profile records which case it came from', () => {
  const p = pickTypographyProfile({ seed: 'abc' })
  assert.match(p.id, /^case-\d+$/)
  assert.ok(p.sourceTitle && p.label.includes(p.sourceTitle))
})
