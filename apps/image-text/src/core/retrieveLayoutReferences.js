import { loadDatasetSamples } from './layoutDataset.js'

// The full ~1000-row CSV is never sent to the LLM (spec section 7.1). Only a few rows go in as
// few-shot reference. Rows are drawn at random (weighted by fit and quality) from the group that
// shares the input's image count and text length, so every row can be picked for some input --
// a plain top-N sort always returned the same first rows and left most of the dataset unused.
function orientationOverlapScore(rowOrientations, targetOrientations) {
  if (!rowOrientations || targetOrientations.length === 0) return 0
  const rowSet = new Set(rowOrientations.split(';').map((s) => s.trim()).filter(Boolean))
  if (rowSet.size === 0) return 0
  const matches = targetOrientations.filter((o) => rowSet.has(o)).length
  return matches / targetOrientations.length
}

// Always > 0: a low-quality row is picked less often, never excluded.
function weight(record, { outputUnit, layoutFamily, imageOrientations }) {
  let w = Number(record.quality_score) || 1
  if (outputUnit && record.page_type === outputUnit) w *= 2
  if (layoutFamily && record.layout_family === layoutFamily) w *= 1.5
  return w * (1 + orientationOverlapScore(record.image_orientations, imageOrientations))
}

// Weighted draw without replacement, preferring a pattern_id not already picked.
function draw(pool, n, context, random, picked) {
  const rest = pool.filter((r) => !picked.includes(r))
  while (picked.length < n && rest.length) {
    const used = new Set(picked.map((r) => r.pattern_id))
    const fresh = rest.filter((r) => !used.has(r.pattern_id))
    const from = fresh.length ? fresh : rest
    const weights = from.map((r) => weight(r, context))
    let t = random() * weights.reduce((sum, w) => sum + w, 0)
    let i = 0
    while (i < from.length - 1 && t >= weights[i]) { t -= weights[i]; i += 1 }
    picked.push(from[i])
    rest.splice(rest.indexOf(from[i]), 1)
  }
}

// topN defaults to 3 (the low end of the spec's "3~5") and the per-row fields are trimmed to
// what the LLM actually needs to make a decision -- every extra field/reference is tokens paid
// on every single generation, so this stays as lean as the spec's own intent allows.
export function retrieveLayoutReferences({
  imageCount, textDensity, outputUnit, layoutFamily, imageOrientations = [],
}, { topN = 3, random = Math.random } = {}) {
  // Keep rows with image_count=0 too; do not drop any of the 1,000 source records.
  const records = loadDatasetSamples().filter((r) =>
    r.pattern_id && String(r.image_count ?? '').trim() !== '' && Number.isFinite(Number(r.image_count))
  )
  const context = { outputUnit, layoutFamily, imageOrientations }

  // Nearest image count present in the data (exact when it exists; 7+ images fall back to the max).
  const distance = (r) => Math.abs(Number(r.image_count) - imageCount)
  const nearest = Math.min(...records.map(distance))
  const sameCount = records.filter((r) => distance(r) === nearest)

  const picked = []
  draw(sameCount.filter((r) => r.text_length_level === textDensity), topN, context, random, picked)
  draw(sameCount, topN, context, random, picked)
  draw(records, topN, context, random, picked)

  return picked.map((record) => ({
    sample_id: record.sample_id,
    pattern_id: record.pattern_id,
    layout_family: record.layout_family,
    image_count: Number(record.image_count),
    text_length_level: record.text_length_level,
    quality_score: Number(record.quality_score) || null,
    source_name: record.source_name || null,
    source_type: record.source_type || null,
    synthetic_status: /synthetic|합성/i.test(String(record.source_name || ''))
      ? 'marked_synthetic'
      : 'marker_missing',
  }))
}
