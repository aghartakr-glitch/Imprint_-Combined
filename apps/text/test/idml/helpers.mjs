// 테스트 공용 도우미: zip을 다시 읽어 항목을 꺼냅니다 (작성기와 독립된 파서).

const decoder = new TextDecoder('utf-8')

export function readZipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

  // 종료 레코드(EOCD) 찾기: 뒤에서부터 시그니처 검색
  let eocd = -1
  for (let i = bytes.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('EOCD 없음')

  const count = view.getUint16(eocd + 10, true)
  let p = view.getUint32(eocd + 16, true)
  const entries = []
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error(`중앙 디렉터리 시그니처 오류 @${p}`)
    const method = view.getUint16(p + 10, true)
    const crc = view.getUint32(p + 16, true)
    const csize = view.getUint32(p + 20, true)
    const usize = view.getUint32(p + 24, true)
    const nameLen = view.getUint16(p + 28, true)
    const extraLen = view.getUint16(p + 30, true)
    const commentLen = view.getUint16(p + 32, true)
    const localOff = view.getUint32(p + 42, true)
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLen))

    // 지역 헤더 검사
    if (view.getUint32(localOff, true) !== 0x04034b50) throw new Error(`지역 헤더 시그니처 오류: ${name}`)
    const lNameLen = view.getUint16(localOff + 26, true)
    const lExtraLen = view.getUint16(localOff + 28, true)
    const dataStart = localOff + 30 + lNameLen + lExtraLen
    const data = bytes.subarray(dataStart, dataStart + csize)

    entries.push({ name, method, crc, csize, usize, data, localOff, flags: view.getUint16(localOff + 6, true) })
    p += 46 + nameLen + extraLen + commentLen
  }
  return entries
}

export function text(entry) {
  return decoder.decode(entry.data)
}

export function findEntry(entries, name) {
  const e = entries.find((x) => x.name === name)
  if (!e) throw new Error(`항목 없음: ${name}`)
  return e
}
