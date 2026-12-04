import { readFile, readdir, writeFile, mkdir, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'

const ROOT = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
const REF_DIR = resolve(ROOT, 'Reference(Book Cover_Text)')
const CATALOG = resolve(ROOT, 'config/reference_catalog.json')
const XLSX = resolve(ROOT, 'Editorial_Style_Data.xlsx')

function topCounts(items, keyFn, n = 8) {
  const map = new Map()
  for (const item of items) {
    const keys = keyFn(item)
    for (const key of Array.isArray(keys) ? keys : [keys]) {
      if (!key) continue
      map.set(key, (map.get(key) || 0) + 1)
    }
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([name, count]) => ({ name, count }))
}

function classifyAspect(w, h) {
  const r = w / h
  if (Math.abs(r - 1) < 0.08) return 'square'
  if (r < 0.72) return 'vertical_narrow'
  if (r < 0.9) return 'vertical'
  if (r > 1.25) return 'horizontal'
  return 'near_square_or_book'
}

function jpegSize(buf) {
  let i = 2
  while (i < buf.length) {
    if (buf[i] !== 0xff) break
    const marker = buf[i + 1]
    const len = buf.readUInt16BE(i + 2)
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) }
    }
    i += 2 + len
  }
  return null
}

async function main() {
  const catalog = JSON.parse(await readFile(CATALOG, 'utf8'))
  const names = (await readdir(REF_DIR)).filter((n) => ['.jpg', '.jpeg'].includes(extname(n).toLowerCase()))
  const analyzed = []
  const failed = []
  for (const filename of names) {
    try {
      const buf = await readFile(join(REF_DIR, filename))
      const size = jpegSize(buf)
      if (!size) throw new Error('jpeg size not found')
      const tag = catalog.find((x) => x.filename === filename) || {}
      analyzed.push({
        filename,
        width_px: size.width,
        height_px: size.height,
        aspect_ratio: Math.round((size.width / size.height) * 1000) / 1000,
        aspect_type: classifyAspect(size.width, size.height),
        ...tag,
      })
    } catch (e) {
      failed.push({ filename, reason: e.message })
    }
  }

  const patterns = {
    formats: topCounts(analyzed, (x) => x.aspect_type),
    margins: topCounts(analyzed, (x) => {
      if (x.whitespace >= 0.75) return 'wide whitespace'
      if (x.whitespace <= 0.25) return 'tight margins / dense field'
      return 'balanced margins'
    }),
    grids: topCounts(analyzed, (x) => {
      if (x.gridStrict >= 0.85) return 'strict modular grid'
      if (x.gridStrict <= 0.35) return 'loose/asymmetric grid'
      return 'moderate column grid'
    }),
    typography: topCounts(analyzed, (x) => x.font),
    title_positions: [
      { name: 'upper-left or grid-start title blocks', count: analyzed.filter((x) => /좌상단|좌측|비대칭/.test(x.note || '')).length },
      { name: 'centered quiet title blocks', count: analyzed.filter((x) => /중앙|여백/.test(x.note || '')).length },
      { name: 'large page-filling title blocks', count: analyzed.filter((x) => /꽉|큰|굵은/.test(x.note || '')).length },
    ],
    density_patterns: topCounts(analyzed, (x) => x.density),
    genre_patterns: topCounts(analyzed, (x) => x.moods || []),
  }

  const rules = [
    {
      condition: 'text-heavy informational book',
      recommended_format: 'B5/A4-like vertical format or magazine ratio',
      recommended_grid: '8-10 columns, strict baseline, compact margins',
      recommended_typography: 'sans-serif hierarchy, smaller metadata, clear modular blocks',
    },
    {
      condition: 'literary calm book',
      recommended_format: 'A5 or compact vertical format',
      recommended_grid: '4-6 columns with quiet baseline rhythm',
      recommended_typography: 'serif/CJK batang, moderate title scale, generous whitespace',
    },
    {
      condition: 'experimental visual/literary book',
      recommended_format: 'square or slightly elongated vertical format',
      recommended_grid: 'loose asymmetric grid, title anchored to one structural axis',
      recommended_typography: 'high contrast in title placement, avoid direct reference imitation',
    },
    {
      condition: 'catalog or archive book',
      recommended_format: 'large vertical or square format',
      recommended_grid: 'modular grid with metadata zone and strong margin discipline',
      recommended_typography: 'sans-serif or neutral serif, image-free hierarchy through spacing',
    },
  ]

  const xlsxInfo = existsSync(XLSX) ? await stat(XLSX) : null
  const knowledge = {
    version: `reference-style-knowledge-${new Date().toISOString().slice(0, 10)}`,
    summary: {
      total_files: names.length + (xlsxInfo ? 1 : 0),
      image_files: names.length,
      spreadsheet_files: xlsxInfo ? 1 : 0,
      analyzed_files: analyzed.length,
      failed_files: failed.length,
      catalog_entries: catalog.length,
      editorial_style_data_bytes: xlsxInfo?.size || 0,
    },
    patterns,
    rules,
    failed,
  }

  await mkdir(resolve(ROOT, 'data'), { recursive: true })
  await writeFile(resolve(ROOT, 'data/reference_style_knowledge.json'), JSON.stringify(knowledge, null, 2), 'utf8')

  const md = [
    '# Reference Style Report',
    '',
    `- generated_at: ${new Date().toISOString()}`,
    `- 전체 참고자료 개수: ${knowledge.summary.total_files}`,
    `- 이미지 파일: ${knowledge.summary.image_files}`,
    `- Editorial_Style_Data.xlsx: ${xlsxInfo ? `${xlsxInfo.size} bytes` : 'not found'}`,
    `- 분석 성공: ${knowledge.summary.analyzed_files}`,
    `- 분석 실패: ${knowledge.summary.failed_files}`,
    '',
    '## 자주 등장하는 판형 유형',
    ...patterns.formats.map((x) => `- ${x.name}: ${x.count}`),
    '',
    '## 자주 등장하는 여백 구조',
    ...patterns.margins.map((x) => `- ${x.name}: ${x.count}`),
    '',
    '## 자주 등장하는 그리드 구조',
    ...patterns.grids.map((x) => `- ${x.name}: ${x.count}`),
    '',
    '## 자주 등장하는 제목 배치 유형',
    ...patterns.title_positions.map((x) => `- ${x.name}: ${x.count}`),
    '',
    '## 자주 등장하는 정보 위계 / 타이포그래피 조합',
    ...patterns.density_patterns.map((x) => `- density ${x.name}: ${x.count}`),
    ...patterns.typography.map((x) => `- font ${x.name}: ${x.count}`),
    '',
    '## 장르별 / 정보 밀도별 표지 구조 경향',
    ...patterns.genre_patterns.map((x) => `- ${x.name}: ${x.count}`),
    '',
    '## 정사각형 / 세로형 / 가로형 경향',
    '- square: 여백과 중앙축이 강한 조용한 표지, 또는 실험적 제목 배치에 유리',
    '- vertical: 문학/연구/자료집에서 안정적인 위계와 판형 인식이 강함',
    '- horizontal: 잡지/리포트/시각 자료 성격에서 넓은 정보 배열에 유리',
    '',
    '## 텍스트 중심 / 이미지 없는 표지 경향',
    '- 표지다움은 이미지보다 제목 블록의 위치, 여백 비율, 메타정보 거리, 서체 대비에서 발생',
    '- 정보가 적을수록 여백과 작은 제목의 긴장이 중요',
    '- 정보가 많을수록 엄격한 컬럼과 기준선, 작고 정확한 메타정보가 필요',
    '',
    '## 시스템에 적용할 디자인 규칙',
    ...rules.map((r) => `- ${r.condition}: ${r.recommended_format}; ${r.recommended_grid}; ${r.recommended_typography}`),
    '',
    '## 현재 시스템에 빠진 요소',
    '- 실제 OCR 기반 텍스트 블록 위치 추출',
    '- Editorial_Style_Data.xlsx의 셀 단위 구조 파싱',
    '- PDF 렌더링 후 시각적 충돌 검사',
    '',
    '## 추가로 필요한 데이터',
    '- 장르 라벨이 붙은 표지별 판형/여백/타이포그래피 정답 데이터',
    '- 한글 제목 길이별 줄바꿈/자간 품질 평가 데이터',
    '',
    '## 구현 우선순위',
    '1. 단일 AI 생성 플로우와 결과 후 표시 구조',
    '2. 참고자료 지식 JSON을 디자인 판단에 연결',
    '3. StyleSupervisorAI / LatexContentSupervisorAI / DesignReviewAI 결과 저장',
    '4. xelatex 컴파일 및 시트 기록 연결',
    '',
  ].join('\n')
  await writeFile(resolve(ROOT, 'docs/reference_style_report.md'), md, 'utf8')
  console.log(JSON.stringify(knowledge.summary, null, 2))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
