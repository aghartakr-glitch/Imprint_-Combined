/**
 * Imprint(Cover) — Google Spreadsheet 탭 셋팅 스크립트 (서비스 계정 API 방식)
 *
 * 하는 일:
 *   1) docs/sheet-schema.json 의 8개 탭 정의를 읽는다.
 *   2) 대상 시트에 없는 탭만 생성한다 (기존 탭/데이터는 건드리지 않음).
 *   3) 각 탭 1행에 헤더를 쓰고, 1행을 고정(freeze)한다.
 *   4) README 탭에는 schema의 seed_rows 설명만 채운다(더미 실험 데이터 없음).
 *
 * 실행 전 준비:
 *   - npm install
 *   - GCP에서 서비스 계정 생성 → JSON 키 다운로드 → secrets/service-account.json 에 저장
 *   - 그 서비스 계정의 client_email 을 대상 시트에 '편집자'로 공유
 *   - cp .env.example .env.local 후 GOOGLE_SHEET_ID / GOOGLE_SERVICE_ACCOUNT_JSON 확인
 *
 * 실행:
 *   node scripts/setup-sheets.mjs            (실제 적용)
 *   node scripts/setup-sheets.mjs --dry-run  (생성 계획만 출력, 시트 변경 없음)
 */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { google } from 'googleapis'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const DRY_RUN = process.argv.includes('--dry-run')

// ── 간단한 .env.local 로더 (의존성 없이) ─────────────────────────────
function loadEnv() {
  try {
    const raw = readFileSync(resolve(ROOT, '.env.local'), 'utf8')
    for (const line of raw.split('\n')) {
      const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/)
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
    }
  } catch { /* .env.local 없으면 OS 환경변수 사용 */ }
}

function readSchema() {
  const p = resolve(ROOT, 'docs/sheet-schema.json')
  return JSON.parse(readFileSync(p, 'utf8'))
}

async function getClient() {
  const keyPath = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
  if (!keyPath) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON 환경변수가 없습니다 (.env.local 확인).')
  const credentials = JSON.parse(readFileSync(resolve(ROOT, keyPath), 'utf8'))
  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  })
  return google.sheets({ version: 'v4', auth: await auth.getClient() })
}

async function main() {
  loadEnv()
  const schema = readSchema()
  const spreadsheetId = process.env.GOOGLE_SHEET_ID || schema.spreadsheet_id
  if (!spreadsheetId) throw new Error('GOOGLE_SHEET_ID 가 없습니다.')

  console.log(`[setup-sheets] 대상 시트: ${spreadsheetId}`)
  console.log(`[setup-sheets] 모드: ${DRY_RUN ? 'DRY-RUN (변경 없음)' : '실제 적용'}`)

  if (DRY_RUN) {
    for (const tab of schema.tabs) {
      console.log(`  - 탭 "${tab.name}" → 헤더 ${tab.headers.length}개` +
        (tab.seed_rows ? ` + seed ${tab.seed_rows.length}행` : ''))
    }
    console.log('[setup-sheets] DRY-RUN 종료. 실제 적용하려면 --dry-run 없이 실행하세요.')
    return
  }

  const sheets = await getClient()

  // 현재 존재하는 탭 목록
  const meta = await sheets.spreadsheets.get({ spreadsheetId })
  const existing = new Set(meta.data.sheets.map((s) => s.properties.title))

  // 1) 없는 탭만 생성
  const toCreate = schema.tabs.filter((t) => !existing.has(t.name))
  if (toCreate.length) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: toCreate.map((t) => ({ addSheet: { properties: { title: t.name } } })),
      },
    })
    console.log(`[setup-sheets] 생성한 탭: ${toCreate.map((t) => t.name).join(', ')}`)
  } else {
    console.log('[setup-sheets] 생성할 새 탭 없음 (모두 존재).')
  }

  // 2) 헤더 + seed 기록, 1행 고정
  const refreshed = await sheets.spreadsheets.get({ spreadsheetId })
  const idByName = Object.fromEntries(
    refreshed.data.sheets.map((s) => [s.properties.title, s.properties.sheetId]),
  )

  for (const tab of schema.tabs) {
    const values = [tab.headers, ...(tab.seed_rows || [])]
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `${tab.name}!A1`,
      valueInputOption: 'RAW',
      requestBody: { values },
    })
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [{
          updateSheetProperties: {
            properties: { sheetId: idByName[tab.name], gridProperties: { frozenRowCount: 1 } },
            fields: 'gridProperties.frozenRowCount',
          },
        }],
      },
    })
    console.log(`[setup-sheets] "${tab.name}" 헤더 기록 + 1행 고정 완료`)
  }

  console.log('[setup-sheets] 완료.')
}

main().catch((err) => {
  console.error('[setup-sheets] 오류:', err.message)
  process.exit(1)
})
