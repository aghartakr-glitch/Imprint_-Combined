import { test } from 'node:test'
import assert from 'node:assert/strict'
import { retrieveLayoutReferences } from './retrieveLayoutReferences.js'
import { loadDatasetSamples } from './layoutDataset.js'

test('returns at most topN results, capped and non-empty for a common input shape', () => {
  const results = retrieveLayoutReferences({
    imageCount: 2, textDensity: 'short', outputUnit: 'single_page', imageOrientations: ['landscape', 'portrait'],
  }, { topN: 5 })
  assert.ok(results.length > 0 && results.length <= 5)
  results.forEach((r) => {
    assert.ok('pattern_id' in r && 'layout_family' in r && 'quality_score' in r)
  })
})

test('prefers rows whose image_count exactly matches the input', () => {
  const results = retrieveLayoutReferences({ imageCount: 2, textDensity: 'short' }, { topN: 5 })
  assert.ok(results.every((r) => r.image_count === 2))
})

test('never returns more than topN even when far more rows exist', () => {
  const results = retrieveLayoutReferences({ imageCount: 3, textDensity: 'medium' }, { topN: 3 })
  assert.ok(results.length <= 3)
})

test('uses the nearest image count when the input has more images than the dataset', () => {
  const max = Math.max(...loadDatasetSamples().map((r) => Number(r.image_count)))
  const results = retrieveLayoutReferences({ imageCount: max + 5, textDensity: 'long' })
  assert.ok(results.length === 3 && results.every((r) => r.image_count === max))
})

test('every dataset row can be selected for some input', () => {
  const rows = loadDatasetSamples().filter((r) => r.pattern_id && r.image_count)
  const buckets = new Map()
  for (const r of rows) {
    const key = `${r.image_count}|${r.text_length_level}`
    buckets.set(key, (buckets.get(key) ?? 0) + 1)
  }
  const seen = new Set()
  for (const [key, size] of buckets) {
    const [imageCount, textDensity] = key.split('|')
    // random() 을 고르게 훑으면 첫 번째 뽑기가 묶음의 모든 행을 지난다.
    const steps = size * 40
    for (let i = 0; i < steps; i += 1) {
      const [first] = retrieveLayoutReferences(
        { imageCount: Number(imageCount), textDensity },
        { topN: 1, random: () => (i + 0.5) / steps },
      )
      seen.add(first.sample_id)
    }
  }
  assert.equal(seen.size, rows.length)
})
