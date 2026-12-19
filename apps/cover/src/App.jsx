import { useEffect, useState } from 'react'
import { T, GLOBAL_CSS } from './theme.js'
import { coverToIdml } from './export/idml/coverToFrameDoc.js'
import { Header, StatusPill, ConnectionPill, useToast, EmptyState, MobileTabs, bodyGrid, panel, panelHead, panelBody, labelStyle, fieldStyle, focusInk, btnPrimary, btnSecondary } from './chrome.jsx'

const COVER_VERSION = '0.6.0'

const EMPTY_INFO = {
  title: '',
  subtitle: '',
  author: '',
  publisher: '',
  description: '',
  body_text: '',
  avoid: '',
  reference_style: '',
}

// ── 인터페이스 다국어(KOR/ENG) — 2026-07-24~ ─────────────────────────────
// AI가 생성하는 표지 콘텐츠(사용자 입력 언어를 그대로 따름)와는 무관하다.
// 여기서 번역하는 건 화면의 라벨/버튼/안내문 같은 "도구 자체의 언어"뿐이다.
const LANG_STORAGE_KEY = 'imprint-lang-v2' // 기본 영문 (v2부터)

const STRINGS = {
  ko: {
    appName: 'Imprint', appSub: '(표지 생성기)',
    headerDesc: '책 정보 + 의도 → AI 판단 → .sty/.tex',
    groupRequired: '필수 정보', groupContent: '책 내용', groupIntent: '의도',
    fieldTitle: '제목', fieldSubtitle: '부제', fieldAuthor: '저자',
    fieldPublisher: '출판사 / 프로젝트명', fieldDescription: '책 설명', fieldBodyText: '본문 일부 또는 전체 텍스트',
    fieldAvoid: '피하고 싶은 방향', fieldReferenceStyle: '참고 스타일 설명',
    sidebarTitle: '사용자 입력', sidebarSub: '디자인 옵션이 아니라 책의 내용과 의도만 입력합니다.',
    generateBtn: 'AI로 표지 생성', generating: 'AI 생성 중...', regenerate: '다시 생성',
    errorTitleRequired: '제목을 입력해주세요.',
    tabPdf: '실제 PDF', tabHtml: 'HTML 모형',
    compiling: 'xelatex 컴파일 중...', compileFailed: 'PDF 컴파일 실패: ',
    gridHide: '그리드 끄기', gridShow: '그리드 보기',
    advancedBtn: '고급 수정',
    copyTex: 'Main(.tex) 복사', copySty: 'Style(.sty) 복사', copied: '복사됨 ✓',
    folderNote1: 'Main과 Style 파일은 같은 폴더에 있어야 합니다. 이미 서버의 ',
    folderNote1b: ' 에 둘 다 저장되어 있으니 그 폴더에서 ',
    folderNote1c: '로 컴파일하면 됩니다.',
    folderNote2: '다른 컴퓨터로 옮길 경우 ',
    folderNote2b: ' 폴더(이 프로젝트 루트 기준)도 같은 상대 경로 깊이로 함께 옮겨야 폰트를 찾습니다.',
    waitingMain: '책 정보를 입력한 뒤 AI로 생성을 누르면 표지 시안이 생성됩니다.',
    waitingSub: '생성 전에는 판형, 그리드, 참고 샘플, 스타일 값을 미리 보여주지 않습니다.',
    rightWaitingTitle: '생성 결과', rightWaitingSub: 'AI가 표지를 생성하면 이곳에 판단값과 코드, 감독관 검토가 표시됩니다.',
    waiting: '대기 중',
    resultTitle: 'AI 생성 결과', resultSub: '판단값은 생성 후에만 표시됩니다. 사용자가 직접 고른 옵션이 아닙니다.',
    aiJudgeReal: 'AI 디자인 판단 근거 (실제 LLM 호출)', aiJudgeFallback: '디자인 판단 근거 (규칙 기반 대체)',
    aiJudgeGenre: '참고한 실제 편집 데이터 장르: ', aiJudgeGenreNote: ' (Editorial_Style_Data.xlsx, 253권 통계 중 장르별 집계)',
    llmMissing: 'LLM 미설정이라 키워드 정규식 기반 규칙으로 대체 생성됨 (ANTHROPIC_API_KEY 필요).',
    layoutMatchTitle: '이번 생성에서 AI에 참고로 준 실제 표지 (복제 아님, 비율만 참고)',
    contentAnalysisTitle: '책 내용 분석',
    pageGridTitle: '판형 / 여백 / 그리드',
    typoTitle: '타이포그래피 / 배치',
    reviewTitle: '검토 AI 결과',
    refPatternTitle: '참고 구조 패턴 (사후 유사도 매칭, AI 판단에 직접 쓰인 자료는 아님)',
    codeOutputTitle: '코드 출력',
    aiFallbackWarning: '⚠️ 이번 생성은 AI가 직접 판단하지 않고, 더 단순한 규칙 기반으로 대체되었습니다 — 그래서 좌표가 단조롭게 나올 수 있습니다.',
    aiFallbackReason: '원인: ',
    feedbackPlaceholder: '예: 더 조용하게, 정보 위계를 더 분명하게',
    applyEditBtn: '수정 생성',
    serverOn: 'API 연결됨', serverOff: 'API 꺼짐', serverChecking: 'API 확인 중', previewTitle: '미리보기', resultPanelTitle: '결과',
    stepInput: '입력', stepAnalyze: '분석', stepExport: '출력',
  },
  en: {
    appName: 'Imprint', appSub: '(Cover Generator)',
    headerDesc: 'Book info + intent → AI judgment → .sty/.tex',
    groupRequired: 'Required', groupContent: 'Book content', groupIntent: 'Intent',
    fieldTitle: 'Title', fieldSubtitle: 'Subtitle', fieldAuthor: 'Author',
    fieldPublisher: 'Publisher / project name', fieldDescription: 'Book description', fieldBodyText: 'Excerpt or full body text',
    fieldAvoid: 'What to avoid', fieldReferenceStyle: 'Reference style notes',
    sidebarTitle: 'Input', sidebarSub: "Enter the book's content and intent — not design options.",
    generateBtn: 'Generate cover with AI', generating: 'Generating...', regenerate: 'Regenerate',
    errorTitleRequired: 'Please enter a title.',
    tabPdf: 'PDF', tabHtml: 'HTML mockup',
    compiling: 'Compiling with xelatex...', compileFailed: 'PDF compile failed: ',
    gridHide: 'Hide grid', gridShow: 'Show grid',
    advancedBtn: 'Advanced edit',
    copyTex: 'Copy Main(.tex)', copySty: 'Copy Style(.sty)', copied: 'Copied ✓',
    folderNote1: 'The Main and Style files must sit in the same folder. Both are already saved server-side at ',
    folderNote1b: ' — compile with ',
    folderNote1c: ' in that folder.',
    folderNote2: 'Moving to another machine? Bring the ',
    folderNote2b: ' folder (relative to this project root) along at the same relative depth, or fonts won’t be found.',
    waitingMain: 'Enter the book info, then click Generate to produce a cover draft.',
    waitingSub: 'Format, grid, references, and style values are hidden until generation.',
    rightWaitingTitle: 'Result', rightWaitingSub: 'Once the AI generates a cover, its judgment, code, and supervisor review appear here.',
    waiting: 'Waiting',
    resultTitle: 'AI generation result', resultSub: 'Judgment values appear only after generation — not user-picked options.',
    aiJudgeReal: 'AI design rationale (real LLM call)', aiJudgeFallback: 'Design rationale (rule-based fallback)',
    aiJudgeGenre: 'Referenced editorial genre: ', aiJudgeGenreNote: ' (Editorial_Style_Data.xlsx, aggregated across 253 books)',
    llmMissing: 'LLM not configured, so keyword-regex rules were used instead (ANTHROPIC_API_KEY required).',
    layoutMatchTitle: 'Real covers given to the AI as reference for this run (not copied — only proportions)',
    contentAnalysisTitle: 'Content analysis',
    pageGridTitle: 'Format / margins / grid',
    typoTitle: 'Typography / layout',
    reviewTitle: 'Supervisor AI results',
    refPatternTitle: 'Reference structure patterns (post-hoc similarity match, not used directly by the AI)',
    codeOutputTitle: 'Code output',
    aiFallbackWarning: '⚠️ This generation used a simpler rule-based fallback instead of direct AI judgment — coordinates may look more uniform as a result.',
    aiFallbackReason: 'Reason: ',
    feedbackPlaceholder: 'e.g. quieter, sharper information hierarchy',
    applyEditBtn: 'Generate edit',
    serverOn: 'API connected', serverOff: 'API off', serverChecking: 'Checking API…', previewTitle: 'Preview', resultPanelTitle: 'Result',
    stepInput: 'Input', stepAnalyze: 'Analyze', stepExport: 'Export',
  },
}

