// Footnote mechanism (2026-09-29, established per user request "주석을 어떤 매커니즘으로 적용할 지도
// 니가 정립해야해"): the user writes an inline marker [^N] at the point in their text where a
// footnote reference belongs, and defines its content anywhere in the input (typically right after
// the paragraph that uses it) as a standalone line "[^N]: definition text".
//
// This runs BEFORE parseDocumentStructure/parseMarkdownDocument: it strips every "[^N]: ..."
// definition line out of the raw text (so it never becomes its own paragraph block) and returns
// the remaining text with [^N] markers still inline, plus a footnotes map keyed by N.
//
// Deliberately scoped to document-end endnotes, not true per-page footnotes: this system resolves
// every page's content and available height in JS before any LaTeX exists (reconstructLayout.js /
// estimateTextCapacity.js), and none of that capacity math currently reserves room for a
// variable-height footnote block at the bottom of an arbitrary page. Reaching into that pipeline
// to reserve per-page footnote space is real, fragile work -- exactly the kind of change that
// caused this session's duplicate-text and overflow-miscalculation bugs -- so a numbered endnotes
// page appended after the last content page is the version that ships now.
const DEFINITION_PATTERN = /^\[\^([0-9]+)\]:[ \t]*(.+)$/gm

export function extractFootnotes(text) {
  const raw = typeof text === 'string' ? text : ''
  const footnotes = new Map()
  const cleaned = raw.replace(DEFINITION_PATTERN, (_match, num, def) => {
    footnotes.set(num, def.trim())
    return ''
  })
  // Collapse the blank-line gaps left behind by removed definition lines, but never merge two
  // genuinely separate paragraphs into one (that would silently change the user's group_id
  // boundaries) -- only collapse 3+ consecutive newlines down to the standard 2 (one blank line).
  return { text: cleaned.replace(/\n{3,}/g, '\n\n'), footnotes }
}

// [^N] markers that survive into a text_block's content but have no matching definition are left
// as literal text rather than silently dropped -- this project's standing rule is that text is
// never truncated or removed without the user being able to see why.
export function footnoteNumbersInOrder(footnotes) {
  return [...footnotes.keys()].sort((a, b) => Number(a) - Number(b))
}
