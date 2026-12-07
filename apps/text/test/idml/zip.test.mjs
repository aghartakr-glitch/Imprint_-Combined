import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildStoredZip, crc32 } from '../../src/export/idml/zip.js'
import { readZipEntries, text } from './helpers.mjs'

test('crc32 matches the standard check value', () => {
  // "123456789"의 CRC-32 표준 값
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926)
})

test('zip round-trips entries with STORE method and UTF-8 names', () => {
  const bytes = buildStoredZip([
    { name: 'mimetype', data: 'application/vnd.adobe.indesign-idml-package' },
    { name: 'Stories/한글.xml', data: '<a>가나다 &amp;</a>' },
    { name: 'empty.txt', data: '' },
  ])
  const entries = readZipEntries(bytes)
  assert.deepEqual(entries.map((e) => e.name), ['mimetype', 'Stories/한글.xml', 'empty.txt'])
  for (const e of entries) {
    assert.equal(e.method, 0, `${e.name} must be stored, not deflated`)
    assert.equal(e.csize, e.usize)
    assert.equal(crc32(e.data), e.crc, `${e.name} crc mismatch`)
    assert.equal(e.flags & 0x0800, 0x0800, `${e.name} must flag UTF-8 names`)
  }
  assert.equal(text(entries[0]), 'application/vnd.adobe.indesign-idml-package')
  assert.equal(text(entries[1]), '<a>가나다 &amp;</a>')
})

test('zip refuses a package whose first entry is not mimetype', () => {
  assert.throws(
    () => buildStoredZip([{ name: 'designmap.xml', data: '<x/>' }, { name: 'mimetype', data: 'x' }]),
    /mimetype/,
  )
})

test('zip refuses duplicate entry names', () => {
  assert.throws(
    () => buildStoredZip([{ name: 'mimetype', data: 'x' }, { name: 'mimetype', data: 'y' }]),
    /중복/,
  )
})