// PARAM_LABELS는 표시용 라벨이라 언어별로 따로 둔다 — 실제 파라미터 키(k)는 공통.
const PARAM_LABELS_BY_LANG = {
  ko: {
    page_size: '판형', width_mm: '가로', height_mm: '세로',
    margin_top: '상단 여백', margin_bottom: '하단 여백', margin_left: '좌측 여백', margin_right: '우측 여백',
    grid_columns: '그리드 열', grid_rows: '그리드 행', baseline_grid: '기준선',
    title_position_x: '제목 X', title_position_y: '제목 Y', subtitle_position_x: '부제 X', subtitle_position_y: '부제 Y',
    author_position_x: '저자 X', author_position_y: '저자 Y',
    title_font_size: '제목 크기', subtitle_font_size: '부제 크기', author_font_size: '저자 크기',
    title_line_height: '제목 행간', subtitle_line_height: '부제 행간', letter_spacing: '자간', text_align: '정렬', font_family: '서체',
  },
  en: {
    page_size: 'Format', width_mm: 'Width', height_mm: 'Height',
    margin_top: 'Top margin', margin_bottom: 'Bottom margin', margin_left: 'Left margin', margin_right: 'Right margin',
    grid_columns: 'Grid columns', grid_rows: 'Grid rows', baseline_grid: 'Baseline',
    title_position_x: 'Title X', title_position_y: 'Title Y', subtitle_position_x: 'Subtitle X', subtitle_position_y: 'Subtitle Y',
    author_position_x: 'Author X', author_position_y: 'Author Y',
    title_font_size: 'Title size', subtitle_font_size: 'Subtitle size', author_font_size: 'Author size',
    title_line_height: 'Title leading', subtitle_line_height: 'Subtitle leading', letter_spacing: 'Tracking', text_align: 'Align', font_family: 'Font',
  },
}

