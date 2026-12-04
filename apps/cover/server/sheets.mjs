// =====================================================================
// Imprint(Cover) - Google Sheets recording (service account API)
// Records the full generation process in the new pipeline tabs.
// =====================================================================
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { google } from 'googleapis'
import { ROOT } from './env.mjs'
import {
  orderRow, rowUserInput, rowSystemInterpretation, rowDesignParameters,
  rowCodeOutput, rowExperimentLog, rowFeedback,
} from '../src/core/sheetRows.js'

let _schema = null
function schema() {
  if (!_schema) _schema = JSON.parse(readFileSync(resolve(ROOT, 'docs/sheet-schema.json'), 'utf8'))
  return _schema
}
function headersOf(tabName) {
  const tab = schema().tabs.find((t) => t.name === tabName)
  if (!tab) throw new Error(`스키마에 탭 없음: ${tabName}`)
  return tab.headers
}

async function client() {
  const keyPath = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
  if (!keyPath) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON 없음')
  const credentials = JSON.parse(readFileSync(resolve(ROOT, keyPath), 'utf8'))
  const auth = new google.auth.GoogleAuth({ credentials, scopes: ['https://www.googleapis.com/auth/spreadsheets'] })
  return google.sheets({ version: 'v4', auth: await auth.getClient() })
}

async function append(sheets, spreadsheetId, tabName, rowObj) {
  const headers = headersOf(tabName)
  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `${tabName}!A1`,
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [orderRow(headers, rowObj)] },
  })
}

export async function recordRun({ runId, info, params, files, outputFolder, contentAnalysis, designDirection, supervisors, autoRevisionCount, aiDesign, compile }) {
  const spreadsheetId = process.env.GOOGLE_SHEET_ID
  if (!spreadsheetId) throw new Error('GOOGLE_SHEET_ID 없음')
  const sheets = await client()
  const tabs = []

  await append(sheets, spreadsheetId, 'User_Input_사용자입력', rowUserInput(runId, info, contentAnalysis, aiDesign)); tabs.push('User_Input_사용자입력')
  await append(sheets, spreadsheetId, 'System_Interpretation_시스템해석', rowSystemInterpretation(runId, contentAnalysis, designDirection, aiDesign)); tabs.push('System_Interpretation_시스템해석')
  await append(sheets, spreadsheetId, 'Design_Parameters_디자인값', rowDesignParameters(runId, params)); tabs.push('Design_Parameters_디자인값')
  await append(sheets, spreadsheetId, 'Code_Output_코드출력', rowCodeOutput(runId, files, compile)); tabs.push('Code_Output_코드출력')

  const status = supervisors?.style?.pass && supervisors?.latex?.pass && supervisors?.design?.pass ? 'success' : 'needs_review'
  const notes = [
    info.title ? `제목: ${info.title}` : '',
    supervisors ? `검토: style=${supervisors.style?.pass ? 'pass' : 'fail'} / latex=${supervisors.latex?.pass ? 'pass' : 'fail'} / design=${supervisors.design?.score ?? '-'}점` : '',
    autoRevisionCount ? `자동 재생성 ${autoRevisionCount}회` : '',
  ].filter(Boolean).join(' / ')
  await append(sheets, spreadsheetId, 'Experiment_Log_실험기록', rowExperimentLog(runId, info, {
    status,
    output_folder: outputFolder,
    pdf_path: compile?.pdf || '',
    notes,
  })); tabs.push('Experiment_Log_실험기록')

  return { ok: true, tabs }
}

export async function recordFeedback(fb) {
  const spreadsheetId = process.env.GOOGLE_SHEET_ID
  if (!spreadsheetId) throw new Error('GOOGLE_SHEET_ID 없음')
  const sheets = await client()
  await append(sheets, spreadsheetId, 'Feedback_Percent_퍼센트피드백', rowFeedback(fb))
  return { ok: true }
}
