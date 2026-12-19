// =====================================================================
// Imprint(Cover) - backend API
// Secrets stay on the server side. The main generation route now runs a
// single content-driven pipeline: user intent -> reference knowledge ->
// design parameters -> .sty/.tex -> supervisor reports -> output files.
// =====================================================================
import http from 'node:http'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createReadStream, existsSync } from 'node:fs'
import { join, resolve, normalize } from 'node:path'
import { ROOT, loadEnv, capabilities, saveEnvVar } from './env.mjs'
import { resolveParams } from '../src/core/resolveParams.js'
import { generateCoverPipeline } from '../src/core/aiPipeline.js'
import { matchReferences } from '../src/core/referenceMatch.js'
import { matchCoverLayouts } from '../src/core/coverLayoutMatch.js'
import { selectCoverReferences, formatReferenceText, toLayoutMatches } from '../src/core/coverReferences.js'
import { hasXelatex, compile } from './compile.mjs'

loadEnv()
const PORT = Number(process.env.SERVER_PORT || 8787)
const REF_DIR = resolve(ROOT, 'Reference(Book Cover_Text)')

let _catalog = null
async function catalog() {
  if (!_catalog) _catalog = JSON.parse(await readFile(resolve(ROOT, 'config/reference_catalog.json'), 'utf8'))
  return _catalog
}

let _editorialProfiles = null
async function editorialProfiles() {
  if (!_editorialProfiles) {
    const p = resolve(ROOT, 'config/editorial_profiles.json')
    _editorialProfiles = existsSync(p) ? JSON.parse(await readFile(p, 'utf8')) : {}
  }
  return _editorialProfiles
}

let _coverLayoutCorpus = null
async function coverLayoutCorpus() {
  if (!_coverLayoutCorpus) {
    const p = resolve(ROOT, 'config/cover_layout_corpus.json')
    _coverLayoutCorpus = existsSync(p) ? JSON.parse(await readFile(p, 'utf8')) : []
  }
  return _coverLayoutCorpus
}

let _referenceKnowledge = null
async function referenceKnowledge() {
  if (!_referenceKnowledge) {
    const p = resolve(ROOT, 'data/reference_style_knowledge.json')
    _referenceKnowledge = existsSync(p)
      ? JSON.parse(await readFile(p, 'utf8'))
      : { version: 'missing-reference-knowledge', summary: {}, patterns: {}, rules: [] }
  }
  return _referenceKnowledge
}

let _datasetRules = null
async function datasetRules() {
  if (!_datasetRules) {
    const p = resolve(ROOT, 'data/dataset_rules.json')
    _datasetRules = existsSync(p) ? JSON.parse(await readFile(p, 'utf8')) : []
  }
  return _datasetRules
}

// 장르 매칭된(pickRelevantRules) 실측 표지들의 실제 판형(mm) 범위를 뽑는다.
// resolveBlocksLayout이 이 범위로 width_mm/height_mm을 강제 클램프해, LLM이 뭘 고르든
// "책이 아닌" 판형(예: 148×320mm)이 최종 출력에 나오는 걸 코드 레벨에서 막는다.
// 매칭된 5건 중 딱 1건이 카테고리가 다른 이상치(예: "잡지 표지" 245×310mm가 나머지
// 4건의 정상 단행본 150~230mm 사이에 끼어듦)면, 단순 min/max는 그 이상치 하나에
// 상한이 왜곡된다(실측: 245×310mm 하나 때문에 341mm까지 허용되어 315.5mm짜리
// "책 아닌" 표지가 통과함). 정렬 후 최댓값/최솟값 각 1건씩 잘라내 이상치 영향을 줄인다.
function trimOutliers(values) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted.length >= 5 ? sorted.slice(1, -1) : sorted
}

function computeTrimBounds(relevant) {
  const widths = relevant.map((r) => Number(r.실제가로밀리미터)).filter(Number.isFinite)
  const heights = relevant.map((r) => Number(r.실제세로밀리미터)).filter(Number.isFinite)
  if (!widths.length || !heights.length) return null
  // 실측값 그대로 딱 자르면 매칭된 5건이 우연히 좁은 범위일 때 너무 빡빡할 수 있어
  // 위아래로 소폭(±10%) 여유를 준다.
  const pad = (min, max) => ({ min: Math.round(min * 0.9 * 10) / 10, max: Math.round(max * 1.1 * 10) / 10 })
  const w = trimOutliers(widths)
  const h = trimOutliers(heights)
  return { width: pad(Math.min(...w), Math.max(...w)), height: pad(Math.min(...h), Math.max(...h)) }
}

