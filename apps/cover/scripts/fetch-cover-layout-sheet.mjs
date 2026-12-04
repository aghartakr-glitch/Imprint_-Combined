// =====================================================================
// Imprint(Cover) — 표지 레이아웃 데이터셋, 구글 시트에서 직접 가져오기
// 지금까지는 누군가 시트를 엑셀로 수동 다운로드해서
// scripts/build-cover-layout-corpus.py 로 빌드했다 — 시트에 새 행을 추가해도
// 다시 받아서 다시 빌드하기 전까지는 앱에 반영되지 않았다.
// 이 스크립트는 같은 서비스 계정(secrets/service-account.json)으로 시트를 직접
// 읽어와 build-cover-layout-corpus.py 가 그대로 쓸 수 있는 raw_tables 형식으로
// 떨어뜨린다 — 수동 다운로드 없이 "지금 시트 상태"를 그대로 가져온다.
//
// 사용법:
//   node scripts/fetch-cover-layout-sheet.mjs <spreadsheetId> [출력경로]
//   기본 출력: config/cover_layout_raw_tables.live.json
//
// 전제: 서비스 계정 이메일이 해당 시트에 "보기자" 이상으로 공유되어 있어야 한다.
// =====================================================================
import { google } from 'googleapis'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')

// build-cover-layout-corpus.py 의 SHEET_NAMES 와 반드시 같아야 한다(키/탭이름 모두).
const SHEET_NAMES = {
  reference: '레퍼런스', format: '판형', design_area: '디자인영역',
  element: '요소', font: '서체', layout: '레이아웃',
  rule: '생성규칙', review: '검수',
}

// openpyxl 버전의 load_sheet()와 동일한 규칙: 첫 행을 헤더로, 첫 칸이 빈 행은 건너뛴다.
function rowsToDicts(values) {
  if (!values || values.length === 0) return []
  const header = values[0].filter((h) => h !== null && h !== undefined && h !== '')
  const out = []
  for (const r of values.slice(1)) {
    if (r[0] === null || r[0] === undefined || r[0] === '') continue
    const row = {}
    header.forEach((h, i) => { row[h] = r[i] == null ? '' : String(r[i]) })
    out.push(row)
  }
  return out
}

async function main() {
  const spreadsheetId = process.argv[2]
  const outPath = process.argv[3] || resolve(ROOT, 'config/cover_layout_raw_tables.live.json')
  if (!spreadsheetId) {
    console.error('사용법: node scripts/fetch-cover-layout-sheet.mjs <spreadsheetId> [출력경로]')
    process.exit(1)
  }

  const credentials = JSON.parse(await readFile(resolve(ROOT, 'secrets/service-account.json'), 'utf8'))
  const auth = new google.auth.GoogleAuth({ credentials, scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] })
  const sheets = google.sheets({ version: 'v4', auth: await auth.getClient() })

  const tables = {}
  for (const [key, tabName] of Object.entries(SHEET_NAMES)) {
    try {
      const { data } = await sheets.spreadsheets.values.get({ spreadsheetId, range: tabName })
      tables[key] = rowsToDicts(data.values)
      console.log(`${key} (${tabName}): ${tables[key].length}행`)
    } catch (e) {
      console.error(`✗ "${tabName}" 탭을 못 읽었습니다 — 탭 이름이 다르거나, 서비스 계정이 이 시트에 공유되어 있지 않을 수 있습니다.`)
      console.error(`  ${e.message}`)
      process.exit(1)
    }
  }

  await writeFile(outPath, JSON.stringify(tables, null, 2), 'utf8')
  console.log(`\n✓ 저장 완료: ${outPath}`)
  console.log('다음 단계: python scripts/build-cover-layout-corpus.py "' + outPath + '"')
}

main().catch((e) => { console.error('실패:', e.message); process.exit(1) })