const FIELD_KEYS = [
  ['groupRequired', [['title', 'fieldTitle'], ['subtitle', 'fieldSubtitle', 2], ['author', 'fieldAuthor']]],
  ['groupContent', [['publisher', 'fieldPublisher'], ['description', 'fieldDescription', 4], ['body_text', 'fieldBodyText', 7]]],
  ['groupIntent', [['avoid', 'fieldAvoid', 2], ['reference_style', 'fieldReferenceStyle', 3]]],
]

const ADVANCED_TARGETS = [
  'title_font_size', 'subtitle_font_size', 'author_font_size', 'title_position_y', 'margin_top', 'margin_bottom', 'margin_left', 'margin_right', 'baseline_grid', 'letter_spacing',
]

function stamp() {
  const n = new Date(); const p = (x) => String(x).padStart(2, '0')
  return `${n.getFullYear()}${p(n.getMonth() + 1)}${p(n.getDate())}_${p(n.getHours())}${p(n.getMinutes())}${p(n.getSeconds())}`
}

function getInitialLang() {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY)
    if (saved === 'ko' || saved === 'en') return saved
  } catch { /* localStorage 접근 불가(사생활 모드 등) — 기본값으로 폴백 */ }
  return 'ko'
}

export default function App() {
  const [info, setInfo] = useState(EMPTY_INFO)
  const [status, setStatus] = useState(undefined) // undefined: 확인 중, null: 연결 안 됨
  const { show: showToast, node: toastNode } = useToast()
  const [mPane, setMPane] = useState('input')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [activeFile, setActiveFile] = useState('cover_style.sty')
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [percentTarget, setPercentTarget] = useState('title_font_size')
  const [percent, setPercent] = useState(10)
  const [showGrid, setShowGrid] = useState(false)
  const [copiedFile, setCopiedFile] = useState('')
  const [pdfUrl, setPdfUrl] = useState('')
  const [pdfStatus, setPdfStatus] = useState(null) // null=대기, 'compiling', 'ok', 'failed'
  const [pdfReason, setPdfReason] = useState('')
  const [previewMode, setPreviewMode] = useState('pdf') // 'pdf' | 'html' — HTML은 대략적 모형, PDF가 실제 출력
  const [lang, setLang] = useState(getInitialLang)

  const t = STRINGS[lang]

  // InDesign(.idml) 내보내기: 화면의 result.params 를 브라우저에서 바로 변환한다.
  function exportIdml() {
    try {
      const { bytes, warnings } = coverToIdml(result.params)
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.adobe.indesign-idml-package' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `cover-${result.runId}.idml`
      document.body.appendChild(a); a.click(); document.body.removeChild(a)
      URL.revokeObjectURL(url)
      if (warnings.length) alert(`InDesign(.idml)\n\n- ${warnings.join('\n- ')}`)
    } catch (e) {
      alert(`InDesign export failed: ${e.message}`)
    }
  }
  const PARAM_LABELS = PARAM_LABELS_BY_LANG[lang]

  useEffect(() => {
    fetch('/api/status').then((r) => r.json()).then(setStatus).catch(() => setStatus(null))
  }, [])

  useEffect(() => {
    try { localStorage.setItem(LANG_STORAGE_KEY, lang) } catch { /* noop */ }
  }, [lang])

  const setField = (k) => (e) => setInfo((prev) => ({ ...prev, [k]: e.target.value }))

  async function generate(extraIntent = '') {
    // 제목이 비어있으면 서버가 "제목" 같은 플레이스홀더 문자를 실제 제목처럼
    // 표지에 박아 넣는 사고가 실측됨(getContentText의 info.title || '제목' 폴백).
    // 네트워크 왕복 전에 여기서 먼저 막아 크레딧 낭비 없이 명확히 알려준다.
    if (!String(info.title || '').trim()) {
      setError(t.errorTitleRequired)
      return null
    }
    setBusy(true)
    setError('')
    setResult(null)
    setPdfUrl('')
    setPdfStatus(null)
    setPdfReason('')
    try {
      const runId = `run_${stamp()}`
      const payload = { runId, info: extraIntent ? { ...info, intent: [info.intent, extraIntent].filter(Boolean).join('\n') } : info }
      const r = await fetch('/api/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      const data = await r.json()
      if (!data.ok) throw new Error(data.reason || data.error || '생성 실패')
      setResult(data)
      showToast(lang === 'ko' ? '표지 초안을 만들었습니다' : 'Cover draft generated')
      setMPane('preview')
      setActiveFile('cover_style.sty')
      setShowAdvanced(false)
      compileCover(data.runId)
      return data
    } catch (e) {
      setError(String(e.message || e))
      return null
    } finally {
      setBusy(false)
    }
  }

  // 화면 미리보기(HTML 모형)와 실제 LaTeX 출력이 다르게 보이는 문제를 없애기 위해,
  // 생성 직후 서버에 xelatex 컴파일을 시켜서 실제 PDF를 그대로 띄운다.
  async function compileCover(runId) {
    setPdfStatus('compiling')
    try {
      const r = await fetch('/api/compile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ runId }) })
      const data = await r.json()
      if (data.ok && data.pdf) {
        setPdfUrl(`/${data.pdf}?t=${Date.now()}`)
        setPdfStatus('ok')
      } else {
        setPdfStatus('failed')
        setPdfReason(data.reason || '컴파일 실패')
      }
    } catch (e) {
      setPdfStatus('failed')
      setPdfReason(String(e.message || e))
    }
  }

  const copyFile = async (name) => {
    if (!result?.files?.[name]) return
    await navigator.clipboard.writeText(result.files[name])
    setCopiedFile(name)
    showToast(lang === 'ko' ? '클립보드에 복사했습니다' : 'Copied to clipboard')
    setTimeout(() => setCopiedFile(''), 1500)
  }

  const applyAdvanced = async () => {
    const parentRunId = result?.runId || ''
    const original = Number(result?.params?.[percentTarget])
    const next = Number.isFinite(original) ? Math.round(original * (1 + Number(percent) / 100) * 10) / 10 : ''
    const percentChange = `${percent > 0 ? '+' : ''}${percent}%`
    const text = [
      feedback || t.advancedBtn,
      `${PARAM_LABELS[percentTarget] || percentTarget}: ${original} -> ${next} (${percentChange})`,
    ].join(' / ')
    const newResult = await generate(text)
    if (newResult?.ok) {
      // AI가 텍스트 힌트를 참고해 표지를 통째로 새로 판단하므로, 요청한 목표값(next)에 정확히
      // 도달한다는 보장이 없다 — 실제로 적용된 값과 비교해 결과를 정직하게 기록한다.
      const actual = Number(newResult.params?.[percentTarget])
      const appliedResult = Number.isFinite(actual) && Number.isFinite(next) && next !== ''
        ? (Math.abs(actual - next) / (Math.abs(next) || 1) <= 0.05 ? 'applied' : 'partial')
        : 'unknown'
      fetch('/api/feedback', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          feedback_id: `fb_${stamp()}`,
          parent_run_id: parentRunId,
          new_run_id: newResult.runId,
          natural_language_feedback: feedback || t.advancedBtn,
          target_parameter: PARAM_LABELS[percentTarget] || percentTarget,
          original_value: original,
          percent_change: percentChange,
          new_value: next,
          applied_result: appliedResult,
          notes: Number.isFinite(actual) ? `실제 적용값: ${actual}` : '',
        }),
      }).catch(() => {})
    }
  }

  return (
    <div className="imp-root" style={{ height: '100vh', background: T.bg, fontFamily: T.sans, color: T.ink, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <style>{GLOBAL_CSS}</style>
      <Header version={COVER_VERSION} sub={t.appSub} lang={lang} setLang={setLang} dirty={!!result}
        steps={[t.stepInput, t.stepAnalyze, t.stepExport]} current={result ? 2 : busy ? 1 : 0}>
        <StatusBadge status={status} t={t} />
      </Header>
      {busy && <div className="imp-progress" />}
      {toastNode}

      <MobileTabs tabs={[['input', t.sidebarTitle], ['preview', t.previewTitle], ['result', t.resultPanelTitle]]} value={mPane} onChange={setMPane} />
      <div data-mpane={mPane} className="imp-body imp-cols-3" style={bodyGrid()}>
        <aside data-pane="input" style={{ ...panel }}>
          <div style={panelHead}>{t.sidebarTitle}</div>
          <div className="imp-scroll" style={panelBody}>
          <p style={{ margin: '0 0 4px', fontSize: 12, color: T.muted, lineHeight: 1.5 }}>{t.sidebarSub}</p>
          {FIELD_KEYS.map(([groupKey, fields]) => (
            <div key={groupKey} style={{ marginBottom: 20 }}>
              <div style={groupTitle}>{t[groupKey]}</div>
              {fields.map(([k, labelKey, rows]) => <TextField key={k} k={k} n={FIELD_NO[k]} label={t[labelKey]} rows={rows} value={info[k]} onChange={setField(k)} />)}
            </div>
          ))}
          <button onClick={() => generate()} disabled={busy} className={busy ? 'imp-busy' : undefined} style={primaryBtn}>{busy && <span className="imp-spin" />}{busy ? t.generating : t.generateBtn}</button>
          {error && <p style={{ fontSize: 12, color: '#B00020', lineHeight: 1.5 }}>{error}</p>}
          </div>
        </aside>

        <main data-pane="preview" style={{ ...panel }}>
          <div style={panelHead}>{t.previewTitle}</div>
          {result?.aiDesignError && (
            <div style={{ padding: '10px 16px', background: '#FFF3E0', borderBottom: '1px solid #FFB74D', fontSize: 12, color: '#7A4A00', lineHeight: 1.6 }}>
              {t.aiFallbackWarning}
              <br />{t.aiFallbackReason}<code style={{ fontFamily: T.mono }}>{result.aiDesignError}</code>
            </div>
          )}
          <div className="imp-scroll" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            {result && (
              <div style={{ padding: '10px 20px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button onClick={() => setPreviewMode('pdf')} style={previewMode === 'pdf' ? primaryBtn : secondaryBtn} disabled={pdfStatus !== 'ok'}>{t.tabPdf}</button>
                  <button onClick={() => setPreviewMode('html')} style={previewMode === 'html' ? primaryBtn : secondaryBtn}>{t.tabHtml}</button>
                  {pdfStatus === 'compiling' && <span style={{ fontSize: 12, color: T.muted, alignSelf: 'center' }}>{t.compiling}</span>}
                  {pdfStatus === 'failed' && <span style={{ fontSize: 12, color: '#B00020', alignSelf: 'center' }}>{t.compileFailed}{pdfReason}</span>}
                </div>
                {previewMode === 'html' && <button onClick={() => setShowGrid((v) => !v)} style={secondaryBtn}>{showGrid ? t.gridHide : t.gridShow}</button>}
              </div>
            )}
            <div key={result?.runId || 'empty'} className="imp-enter" style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 28, overflow: 'auto' }}>
              {!result ? (error
                ? <div role="alert" style={{ maxWidth: 480, padding: 20, color: '#B00020', lineHeight: 1.6 }}>{error}</div>
                : <WaitingState t={t} />)
                : previewMode === 'pdf' && pdfUrl ? (
                  <iframe title="cover-pdf-preview" src={pdfUrl} style={{ width: '100%', height: '100%', border: `1px solid ${T.border}`, background: '#fff' }} />
                ) : (
                  <CoverPreview p={result.params} info={result.info || info} showGrid={showGrid} />
                )}
            </div>
          </div>
          <div style={{ borderTop: `1px solid ${T.border}`, background: T.surface, padding: '12px 20px', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button onClick={() => generate()} disabled={busy} className={busy ? 'imp-busy' : undefined} style={primaryBtn}>{busy && <span className="imp-spin" />}{result ? t.regenerate : t.generateBtn}</button>
            <button disabled={!result} onClick={() => setShowAdvanced((v) => !v)} style={secondaryBtn}>{t.advancedBtn}</button>
            <button disabled={!result} onClick={() => copyFile('cover.tex')} style={secondaryBtn}>{copiedFile === 'cover.tex' ? t.copied : t.copyTex}</button>
            <button disabled={!result} onClick={() => copyFile('cover_style.sty')} style={secondaryBtn}>{copiedFile === 'cover_style.sty' ? t.copied : t.copySty}</button>
            <button disabled={!result} onClick={exportIdml} style={secondaryBtn}
              title={lang === 'ko' ? '이 표지를 InDesign 파일(.idml)로 저장합니다. 글꼴은 설치되어 있어야 합니다.' : 'Save this cover as an InDesign file (.idml). Fonts must be installed.'}>
              ⬇ InDesign(.idml)
            </button>
            {result && <span style={{ fontSize: 12, fontFamily: T.mono, color: T.muted }}>{result.runId} · {result.outputFolder}</span>}
          </div>
          {result && (
            <div style={{ padding: '0 20px 10px', fontSize: 12, color: T.muted, lineHeight: 1.6 }}>
              {t.folderNote1}<code style={{ fontFamily: T.mono }}>{result.outputFolder}</code>{t.folderNote1b}<code style={{ fontFamily: T.mono }}>xelatex cover.tex</code>{t.folderNote1c}
              <br />{t.folderNote2}<code style={{ fontFamily: T.mono }}>assets/fonts/</code>{t.folderNote2b}
            </div>
          )}
        </main>

        <aside data-pane="result" style={{ ...panel }}>
          <div style={panelHead}>{t.resultPanelTitle}</div>
          <div className="imp-scroll" style={panelBody}>
          {!result ? <RightWaiting t={t} /> : <ResultPanel result={result} activeFile={activeFile} setActiveFile={setActiveFile} t={t} PARAM_LABELS={PARAM_LABELS} lang={lang} />}
          </div>
        </aside>
      </div>

      {showAdvanced && result && (
        <div style={{ borderTop: `1px solid ${T.border}`, background: T.surface, padding: '12px 20px', display: 'grid', gridTemplateColumns: '1fr 190px 90px 120px', gap: 8, alignItems: 'center' }}>
          <input value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder={t.feedbackPlaceholder} style={inputStyle} />
          <select value={percentTarget} onChange={(e) => setPercentTarget(e.target.value)} style={inputStyle}>{ADVANCED_TARGETS.map((k) => <option key={k} value={k}>{PARAM_LABELS[k]}</option>)}</select>
          <input type="number" value={percent} onChange={(e) => setPercent(e.target.value)} style={{ ...inputStyle, fontFamily: T.mono }} />
          <button onClick={applyAdvanced} disabled={busy} style={primaryBtn}>{t.applyEditBtn}</button>
        </div>
      )}
    </div>
  )
}

function StatusBadge({ status, t }) {
  if (status === undefined) return <ConnectionPill on={false} label={t.serverChecking} />
  // 진단 정보(참고 자료 수, LLM·TeX 상태)는 화면에 두지 않고 마우스 오버 툴팁으로만 제공
  const diag = status ? `ref ${status.referenceKnowledge?.analyzed_files ?? 0} · LLM ${status.llm ? 'on' : 'off'} · TeX ${status.tex ? 'on' : 'off'}` : ''
  return <ConnectionPill on={!!status} label={status ? t.serverOn : t.serverOff} title={diag} />
}

function SectionTitle({ title, sub }) {
  return <div style={{ marginBottom: 16 }}><div style={{ fontSize: 13, fontWeight: 700 }}>{title}</div><div style={{ fontSize: 12, color: T.muted, lineHeight: 1.5, marginTop: 4 }}>{sub}</div></div>
}

const groupTitle = { fontSize: 12, fontWeight: 600, color: T.ink, borderBottom: `1px solid ${T.border}`, paddingBottom: 6, marginBottom: 12 }
const inputStyle = { ...fieldStyle, padding: '8px 12px' }
const primaryBtn = btnPrimary
const secondaryBtn = btnSecondary
const FIELD_NO = Object.fromEntries(FIELD_KEYS.flatMap(([, fs]) => fs).map(([k], i) => [k, i + 1]))
function TextField({ k, n, label, rows, value, onChange }) {
  return <div style={{ marginBottom: 12 }}><label style={labelStyle}>{n && <span style={{ color: T.ink }}>{String(n).padStart(2, '0')}</span>}{label}</label>{rows ? <textarea rows={rows} value={value || ''} onChange={onChange} style={{ ...inputStyle, resize: 'none' }} {...focusInk} /> : <input value={value || ''} onChange={onChange} style={inputStyle} {...focusInk} />}</div>
}

function WaitingState({ t }) {
  return <EmptyState title={t.waitingMain} body={t.waitingSub} />
}

function RightWaiting({ t }) {
  return <div style={{ color: T.muted, fontSize: 12, lineHeight: 1.7 }}>
    <p style={{ margin: '0 0 8px', fontSize: 12, lineHeight: 1.6 }}>{t.rightWaitingSub}</p>
    <div>{t.waiting}</div>
  </div>
}

function ResultPanel({ result, activeFile, setActiveFile, t, PARAM_LABELS, lang }) {
  const p = result.params || {}
  const files = Object.keys(result.files || {})
  const ai = result.aiDesign
  return <div>
    <SectionTitle title={t.resultTitle} sub={t.resultSub} />
    <InfoGroup title={ai ? t.aiJudgeReal : t.aiJudgeFallback}>
      {ai ? (
        <div style={{ fontSize: 12, lineHeight: 1.7 }}>
          <p style={{ margin: '0 0 6px' }}>
            {t.aiJudgeGenre}<b>{ai.genre}</b>{t.aiJudgeGenreNote}
          </p>
          <p style={{ margin: '0 0 6px', color: T.muted }}>{ai.rationale}</p>
          <p style={{ margin: 0, fontFamily: T.mono, color: T.muted }}>title_scale={ai.title_scale} · density_scale={ai.density_scale} · font_class={ai.font_class}</p>
        </div>
      ) : (
        <p style={{ fontSize: 12, color: T.muted, lineHeight: 1.6, margin: 0 }}>
          {t.llmMissing}
        </p>
      )}
    </InfoGroup>
    {result.candidateAudit && (
      <InfoGroup title={lang === 'ko' ? '표지 후보 데이터' : 'Cover reference data'}>
        <div style={{ fontSize: 12, color: T.muted, lineHeight: 1.6 }}>
          {lang === 'ko'
            ? `${result.candidateAudit.candidate_count}건 전체 후보 · 과거 낮은 모델 신뢰도 표시로 제외된 ${result.candidateAudit.previously_excluded_count}건도 포함`
            : `${result.candidateAudit.candidate_count} candidates total · includes ${result.candidateAudit.previously_excluded_count} previously filtered by low model-assigned confidence`}
        </div>
        <div style={{ fontSize: 12, color: T.muted, lineHeight: 1.6 }}>
          {lang === 'ko'
            ? '과거 제외 사유는 이미지 분석 모델의 자체 신뢰도 표시이며 사람 검수나 최종 승인 기록이 아닙니다.'
            : 'The former exclusion used the image-analysis model’s own confidence label, not human review or final approval.'}
        </div>
      </InfoGroup>
    )}
    {result.layoutMatches?.length > 0 && (
      <InfoGroup title={t.layoutMatchTitle}>
        {result.layoutMatches.map((m) => (
          <div key={m.ref_id} style={{ fontSize: 12, lineHeight: 1.6, marginBottom: 8, paddingBottom: 8, borderBottom: `1px solid ${T.border}` }}>
            <b>{m.ref_id}</b> · {m.genre_raw} · {m.grid?.type}({m.grid?.columns}열×{m.grid?.rows}행)
            <div style={{ color: T.muted }}>{(m.rule?.suitable_for || []).join(', ')}</div>
            <div style={{ color: T.muted }}>
              {lang === 'ko' ? '분석 신뢰도(모델 자체 표시): ' : 'Model-assigned confidence: '}
              {m.analysis_confidence || (lang === 'ko' ? '표시 없음' : 'not recorded')}
              {lang === 'ko' ? ' · 사람 검수나 최종 승인 기록이 아님' : ' · not human review or final approval'}
            </div>
            {m.previous_exclusion_reason && (
              <div style={{ color: '#9A6700' }}>
                {lang === 'ko' ? '이전 후보 제외 사유: ' : 'Previous exclusion reason: '}
                {m.previous_exclusion_reason}
                {lang === 'ko' ? ' · 현재 후보에 포함됨' : ' · now included'}
              </div>
            )}
          </div>
        ))}
      </InfoGroup>
    )}
    <InfoGroup title={t.contentAnalysisTitle}><JsonMini obj={result.contentAnalysis} /></InfoGroup>
    <InfoGroup title={t.pageGridTitle}>
      {['page_size', 'width_mm', 'height_mm', 'margin_top', 'margin_bottom', 'margin_left', 'margin_right', 'grid_columns', 'grid_rows', 'baseline_grid'].map((k) => <KV key={k} k={k} v={p[k]} PARAM_LABELS={PARAM_LABELS} />)}
    </InfoGroup>
    <InfoGroup title={t.typoTitle}>
      {['title_font_size', 'subtitle_font_size', 'author_font_size', 'title_position_x', 'title_position_y', 'text_align', 'font_family'].map((k) => <KV key={k} k={k} v={p[k]} PARAM_LABELS={PARAM_LABELS} />)}
    </InfoGroup>
    <InfoGroup title={t.reviewTitle}>
      <Supervisor name="StyleSupervisorAI" data={result.supervisors?.style} />
      <Supervisor name="LatexContentSupervisorAI" data={result.supervisors?.latex} />
      <Supervisor name="DesignReviewAI" data={result.supervisors?.design} score />
    </InfoGroup>
    <InfoGroup title={t.refPatternTitle}>
      <JsonMini obj={result.referenceMatches} />
    </InfoGroup>
    <InfoGroup title={t.codeOutputTitle}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 8 }}>{files.map((f) => <button key={f} onClick={() => setActiveFile(f)} style={{ ...secondaryBtn, padding: '5px 7px', fontSize: 11, fontFamily: T.mono, background: activeFile === f ? T.code : T.surface }}>{f}</button>)}</div>
      <pre style={{ maxHeight: 260, overflow: 'auto', background: '#FAFAFA', border: `1px solid ${T.border}`, borderRadius: 8, padding: 10, fontSize: 11, lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{result.files?.[activeFile] || ''}</pre>
    </InfoGroup>
  </div>
}

function InfoGroup({ title, children }) {
  return <div style={{ marginBottom: 16 }}><div style={groupTitle}>{title}</div>{children}</div>
}

function KV({ k, v, PARAM_LABELS }) {
  return <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, fontFamily: T.mono, padding: '2px 0' }}><span style={{ color: T.muted }}>{PARAM_LABELS[k] || k}</span><span style={{ textAlign: 'right' }}>{String(v ?? '-')}</span></div>
}

function Supervisor({ name, data, score }) {
  return <div style={{ fontSize: 12, lineHeight: 1.6, marginBottom: 7 }}><b>{name}</b>: {data?.pass ? 'pass' : 'fail'}{score && data?.score != null ? ` / ${data.score}` : ''}{data?.issues?.length ? <div style={{ color: '#8A4B00' }}>{data.issues.join(' / ')}</div> : null}</div>
}

function JsonMini({ obj }) {
  return <pre style={{ margin: 0, fontSize: 11, lineHeight: 1.5, fontFamily: T.mono, color: T.muted, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{JSON.stringify(obj || {}, null, 2)}</pre>
}

function CoverPreview({ p, info, showGrid }) {
  const scale = Math.min(560 / p.height_mm, 420 / p.width_mm, 2.2)
  const mm = (v) => Number(v) * scale
  const pt = (v) => Number(v) * scale * 0.3528
  const block = (x, y, w) => ({ position: 'absolute', left: mm(x), top: mm(y), width: mm(w || p.title_block_width || 80), textAlign: p.text_align })
  const serif = p._derived?.fontClass === 'serif'
  return <div style={{ position: 'relative', width: mm(p.width_mm), height: mm(p.height_mm), background: p.paper_color_hex || '#FFFFFF', boxShadow: '0 4px 24px rgba(0,0,0,0.14)', border: `1px solid ${T.border}`, fontFamily: serif ? 'Georgia, serif' : 'system-ui, sans-serif', color: p.text_color_hex || '#323232' }}>
    <div style={{ position: 'absolute', left: mm(p.margin_left), top: mm(p.margin_top), right: mm(p.margin_right), bottom: mm(p.margin_bottom), border: '1px dashed #E6E6E6' }} />
    {showGrid && <GridOverlay p={p} mm={mm} />}
    <div style={{ ...block(p.title_position_x, p.title_position_y, p.title_block_width), fontSize: pt(p.title_font_size), lineHeight: `${pt(p.title_line_height)}px`, fontWeight: 700, letterSpacing: `${(p.letter_spacing || 0) / 1000}em`, wordBreak: 'keep-all' }}>{info.title || '제목'}</div>
    {info.subtitle && <div style={{ ...block(p.subtitle_position_x, p.subtitle_position_y, p.subtitle_block_width), fontSize: pt(p.subtitle_font_size), lineHeight: `${pt(p.subtitle_line_height)}px`, whiteSpace: 'pre-wrap', wordBreak: 'keep-all' }}>{info.subtitle}</div>}
    {/* 저자명은 미리보기에서만 흐리게 처리하지 않는다 — opacity 페이드는 실제 PDF에는 없는
        가짜 약함이라, 실제 .sty에도 같이 적용되는 author_color_hex로 톤다운한다. */}
    {(info.author || info.editor) && <div style={{ ...block(p.author_position_x, p.author_position_y, p.author_block_width), fontSize: pt(p.author_font_size), color: p.author_color_hex || '#5C5C5C' }}>{[info.author, info.editor].filter(Boolean).join(' · ')}</div>}
  </div>
}

// 컬럼 그리드(빨간 세로선) + 기준선 그리드(빨간 가로선) — 콘텐츠가 실제로 이 그리드 위에
// 배치됐는지 눈으로 확인하기 위한 오버레이. 여백 안쪽에서만, 균등 컬럼/기준선으로 그린다.
function GridOverlay({ p, mm }) {
  if (!p.grid_columns || !p.baseline_grid) return null
  const left = mm(p.margin_left)
  const right = mm(p.width_mm - p.margin_right)
  const top = mm(p.margin_top)
  const bottom = mm(p.height_mm - p.margin_bottom)

  const contentWidth = p.width_mm - p.margin_left - p.margin_right
  const contentHeight = p.height_mm - p.margin_top - p.margin_bottom
  const colWidth = contentWidth / p.grid_columns
  const colLines = Array.from({ length: p.grid_columns + 1 }, (_, i) => p.margin_left + colWidth * i)

  const rowCount = Math.floor(contentHeight / p.baseline_grid)
  const baselineLines = Array.from({ length: rowCount + 1 }, (_, i) => p.margin_top + p.baseline_grid * i)
    .filter((y) => y <= p.height_mm - p.margin_bottom)

  // grid_rows: 타이포 행간(baseline_grid)보다 굵은 구조적 행 모듈 — 열×행 단을 진하게 표시
  const rowModuleLines = p.grid_rows
    ? Array.from({ length: p.grid_rows + 1 }, (_, i) => p.margin_top + (contentHeight / p.grid_rows) * i)
    : []

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      {colLines.map((x, i) => (
        <div key={`col-${i}`} style={{ position: 'absolute', left: mm(x), top, height: bottom - top, width: 1, background: 'rgba(224,56,56,0.55)' }} />
      ))}
      {baselineLines.map((y, i) => (
        <div key={`base-${i}`} style={{ position: 'absolute', top: mm(y), left, width: right - left, height: 1, background: 'rgba(224,56,56,0.15)' }} />
      ))}
      {rowModuleLines.map((y, i) => (
        <div key={`row-${i}`} style={{ position: 'absolute', top: mm(y), left, width: right - left, height: 1.5, background: 'rgba(30,100,224,0.5)' }} />
      ))}
    </div>
  )
}
