#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const extractDir = 'outputs/_font_extract'
const sheet2Path = resolve(extractDir, 'xl/worksheets/sheet2.xml')
const sharedStringsPath = resolve(extractDir, 'xl/sharedStrings.xml')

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

function parseSheet(xml, sharedStrings) {
  const rows = []
  const rowRe = /<x:row[^>]*r="(\d+)"[^>]*>([\s\S]*?)<\/x:row>/g
  let rm
  while ((rm = rowRe.exec(xml))) {
    const rowNum = parseInt(rm[1], 10)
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
      if (val != null) {
        const colIdx = colLetter.charCodeAt(0) - 65
        cells[colIdx] = String(val).trim()
      }
    }
    rows.push(cells)
  }
  return rows
}

try {
  const sharedXml = readFileSync(sharedStringsPath, 'utf8')
  const sheetXml = readFileSync(sheet2Path, 'utf8')

  const strings = parseSharedStrings(sharedXml)
  const rows = parseSheet(sheetXml, strings)

  console.log(`✓ Parsed ${rows.length} rows, ${strings.length} shared strings\n`)

  // 헤더
  const header = rows[0]
  console.log('Header:', Object.values(header).slice(0, 10).join(' | '))

  // 데이터 행 몇 개 샘플 출력
  console.log('\nSample data (first 5 fonts):')
  rows.slice(1, 6).forEach((row, i) => {
    const name = row[0] || ''
    const type = row[1] || ''
    const use = row[2] || ''
    const roles = row[4] || ''
    console.log(`  ${i + 1}. ${name} (${type}) - ${roles}`)
  })

  // 전체 폰트 목록만 추출
  const fontList = rows.slice(1).map((row, idx) => ({
    name: row[0] || `Font_${idx}`,
    type: row[1] || '',
    use: row[2] || '',
    description: row[3] || '',
    roles: row[4] || '',
    exposed: row[5] || '',
    title: row[6] || '',
    subtitle: row[7] || '',
    author: row[8] || '',
    body: row[9] || '',
  })).filter(f => f.name && f.name !== '')

  console.log(`\n✓ Extracted ${fontList.length} valid fonts`)

  // JSON으로 저장
  writeFileSync(
    'outputs/_font_extract/fonts.json',
    JSON.stringify(fontList, null, 2)
  )
  console.log('✓ Saved to outputs/_font_extract/fonts.json')

} catch (e) {
  console.error('Error:', e.message)
  process.exit(1)
}