async function findReferences(p, topN = 3) {
  const d = p._derived || {}
  const target = { moodKeys: d.moodKeys, fontClass: d.fontClass, density: d.density, gridStrict: d.gridStrict, whitespace: d.whitespace, composition: d.composition }
  return matchReferences(await catalog(), target, topN)
}

let _tpl = null
async function templates() {
  if (!_tpl) {
    _tpl = {
      sty: await readFile(resolve(ROOT, 'templates/cover_style_template.sty'), 'utf8'),
      tex: await readFile(resolve(ROOT, 'templates/cover_template.tex'), 'utf8'),
    }
  }
  return _tpl
}

const stamp = () => {
  const n = new Date(); const p = (x) => String(x).padStart(2, '0')
  return `${n.getFullYear()}${p(n.getMonth() + 1)}${p(n.getDate())}_${p(n.getHours())}${p(n.getMinutes())}${p(n.getSeconds())}`
}

function send(res, code, obj) {
  const body = JSON.stringify(obj)
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', (c) => { data += c; if (data.length > 8e6) reject(new Error('본문 과대')) })
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}) } catch (e) { reject(e) } })
    req.on('error', reject)
  })
}

// 11개 장르 통계를 매번 전부 보내면 입력 토큰의 상당수가 이 책과 무관한 장르 숫자다.
// 장르 키 자체를 책 텍스트와 토큰 겹침으로 채점해, 가장 관련 있는 topN개만 추려 보낸다.
const tokenize = (s) => String(s || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []
function selectRelevantProfiles(profiles, queryText, topN = 3) {
  const queryTokens = new Set(tokenize(queryText))
  const scored = Object.entries(profiles).map(([genre, stats]) => {
    const genreTokens = tokenize(genre)
    const overlap = genreTokens.filter((t) => queryTokens.has(t)).length
    return { genre, stats, score: overlap }
  })
  scored.sort((a, b) => b.score - a.score)
  // "시집" 같은 단어는 "문학"이라는 장르명과 글자가 하나도 안 겹쳐 토큰매칭 점수가 0이 된다 —
  // 이런 경우 확신 없이 무작위로 3개만 골라 보내면 오히려 진짜 관련 있는 장르가 빠질 수 있다.
  // 점수가 1점이라도 있는 항목이 하나도 없으면(매칭 신뢰 불가) 자르지 않고 전체를 그대로 보낸다.
  if (scored[0]?.score === 0) return profiles
  return Object.fromEntries(scored.slice(0, topN).map((t) => [t.genre, t.stats]))
}

// catalog() 앞에서부터 N개를 그냥 잘라 쓰면(cat.slice(0,8)) 책 내용과 무관하게 매번
// 거의 같은 참고 노트가 프롬프트에 들어간다 — 책마다 가장 관련 있는 노트를 점수로 골라야
// "참고 표지 구성 노트"가 실제로 책마다 달라진다. moods/note 텍스트를 토큰 겹침으로 채점.
function selectRelevantReferenceNotes(cat, queryText, topN = 8) {
  const queryTokens = new Set(tokenize(queryText))
  const scored = cat.map((c) => {
    const tokens = tokenize([...(c.moods || []), c.note, c.composition].filter(Boolean).join(' '))
    const overlap = tokens.filter((t) => queryTokens.has(t)).length
    return { c, score: overlap }
  })
  scored.sort((a, b) => b.score - a.score)
  // 토큰 매칭이 전부 0점이면(신뢰 불가) 무작위 앞쪽 N개보다는, 최소한 다양성을 위해
  // 매번 다른 시작점에서 N개를 뽑는다(완전히 같은 8개가 매번 나가는 것만은 피한다).
  if (scored[0]?.score === 0) {
    const offset = Math.floor(Math.random() * cat.length)
    return Array.from({ length: Math.min(topN, cat.length) }, (_, i) => cat[(offset + i) % cat.length]).map((c) => c.note).filter(Boolean)
  }
  return scored.slice(0, topN).map((t) => t.c.note).filter(Boolean)
}

// ──────────────────────────────────────────────────────────────────────────────
// 자연어 디자인 명령 해석 파이프라인
// 흐름: analyzeDesignIntent → mode별 코드 생성기 → validateLayout → (재생성)
// LLM은 intent 해석 또는 formal_editorial 좌표 생성에만 사용.
// ──────────────────────────────────────────────────────────────────────────────

// [LEGACY — 아래 buildScatterDesign/isScatterIntent는 더 이상 buildAiDesign에서 직접
//  호출하지 않는다. generateScatterTokenField가 대신한다. 참고용으로만 남겨 둠.]
function buildScatterDesign(info) {
  const intentText = [info.intent, info.reference_style, info.description].filter(Boolean).join(' ')
  // 사용자가 명시한 숫자 토큰 추출 (34, 192, 41 등)
  const rawNums = [...intentText.matchAll(/\b(\d{1,4})\b/g)]
    .map(m => m[1])
    .filter((v, i, a) => a.indexOf(v) === i && parseInt(v) > 0)
  // 최소 16개 확보 — 부족하면 기후의 격자 기본 토큰으로 채움
  const defaultNums = ['34','192','41','129','254','68','127','83','316','55','207','11','448','72','189','97','362','156','28','511']
  const numbers = rawNums.length >= 8 ? rawNums.slice(0, 20) : defaultNums

  const W = info.width_mm || 148
  const H = info.height_mm || 210

  // 결정론적 pseudo-random 산포 좌표 (숫자 값 기반 시드)
  const scattered = numbers.map((n, i) => {
    const seed = (parseInt(n) * 31 + i * 53) % 1000
    const x = 10 + (seed * 17 % (W - 20))
    const y = 35 + ((seed * 23 + i * 29) % (H - 50))
    return { n, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }
  })

  const blocks = []

  // 앵커 블록 — 제목이 우상단 사분면에 고정
  blocks.push({
    id: 'anchor_title',
    content_source: 'title',
    column_start: 1, column_span: 6, row_start: 1, row_span: 3,
    text_align: 'left', font_size_pt: 9, bold: false,
    absolute_x_mm: Math.round(W * 0.28),
    absolute_y_mm: 18,
  })

  // 숫자 토큰 산포 — 처음 2개와 마지막 2개는 가장자리 클리핑
  scattered.forEach(({ n, x, y }, i) => {
    const clipLeft = i === 0 || i === 3
    const clipRight = i === 1 || i === scattered.length - 1
    let ax = x
    let edge_clip = false
    if (clipLeft) { ax = -(6 + i); edge_clip = true }
    if (clipRight) { ax = W - 4 + i * 2; edge_clip = true }
    blocks.push({
      id: `n_${n}_${i}`,
      content_source: 'custom',
      custom_text: n,
      column_start: 1, column_span: 1, row_start: 1, row_span: 1,
      text_align: 'left', font_size_pt: 9, bold: false,
      absolute_x_mm: edge_clip ? ax : x,
      absolute_y_mm: y,
      ...(edge_clip ? { edge_clip: true } : {}),
    })
  })

  // 출판사 — 우하단 7pt
  if (info.publisher) {
    blocks.push({
      id: 'publisher', content_source: 'publisher',
      column_start: 8, column_span: 4, row_start: 23, row_span: 1,
      text_align: 'right', font_size_pt: 7, bold: false,
      absolute_x_mm: W - 48, absolute_y_mm: H - 12,
    })
  }

  return {
    reference_calculation: '코드 생성 scatter — 절대 좌표 직접 계산',
    genre: '데이터 리포트', composition_type: 'free_typographic_field',
    width_mm: W, height_mm: H,
    margin_top: 14, margin_bottom: 14, margin_left: 14, margin_right: 14,
    grid_columns: 12, grid_rows: 24, baseline_grid: 13,
    font_class: 'sans', letter_spacing: 0, font_strategy: 'sans',
    font_mix_pattern: 'all_same', keywords_separator: 'slash',
    title_effect: 'none', title_effect_intensity: 0,
    blocks,
    rationale: `Scatter 코드 생성: ${numbers.length}개 숫자 토큰 9pt 균일, 앵커 1개, edge-clip ${blocks.filter(b => b.edge_clip).length}개.`,
  }
}

// LLM이 실제 사용자 요청을 자유롭게 blocks[]로 디자인하는 것이 기본 경로다.
// 코드 생성기(layoutGenerators.mjs)는 "패턴 사전"이 아니라 API 키가 없거나 LLM 호출이
// 실패했을 때만 쓰는 안전망이다 — 키워드 매칭으로 LLM을 건너뛰면 사용자가 준 자연어를
// 무시하고 유한한 템플릿 목록 중 하나로 항상 수렴하는 문제가 재발한다(과거에 지적받음).
async function buildAiDesign(info) {
  const { analyzeDesignIntent } = await import('./intentAnalyzer.mjs')

  // 키워드 기반 intent 분석은 LLM 프롬프트에 참고 힌트로만 실어 보낸다(비용 0).
  const intent = await analyzeDesignIntent(info, { useLLM: false })
  console.log(`[imprint-cover] 키워드 힌트 → compositionMode=${intent.compositionMode || 'null'} (참고용, LLM에 전달)`)

  if (!capabilities().llm) {
    const reason = 'ANTHROPIC_API_KEY 없음'
    console.error(`[imprint-cover] ${reason} — 표지 생성을 중단합니다`)
    return { aiDesign: null, layoutMatches: [], aiDesignError: reason }
  }

  try {
    console.log('[imprint-cover] 자연어 의도 → LLM blocks[] 생성 (실제 API 호출)')
    // 289건 전체를 후보군으로 사용한다. 신뢰도 표시는 이미지 분석 모델이 부여한
    // 메타데이터로만 보존하며, 사람 검수 결과처럼 후보를 제외하는 데 사용하지 않는다.
    const confidenceById = new Map((await coverLayoutCorpus()).map((c) => [c.ref_id, c]))
    const references = selectCoverReferences(await datasetRules(), info, { topN: 3 })
      .map((r) => {
        const analysis = confidenceById.get(r.레퍼런스번호)
        const confidence = analysis?.review?.layout_confidence ?? analysis?.rule?.confidence ?? null
        return {
          ...r,
          analysis_confidence: confidence,
          confidence_source: confidence ? 'image_analysis_model' : 'not_recorded',
          human_reviewed: false,
          previous_exclusion_reason: confidence === '낮음'
            ? '이전 후보 필터에서 모델 자체 신뢰도 표시가 낮아 제외됨'
            : null,
        }
      })
    const layoutMatches = toLayoutMatches(references)
    console.log(`[imprint-cover] 표지 데이터 참고: ${layoutMatches.map((m) => m.ref_id).join(', ') || '없음'}`)
    if (info.intent || info.avoid) console.log(`[imprint-cover] 사용자 의도 기반 설계`)
    // 실측 사고: LLM이 자기 판단으로 148×320mm 같은 "책이 아닌" 판형을 만들어도 코드가
    // 막지 못했다 — resolveBlocksLayout의 클램프가 실제 289건 데이터셋과 무관한 범용
    // 상한(90~230/120~320)이었기 때문. 사용자가 지적한 대로, 실제로 매칭된(장르 유사)
    // 데이터셋 항목들의 실측 판형 범위를 여기서 뽑아 강제 상한으로 내려보낸다 — 프롬프트
    // 힌트가 아니라 코드 레벨 강제.
    const trimBounds = null
    const module = process.env.USE_MOCK_LLM === 'true' ? './llm-mock.mjs' : './llm.mjs'
    const { generateCoverDesignLite } = await import(module)
    const design = await generateCoverDesignLite({ info, referenceText: formatReferenceText(references), intentHint: intent })
    design._trimBounds = trimBounds
    // 서체 선택(2026-07-20~)은 레이아웃과 별개의 2차 호출이다 — 실패해도 표지 생성 자체를
    // 막지 않는다(font_overrides가 비면 resolveBlocksLayout이 이미 기본 서체로 안전하게
    // 처리하므로 자연히 폴백된다).
    try {
      const { selectCoverFonts } = await import(module)
      const fontSelection = await selectCoverFonts({ info })
      design.font_overrides = {
        title: { kr: fontSelection.title.kr, en: fontSelection.title.en },
        subtitle: { kr: fontSelection.subtitle.kr, en: fontSelection.subtitle.en },
        author: { kr: fontSelection.author.kr, en: fontSelection.author.en },
        publisher: { kr: fontSelection.publisher.kr, en: fontSelection.publisher.en },
      }
      // custom 역할(라벨·기호·타임스탬프 등)은 role_font_overrides에 자기 자리가 없어
      // 기본 서체로 렌더링된다 — "모든 글자를 서체 하나로" 같은 전면 통일 지시가 있을 때만
      // AI가 이 플래그를 켜서 title과 같은 서체를 물려받게 한다(resolveBlocksLayout 참고).
      design.unify_custom_with_title = !!fontSelection.unify_custom_with_title
    } catch (fontErr) {
      const reason = String(fontErr.message || fontErr)
      console.warn('[imprint-cover] selectCoverFonts 실패, 기본 서체로 진행:', reason)
      // 실패 사유를 콘솔에만 남기면 서버가 재시작되는 순간 사라져 재현/디버깅이 불가능하다
      // (실측: role_font_overrides가 {}로 비어있는데 원인을 알 수 없었던 사고). generation_log.md에
      // 남겨 다음 실행에서도 왜 서체 선택이 폴백됐는지 바로 보이게 한다.
      throw new Error(`서체 선택 실패: ${reason}`)
    }
    // 색상 분석(2026-07-21~)은 서체 선택과도 별개인 3차 호출이다 — 실패해도 표지 생성
    // 자체를 막지 않는다(color_analysis가 비면 resolveBlocksLayout이 이미 흰/검정으로
    // 안전하게 폴백하므로 자연히 동작).
    try {
      const { selectCoverColors } = await import(module)
      const colorAnalysis = await selectCoverColors({ info })
      design.color_analysis = colorAnalysis
    } catch (colorErr) {
      const reason = String(colorErr.message || colorErr)
      console.warn('[imprint-cover] selectCoverColors 실패, 기본 흑백으로 진행:', reason)
      throw new Error(`색상 선택 실패: ${reason}`)
    }
    // 블록별 색상(2026-07-24~)은 4차 호출이다 — reference_style에 hex가 2개 이상
    // 명시된 경우("배경: #101522 / 제목: #B8FF5A / 숫자: #FF9E45"처럼 역할별 hex를 직접
    // 지정한 경우)에만 호출한다. blocks[] 스키마에 color_hex 필드를 직접 넣었다가
    // "Grammar compilation timed out"으로 레이아웃 생성 자체가 막힌 사고가 실측되어
    // (2026-07-24) 완전히 분리된 호출로 뺐다 — 매 생성마다 부르면 지연/비용이 늘어나므로
    // hex가 실제로 여러 개 언급된 경우로만 좁힌다.
    const hexMentionCount = (String(info.reference_style || '').match(/#[0-9a-fA-F]{6}/g) || []).length
    if (hexMentionCount >= 2 && Array.isArray(design.blocks) && design.blocks.length > 0) {
      try {
        const { selectBlockColors } = await import(module)
        const { resolveNamedColor } = await import('../src/core/colorPaletteRegistry.js')
        const getBlockText = (b) => {
          switch (b.content_source) {
            case 'title': return info.title || ''
            case 'subtitle': return info.subtitle || ''
            case 'author': return info.author || ''
            case 'publisher': return info.publisher || ''
            case 'custom': return b.custom_text || ''
            default: return ''
          }
        }
        const blocksForColor = design.blocks.map((b) => ({ id: b.id, role: b.content_source, text: getBlockText(b) }))
        const blockColors = await selectBlockColors({ info, blocks: blocksForColor })
        const byId = new Map(design.blocks.map((b) => [b.id, b]))
        for (const { id, color_mention } of blockColors) {
          const target = byId.get(id)
          const hex = resolveNamedColor(color_mention)
          if (target && hex) target.color_hex = hex
        }
      } catch (blockColorErr) {
        const reason = String(blockColorErr.message || blockColorErr)
        console.warn('[imprint-cover] selectBlockColors 실패, 기본 글자색으로 진행:', reason)
        throw new Error(`블록별 색상 선택 실패: ${reason}`)
      }
    }
    return { aiDesign: design, layoutMatches, aiDesignError: null }
  } catch (e) {
    const reason = String(e.message || e)
    console.error('[imprint-cover] LLM 생성 실패 — 표지 생성을 중단합니다:', reason)
    return { aiDesign: null, layoutMatches: [], aiDesignError: reason }
  }
}

async function buildAndWrite({ runId, info }) {
  const { sty, tex } = await templates()
  const { aiDesign, layoutMatches, aiDesignError } = await buildAiDesign(info)
  if (aiDesignError || !aiDesign) {
    return {
      ok: false,
      errorCode: 'COVER_LLM_GENERATION_FAILED',
      reason: aiDesignError || 'LLM이 표지 배치를 생성하지 못했습니다.',
      aiDesignError: aiDesignError || 'LLM이 표지 배치를 생성하지 못했습니다.',
      layoutMatches,
    }
  }
  const pipeline = generateCoverPipeline({
    runId,
    info,
    referenceKnowledge: await referenceKnowledge(),
    referenceCatalog: await catalog(),
    styTemplate: sty,
    texTemplate: tex,
    fontsDir: '../../assets/fonts',
    fontsDirAbs: resolve(ROOT, 'assets/fonts'),
    aiDesign,
  })

  const outDir = resolve(ROOT, 'outputs', runId)
  await mkdir(outDir, { recursive: true })
  for (const [name, content] of Object.entries(pipeline.files)) await writeFile(join(outDir, name), content, 'utf8')

  return {
    ok: true,
    files: pipeline.files,
    params: pipeline.params,
    outputFolder: `outputs/${runId}`,
    aiDesign,
    aiDesignError,
    layoutMatches,
    contentAnalysis: pipeline.contentAnalysis,
    designDirection: pipeline.designDirection,
    designParameters: pipeline.designParameters,
    supervisors: pipeline.supervisors,
    referenceMatches: pipeline.referenceMatches,
    autoRevisionCount: pipeline.autoRevisionCount,
  }
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`)
  const path = url.pathname

  try {
    if (req.method === 'GET' && path.startsWith('/outputs/')) {
      const abs = normalize(join(ROOT, decodeURIComponent(path)))
      if (!abs.startsWith(resolve(ROOT, 'outputs'))) return send(res, 403, { error: '경로 거부' })
      if (!existsSync(abs)) return send(res, 404, { error: '없음' })
      const type = abs.endsWith('.pdf') ? 'application/pdf' : 'text/plain; charset=utf-8'
      res.writeHead(200, { 'Content-Type': type })
      return createReadStream(abs).pipe(res)
    }

    if (req.method === 'GET' && path.startsWith('/reference/')) {
      const name = decodeURIComponent(path.slice('/reference/'.length))
      if (!/^[a-zA-Z0-9_.-]+\.jpe?g$/.test(name)) return send(res, 403, { error: '경로 거부' })
      const abs = join(REF_DIR, name)
      if (!existsSync(abs)) return send(res, 404, { error: '없음' })
      res.writeHead(200, { 'Content-Type': 'image/jpeg' })
      return createReadStream(abs).pipe(res)
    }

    if (req.method === 'GET' && path === '/api/status') {
      const caps = capabilities()
      const rk = await referenceKnowledge()
      return send(res, 200, { ...caps, tex: await hasXelatex(), referenceKnowledge: rk.summary || {} })
    }

    if (req.method === 'POST' && path === '/api/generate') {
      const { runId = `run_${stamp()}`, info = {} } = await readBody(req)
      // 제목이 비어있으면 getContentText()가 조용히 "제목"이라는 리터럴 플레이스홀더로
      // 대체해 실제 제목처럼 표지에 인쇄되는 사고가 실측됨. App.jsx에서도 막지만,
      // 프론트를 거치지 않는 직접 API 호출 대비 서버 쪽에서도 하드 검증한다 —
      // LLM 호출(비용 발생) 전에 막아야 하므로 buildAndWrite보다 먼저 확인한다.
      if (!String(info.title || '').trim()) {
        return send(res, 200, { ok: false, reason: '제목을 입력해주세요.' })
      }
      const out = await buildAndWrite({ runId, info })
      if (out.ok === false) return send(res, 503, out)
      let sheet = { recorded: false }
      if (capabilities().sheets) {
        try {
          const { recordRun } = await import('./sheets.mjs')
          const result = await recordRun({ runId, info, ...out, referenceVersion: (await referenceKnowledge()).version })
          sheet = { recorded: true, tabs: result.tabs }
        } catch (e) {
          console.error('[imprint-cover] 시트 자동 기록 실패:', e.message || e)
          sheet = { recorded: false, error: String(e.message || e) }
        }
      }
      return send(res, 200, { ok: true, runId, ...out, sheet })
    }

    if (req.method === 'POST' && path === '/api/infer-style') {
      if (!capabilities().llm) return send(res, 200, { ok: false, reason: 'ANTHROPIC_API_KEY 없음', hint: '.env.local 에 키를 넣으면 동작합니다.' })
      const { inferStyle } = await import('./llm.mjs')
      const { info = {} } = await readBody(req)
      const nl = await inferStyle({ info })
      return send(res, 200, { ok: true, nl })
    }

    if (req.method === 'POST' && path === '/api/llm') {
      if (!capabilities().llm) return send(res, 200, { ok: false, reason: 'ANTHROPIC_API_KEY 없음', hint: '.env.local 에 키를 넣으면 동작합니다.' })
      const { enrich } = await import('./llm.mjs')
      const { info = {}, nl = {}, params } = await readBody(req)
      const p = params && Object.keys(params).length ? params : resolveParams(nl)
      const referenceMatches = await findReferences(p)
      const referenceImages = await Promise.all(referenceMatches.slice(0, 2).map(async (m) => {
        try {
          const data = await readFile(join(REF_DIR, m.filename))
          return { filename: m.filename, note: m.note, base64: data.toString('base64') }
        } catch { return null }
      }))
      const llm = await enrich({ info, nl, params: p, referenceImages: referenceImages.filter(Boolean) })
      return send(res, 200, { ok: true, llm, referenceMatches })
    }

    if (req.method === 'POST' && path === '/api/compile') {
      const { runId, info } = await readBody(req)
      let rid = runId
      if (!rid) {
        rid = `run_${stamp()}`
        const generated = await buildAndWrite({ runId: rid, info })
        if (generated.ok === false) return send(res, 503, generated)
      } else if (!existsSync(resolve(ROOT, 'outputs', rid, 'cover.tex'))) {
        const generated = await buildAndWrite({ runId: rid, info })
        if (generated.ok === false) return send(res, 503, generated)
      }
      const result = await compile(rid)
      return send(res, 200, { runId: rid, ...result })
    }

    if (req.method === 'POST' && path === '/api/record') {
      if (!capabilities().sheets) return send(res, 200, { ok: false, reason: '서비스 계정/시트 ID 없음', hint: 'secrets/service-account.json + .env.local 설정 후 동작합니다.' })
      const { recordRun } = await import('./sheets.mjs')
      const { runId = `run_${stamp()}`, info = {}, llm } = await readBody(req)
      const out = await buildAndWrite({ runId, info })
      if (out.ok === false) return send(res, 503, out)
      const result = await recordRun({ runId, info, ...out, referenceVersion: (await referenceKnowledge()).version })
      return send(res, 200, { ...result, runId })
    }

    if (req.method === 'POST' && path === '/api/feedback') {
      if (!capabilities().sheets) return send(res, 200, { ok: false, reason: '서비스 계정/시트 ID 없음' })
      const { recordFeedback } = await import('./sheets.mjs')
      const fb = await readBody(req)
      const result = await recordFeedback(fb)
      return send(res, 200, result)
    }

    if (req.method === 'POST' && path === '/api/settings') {
      const { anthropicApiKey } = await readBody(req)
      if (anthropicApiKey && anthropicApiKey.trim()) saveEnvVar('ANTHROPIC_API_KEY', anthropicApiKey.trim())
      return send(res, 200, { ok: true, ...capabilities() })
    }

    return send(res, 404, { error: '알 수 없는 경로' })
  } catch (e) {
    return send(res, 500, { error: String(e.message || e) })
  }
})

server.listen(PORT, () => {
  const caps = capabilities()
  console.log(`[imprint-cover] 백엔드 http://localhost:${PORT}`)
  console.log(`  기능 가용성 -> 시트:${caps.sheets ? 'O' : 'X'}  LLM:${caps.llm ? 'O' : 'X'} (model ${caps.model})`)
  console.log('  /api/generate = single AI cover generation pipeline')
})


