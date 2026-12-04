// =====================================================================
// Imprint(Cover) — 색상 팔레트 데이터셋 변환 (2026-07-21, 1회성 스크립트)
// book_genre_ab_color_pairs.xlsx(20장르×20배색=400행)를 압축 해제한 폴더에서
// xl/worksheets/sheet1.xml("AB 배색 400" 시트)을 읽어 src/core/colorPaletteData.json으로
// 변환한다. Node에 내장 zip 리더가 없어 xlsx 자체는 미리 압축 해제해야 한다
// (System.IO.Compression.ZipFile 등으로).
//
// 사용: node scripts/build-color-palette-data.mjs <압축해제된 폴더 경로>
// =====================================================================
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function parseSharedStrings(xml) {
  const strings = []
  const siRe = /<x:si>([\s\S]*?)<\/x:si>/g
  let m
  while ((m = siRe.exec(xml))) {
    const texts = [...m[1].matchAll(/<x:t[^>]*>([\s\S]*?)<\/x:t>/g)].map((x) => x[1])
    strings.push(texts.join(''))
  }
  return strings
}

function decodeXmlEntities(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
}

function colLetterToIndex(letter) {
  let idx = 0
  for (const ch of letter) idx = idx * 26 + (ch.charCodeAt(0) - 64)
  return idx - 1
}

function parseSheet(xml, sharedStrings) {
  const rows = []
  const rowRe = /<x:row[^>]*r="(\d+)"[^>]*>([\s\S]*?)<\/x:row>/g
  let rm
  while ((rm = rowRe.exec(xml))) {
    const rowXml = rm[2]
    const cellRe = /<x:c[^>]*r="([A-Z]+)\d+"[^>]*?(?:\st="([^"]+)")?[^>]*>(?:<x:v>([\s\S]*?)<\/x:v>|<x:is>([\s\S]*?)<\/x:is>)?<\/x:c>/g
    let cm
    const cells = {}
    while ((cm = cellRe.exec(rowXml))) {
      const colLetter = cm[1]
      const type = cm[2]
      const v = cm[3]
      const isBlock = cm[4]
      let val = null
      if (isBlock) val = [...isBlock.matchAll(/<x:t[^>]*>([\s\S]*?)<\/x:t>/g)].map((x) => x[1]).join('')
      else if (v !== undefined) val = type === 's' ? sharedStrings[parseInt(v, 10)] : v
      if (val != null) cells[colLetterToIndex(colLetter)] = decodeXmlEntities(val)
    }
    rows.push(cells)
  }
  return rows
}

const COLUMN_MAP = {
  0: 'genre', 1: 'set_number', 2: 'set_name', 3: 'genre_mood', 4: 'set_mood',
  5: 'a_color_name', 6: 'a_pantone_ref', 7: 'a_hex',
  10: 'b_color_name', 11: 'b_pantone_ref', 12: 'b_hex',
  15: 'contrast_ratio', 16: 'readability', 17: 'description', 18: 'recommended_use', 19: 'caution_note',
}

function main() {
  const extractedDir = process.argv[2]
  if (!extractedDir) {
    console.error('사용법: node scripts/build-color-palette-data.mjs <xlsx를 압축 해제한 폴더 경로>')
    process.exit(1)
  }
  const sharedStrings = parseSharedStrings(readFileSync(resolve(extractedDir, 'xl/sharedStrings.xml'), 'utf8'))
  const sheetXml = readFileSync(resolve(extractedDir, 'xl/worksheets/sheet1.xml'), 'utf8')
  const rows = parseSheet(sheetXml, sharedStrings)

  const data = rows.slice(1)
    .map((cells) => {
      const entry = {}
      for (const [col, key] of Object.entries(COLUMN_MAP)) entry[key] = cells[col] ?? ''
      entry.set_number = parseInt(entry.set_number, 10)
      entry.contrast_ratio = parseFloat(entry.contrast_ratio)
      return entry
    })
    .filter((e) => e.genre)

  writeFileSync(resolve(ROOT, 'src', 'core', 'colorPaletteData.json'), `${JSON.stringify(data, null, 2)}\n`, 'utf8')
  console.log(`${data.length}개 배색 세트 → src/core/colorPaletteData.json`)
}

main()
