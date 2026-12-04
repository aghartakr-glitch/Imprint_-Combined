import { resolveBlocksLayout } from './src/core/resolveParams.js'
try {
  const design = {
    width_mm: 148, height_mm: 210,
    margin_top: 16, margin_bottom: 18, margin_left: 16, margin_right: 16,
    grid_columns: 6, grid_rows: 8, baseline_grid: 13, font_class: 'sans',
    blocks: [
      { id: 'title', content_source: 'title', column_start: 1, column_span: 6, row_start: 1, row_span: 2, text_align: 'left', font_size_pt: 30, bold: true },
      { id: 'sub', content_source: 'subtitle', column_start: 1, column_span: 4, row_start: 3, row_span: 1, text_align: 'left', font_size_pt: 10, bold: false },
    ],
  }
  const p = resolveBlocksLayout(design, { title: 'Test Title', subtitle: 'Test Subtitle' })
  console.log('OK, blocks:', p.blocks.length, 'height_mm:', p.height_mm)
} catch (e) {
  console.error('ERROR:', e.stack || e)
  process.exit(1)
}
