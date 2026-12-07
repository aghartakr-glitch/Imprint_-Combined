// 최소 ZIP 작성기 (무압축, STORE 방식). 외부 의존성이 없습니다.
//
// IDML은 zip 컨테이너입니다. 규칙
//  - 첫 번째 항목은 반드시 "mimetype"이고 압축하지 않아야 합니다(STORE).
//  - 파일 이름은 UTF-8로 씁니다(일반 플래그 0x0800).
// 이 규칙을 지키기 위해 압축 라이브러리 대신 직접 씁니다.

const encoder = new TextEncoder()

let CRC_TABLE = null
function crcTable() {
  if (CRC_TABLE) return CRC_TABLE
  CRC_TABLE = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    CRC_TABLE[n] = c >>> 0
  }
  return CRC_TABLE
}

export function crc32(bytes) {
  const table = crcTable()
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    crc = table[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

// 재현 가능한 출력을 위해 고정 시각을 씁니다 (2026-01-01 00:00:00).
const DOS_TIME = 0
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1

/**
 * @param {Array<{ name: string, data: string | Uint8Array }>} entries
 *   순서대로 기록합니다. 첫 항목이 'mimetype'이 아니면 오류입니다.
 * @returns {Uint8Array}
 */
export function buildStoredZip(entries) {
  if (!entries.length || entries[0].name !== 'mimetype') {
    throw new Error('IDML: 첫 번째 zip 항목은 "mimetype"이어야 합니다')
  }

  const names = new Set()
  const prepared = entries.map(({ name, data }) => {
    if (names.has(name)) throw new Error(`zip: 중복 항목 ${name}`)
    names.add(name)
    const nameBytes = encoder.encode(name)
    const bytes = typeof data === 'string' ? encoder.encode(data) : data
    return { nameBytes, bytes, crc: crc32(bytes) }
  })

  // 1단계: 전체 크기 계산
  let total = 0
  let centralSize = 0
  for (const p of prepared) {
    total += 30 + p.nameBytes.length + p.bytes.length
    centralSize += 46 + p.nameBytes.length
  }
  total += centralSize + 22

  const out = new Uint8Array(total)
  const view = new DataView(out.buffer)
  const offsets = []
  let pos = 0

  // 2단계: 지역 파일 헤더 + 데이터
  for (const p of prepared) {
    offsets.push(pos)
    view.setUint32(pos, 0x04034b50, true)
    view.setUint16(pos + 4, 20, true) // version needed
    view.setUint16(pos + 6, 0x0800, true) // UTF-8 names
    view.setUint16(pos + 8, 0, true) // method: STORE
    view.setUint16(pos + 10, DOS_TIME, true)
    view.setUint16(pos + 12, DOS_DATE, true)
    view.setUint32(pos + 14, p.crc, true)
    view.setUint32(pos + 18, p.bytes.length, true)
    view.setUint32(pos + 22, p.bytes.length, true)
    view.setUint16(pos + 26, p.nameBytes.length, true)
    view.setUint16(pos + 28, 0, true) // extra length
    pos += 30
    out.set(p.nameBytes, pos)
    pos += p.nameBytes.length
    out.set(p.bytes, pos)
    pos += p.bytes.length
  }

  // 3단계: 중앙 디렉터리
  const cdStart = pos
  prepared.forEach((p, i) => {
    view.setUint32(pos, 0x02014b50, true)
    view.setUint16(pos + 4, 20, true) // version made by
    view.setUint16(pos + 6, 20, true) // version needed
    view.setUint16(pos + 8, 0x0800, true)
    view.setUint16(pos + 10, 0, true) // method
    view.setUint16(pos + 12, DOS_TIME, true)
    view.setUint16(pos + 14, DOS_DATE, true)
    view.setUint32(pos + 16, p.crc, true)
    view.setUint32(pos + 20, p.bytes.length, true)
    view.setUint32(pos + 24, p.bytes.length, true)
    view.setUint16(pos + 28, p.nameBytes.length, true)
    view.setUint16(pos + 30, 0, true) // extra
    view.setUint16(pos + 32, 0, true) // comment
    view.setUint16(pos + 34, 0, true) // disk
    view.setUint16(pos + 36, 0, true) // internal attrs
    view.setUint32(pos + 38, 0, true) // external attrs
    view.setUint32(pos + 42, offsets[i], true)
    pos += 46
    out.set(p.nameBytes, pos)
    pos += p.nameBytes.length
  })
  const cdSize = pos - cdStart

  // 4단계: 종료 레코드
  view.setUint32(pos, 0x06054b50, true)
  view.setUint16(pos + 4, 0, true)
  view.setUint16(pos + 6, 0, true)
  view.setUint16(pos + 8, prepared.length, true)
  view.setUint16(pos + 10, prepared.length, true)
  view.setUint32(pos + 12, cdSize, true)
  view.setUint32(pos + 16, cdStart, true)
  view.setUint16(pos + 20, 0, true)

  return out
}
