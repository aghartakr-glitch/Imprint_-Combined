// 위치 고정형(프레임 기반) 문서 → IDML 작성기.
//
// Text 앱의 변환기(흐르는 본문용)와 별개로, Cover / Text+Image처럼 "쪽마다 mm 좌표로 틀을 놓는" 결과물을 위한 것입니다.
// 기존 Text 변환기(apps/text/src/export/idml)는 건드리지 않습니다. zip.js만 같은 구현을 씁니다.
//
// 입력(frame document, 단위는 mm 와 pt):
// {
//   page: { widthMm, heightMm },
//   colors: { Name: [c,m,y,k] },                       // CMYK 0~100. Black, Paper는 기본 제공
//   paragraphStyles: { Name: { fontFamily, fontStyle, sizePt, leadingPt, justification?, color?, spaceAfterPt? } },
//   pages: [ { items: [
//     { type:'text',  xMm,yMm,wMm,hMm, paragraphs:[{ style, text }], verticalAlign? 'top'|'center'|'bottom' },
//     { type:'rect',  xMm,yMm,wMm,hMm, fill: ColorName },
//     { type:'image', xMm,yMm,wMm,hMm, link: 경로, crop?: { leftMm, topMm, rightMm, bottomMm } },
//   ] } ]
// }
// 좌표는 쪽의 왼쪽 위 모서리 기준입니다. 이미지는 파일을 싣지 않고 경로로 연결(Link)만 합니다.
//
// 주의: InDesign에서 열어 확인하지 않았습니다. 요소·속성 이름은 Text 변환기와 같은 방식(IDML 공개 스펙)을 따릅니다.

import { buildStoredZip } from './zip.js'

export const DOM_VERSION = '19.0'
const PKG_NS = 'http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging'
const MIMETYPE = 'application/vnd.adobe.indesign-idml-package'
const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const LAYER = 'ulay1'
const MASTER = 'ub1'
const NORMAL_PARA = 'ParagraphStyle/$ID/NormalParagraphStyle'
const NONE_CHAR = 'CharacterStyle/$ID/[None]'
const PT_PER_MM = 72 / 25.4
const BUILTIN_COLORS = { Black: [0, 0, 0, 100], Paper: [0, 0, 0, 0] }
const JUSTIFY = { left: 'LeftAlign', center: 'CenterAlign', right: 'RightAlign', justify: 'LeftJustified' }
const VALIGN = { top: 'TopAlign', center: 'CenterAlign', bottom: 'BottomAlign' }

export const mmToPt = (mm) => mm * PT_PER_MM

export function escapeXml(v) {
  return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

const num = (v) => {
  const r = Math.round(v * 1000) / 1000
  return String(Object.is(r, -0) ? 0 : r)
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

export function validateFrameDoc(doc) {
  const errors = []
  if (!doc || typeof doc !== 'object') return ['문서가 객체가 아닙니다']
  if (!(doc.page?.widthMm > 0) || !(doc.page?.heightMm > 0)) errors.push('page.widthMm/heightMm 는 양수여야 합니다')
  if (!doc.paragraphStyles || !Object.keys(doc.paragraphStyles).length) errors.push('paragraphStyles 가 비어 있습니다')
  if (!Array.isArray(doc.pages) || doc.pages.length === 0) errors.push('pages 가 비어 있습니다')
  const colors = { ...BUILTIN_COLORS, ...(doc.colors ?? {}) }
  ;(doc.pages ?? []).forEach((p, pi) => {
    ;(p.items ?? []).forEach((it, ii) => {
      const where = `pages[${pi}].items[${ii}]`
      if (!['text', 'rect', 'image'].includes(it.type)) errors.push(`${where}: type 은 text|rect|image`)
      for (const k of ['xMm', 'yMm', 'wMm', 'hMm']) if (!isNum(it[k])) errors.push(`${where}.${k}: 숫자여야 합니다`)
      if (it.type === 'text') {
        for (const para of it.paragraphs ?? []) {
          if (!doc.paragraphStyles?.[para.style]) errors.push(`${where}: 정의되지 않은 단락 스타일 ${para.style}`)
        }
      }
      if (it.type === 'rect' && !colors[it.fill]) errors.push(`${where}: 정의되지 않은 색 ${it.fill}`)
      if (it.type === 'image' && !it.link) errors.push(`${where}: link 가 필요합니다`)
    })
  })
  return errors
}

function pathXml(l, t, r, b) {
  return [[l, t], [r, t], [r, b], [l, b]]
    .map(([x, y]) => {
      const p = `${num(x)} ${num(y)}`
      return `          <PathPointType Anchor="${p}" LeftDirection="${p}" RightDirection="${p}"/>`
    })
    .join('\n')
}

const pathGeometry = (l, t, r, b) => `      <Properties>
        <PathGeometry>
          <GeometryPathType PathOpen="false">
            <PathPointArray>
${pathXml(l, t, r, b)}
            </PathPointArray>
          </GeometryPathType>
        </PathGeometry>
      </Properties>`

function box(it) {
  const l = mmToPt(it.xMm)
  const t = mmToPt(it.yMm)
  return { l, t, r: l + mmToPt(it.wMm), b: t + mmToPt(it.hMm) }
}

function textFrameXml(id, story, it) {
  const { l, t, r, b } = box(it)
  const va = VALIGN[it.verticalAlign ?? 'top']
  return `    <TextFrame Self="${id}" ParentStory="${story}" ContentType="TextType" ItemLayer="${LAYER}" Locked="false" ItemTransform="1 0 0 1 0 0" GeometricBounds="${num(t)} ${num(l)} ${num(b)} ${num(r)}" PreviousTextFrame="n" NextTextFrame="n">
${pathGeometry(l, t, r, b)}
      <TextFramePreference TextColumnCount="1" TextColumnGutter="0" VerticalJustification="${va}"/>
    </TextFrame>`
}

function rectXml(id, it) {
  const { l, t, r, b } = box(it)
  return `    <Rectangle Self="${id}" ContentType="Unassigned" ItemLayer="${LAYER}" Locked="false" ItemTransform="1 0 0 1 0 0" GeometricBounds="${num(t)} ${num(l)} ${num(b)} ${num(r)}" FillColor="Color/${escapeXml(it.fill)}" StrokeColor="Swatch/None" StrokeWeight="0">
${pathGeometry(l, t, r, b)}
    </Rectangle>`
}

// 이미지: 틀(Rectangle)이 보이는 영역이고, 안의 Image는 crop 만큼 틀 밖으로 삐져나가 잘립니다.
function imageXml(id, it) {
  const { l, t, r, b } = box(it)
  const c = it.crop ?? {}
  const left = mmToPt(c.leftMm ?? 0)
  const top = mmToPt(c.topMm ?? 0)
  const right = mmToPt(c.rightMm ?? 0)
  const bottom = mmToPt(c.bottomMm ?? 0)
  const gw = r - l + left + right
  const gh = b - t + top + bottom
  const uri = `file:///${String(it.link).replace(/\\/g, '/').replace(/^\/+/, '')}`
  return `    <Rectangle Self="${id}" ContentType="GraphicType" ItemLayer="${LAYER}" Locked="false" ItemTransform="1 0 0 1 0 0" GeometricBounds="${num(t)} ${num(l)} ${num(b)} ${num(r)}" FillColor="Swatch/None" StrokeColor="Swatch/None" StrokeWeight="0">
${pathGeometry(l, t, r, b)}
      <Image Self="${id}img" ItemTransform="1 0 0 1 ${num(-left)} ${num(-top)}" Space="$ID/#Links_RGB" ActualPpi="72 72" EffectivePpi="72 72">
        <Properties>
          <GraphicBounds Left="0" Top="0" Right="${num(gw)}" Bottom="${num(gh)}"/>
        </Properties>
        <Link Self="${id}lnk" LinkResourceURI="${escapeXml(uri)}" StoredState="Normal"/>
      </Image>
    </Rectangle>`
}

function storyXml(id, doc, paragraphs) {
  const body = (paragraphs.length ? paragraphs : [{ style: Object.keys(doc.paragraphStyles)[0], text: '' }])
    .map((p) => `      <ParagraphStyleRange AppliedParagraphStyle="ParagraphStyle/${escapeXml(p.style)}">
        <CharacterStyleRange AppliedCharacterStyle="${NONE_CHAR}">
          <Content>${escapeXml(p.text)}</Content>
          <Br/>
        </CharacterStyleRange>
      </ParagraphStyleRange>`)
    .join('\n')
  return `${XML_DECL}
<idPkg:Story xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
  <Story Self="${id}" AppliedTOCStyle="n" TrackChanges="false" StoryTitle="$ID/" AppliedNamedGrid="n">
${body}
  </Story>
</idPkg:Story>
`
}

function paragraphStyleXml(name, s) {
  return `    <ParagraphStyle Self="ParagraphStyle/${escapeXml(name)}" Name="${escapeXml(name)}" BasedOn="${NORMAL_PARA}" FontStyle="${escapeXml(s.fontStyle ?? 'Regular')}" PointSize="${num(s.sizePt)}" Justification="${JUSTIFY[s.justification ?? 'left']}" SpaceBefore="${num(s.spaceBeforePt ?? 0)}" SpaceAfter="${num(s.spaceAfterPt ?? 0)}" FillColor="Color/${escapeXml(s.color ?? 'Black')}">
      <Properties>
        <Leading type="unit">${num(s.leadingPt)}</Leading>
        <AppliedFont type="string">${escapeXml(s.fontFamily)}</AppliedFont>
      </Properties>
    </ParagraphStyle>`
}

/** frame document → [{ name, data }] (mimetype 제외) */
export function frameDocToIdmlParts(doc) {
  const errors = validateFrameDoc(doc)
  if (errors.length) throw new Error(`frame document 가 올바르지 않습니다:\n- ${errors.join('\n- ')}`)

  const W = mmToPt(doc.page.widthMm)
  const H = mmToPt(doc.page.heightMm)
  const colors = { ...BUILTIN_COLORS, ...(doc.colors ?? {}) }
  const n = doc.pages.length

  // 글꼴 목록
  const families = new Map()
  for (const s of Object.values(doc.paragraphStyles)) {
    if (!families.has(s.fontFamily)) families.set(s.fontFamily, new Set())
    families.get(s.fontFamily).add(s.fontStyle ?? 'Regular')
  }

  const stories = []
  const spreads = doc.pages.map((page, pi) => {
    const sid = `ud${pi + 1}`
    const items = (page.items ?? []).map((it, ii) => {
      const id = `${sid}i${ii + 1}`
      if (it.type === 'text') {
        const story = `us${pi + 1}_${ii + 1}`
        stories.push({ name: `Stories/Story_${story}.xml`, data: storyXml(story, doc, it.paragraphs ?? []) })
        return textFrameXml(id, story, it)
      }
      if (it.type === 'rect') return rectXml(id, it)
      return imageXml(id, it)
    })
    return {
      name: `Spreads/Spread_${sid}.xml`,
      data: `${XML_DECL}
<idPkg:Spread xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
  <Spread Self="${sid}" PageCount="1" BindingLocation="0" AllowPageShuffle="true" ShowMasterItems="true" ItemTransform="1 0 0 1 0 0">
    <Page Self="${sid}p1" GeometricBounds="0 0 ${num(H)} ${num(W)}" ItemTransform="1 0 0 1 0 0" Name="${pi + 1}" AppliedMaster="${MASTER}">
      <MarginPreference ColumnCount="1" ColumnGutter="12" Top="0" Bottom="0" Left="0" Right="0" ColumnDirection="Horizontal"/>
    </Page>
${items.join('\n')}
  </Spread>
</idPkg:Spread>
`,
    }
  })

  const swatches = Object.entries(colors)
    .map(([name, v]) => `  <Color Self="Color/${escapeXml(name)}" Model="Process" Space="CMYK" ColorValue="${v.map(num).join(' ')}" Name="${escapeXml(name)}"/>`)
    .join('\n')
  const fonts = [...families.entries()]
    .map(([family, styles]) => {
      const f = escapeXml(family)
      const list = [...styles].map((s) => `    <Font Self="Font/${f}\t${escapeXml(s)}" FontFamily="${f}" Name="${f} ${escapeXml(s)}" FontStyleName="${escapeXml(s)}" Status="Installed"/>`).join('\n')
      return `  <FontFamily Self="FontFamily/${f}" Name="${f}">\n${list}\n  </FontFamily>`
    })
    .join('\n')

  const parts = [
    { name: 'META-INF/container.xml', data: `${XML_DECL}
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="designmap.xml" media-type="text/xml"/>
  </rootfiles>
</container>
` },
    { name: 'designmap.xml', data: `${XML_DECL}
<?aid style="50" type="document" readerVersion="6.0" featureSet="257" product="${DOM_VERSION}(0)" ?>
<Document xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}" Self="d">
  <Layer Self="${LAYER}" Name="Layer 1" Visible="true" Locked="false" />
  <idPkg:Graphic src="Resources/Graphic.xml"/>
  <idPkg:Fonts src="Resources/Fonts.xml"/>
  <idPkg:Styles src="Resources/Styles.xml"/>
  <idPkg:Preferences src="Resources/Preferences.xml"/>
  <idPkg:Tags src="XML/Tags.xml"/>
  <idPkg:BackingStory src="XML/BackingStory.xml"/>
  <idPkg:MasterSpread src="MasterSpreads/MasterSpread_${MASTER}.xml"/>
${spreads.map((s) => `  <idPkg:Spread src="${s.name}"/>`).join('\n')}
${stories.map((s) => `  <idPkg:Story src="${s.name}"/>`).join('\n')}
</Document>
` },
    { name: 'Resources/Graphic.xml', data: `${XML_DECL}
<idPkg:Graphic xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
${swatches}
  <Swatch Self="Swatch/None" Name="None" ColorEnabled="false"/>
</idPkg:Graphic>
` },
    { name: 'Resources/Fonts.xml', data: `${XML_DECL}
<idPkg:Fonts xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
${fonts}
</idPkg:Fonts>
` },
    { name: 'Resources/Styles.xml', data: `${XML_DECL}
<idPkg:Styles xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
  <RootCharacterStyleGroup Self="u_cs_root">
    <CharacterStyle Self="${NONE_CHAR}" Name="$ID/[None]"/>
  </RootCharacterStyleGroup>
  <RootParagraphStyleGroup Self="u_ps_root">
    <ParagraphStyle Self="${NORMAL_PARA}" Name="$ID/NormalParagraphStyle"/>
${Object.entries(doc.paragraphStyles).map(([k, s]) => paragraphStyleXml(k, s)).join('\n')}
  </RootParagraphStyleGroup>
</idPkg:Styles>
` },
    { name: 'Resources/Preferences.xml', data: `${XML_DECL}
<idPkg:Preferences xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
  <DocumentPreference PageHeight="${num(H)}" PageWidth="${num(W)}" PagesPerDocument="${n}" FacingPages="false" DocumentBleedTopOffset="0" DocumentBleedBottomOffset="0" DocumentBleedInsideOrLeftOffset="0" DocumentBleedOutsideOrRightOffset="0" PageBinding="LeftToRightBinding"/>
</idPkg:Preferences>
` },
    { name: 'XML/Tags.xml', data: `${XML_DECL}
<idPkg:Tags xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
  <XMLTag Self="XMLTag/Root" Name="Root"/>
</idPkg:Tags>
` },
    { name: 'XML/BackingStory.xml', data: `${XML_DECL}
<idPkg:BackingStory xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
  <XmlStory Self="u_backing">
    <XMLElement Self="u_backing_root" MarkupTag="XMLTag/Root"/>
  </XmlStory>
</idPkg:BackingStory>
` },
    { name: `MasterSpreads/MasterSpread_${MASTER}.xml`, data: `${XML_DECL}
<idPkg:MasterSpread xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
  <MasterSpread Self="${MASTER}" NamePrefix="A" BaseName="Master" ShowMasterItems="true" PageCount="1" ItemTransform="1 0 0 1 0 0">
    <Page Self="${MASTER}p1" GeometricBounds="0 0 ${num(H)} ${num(W)}" ItemTransform="1 0 0 1 0 0" Name="A" AppliedMaster="n">
      <MarginPreference ColumnCount="1" ColumnGutter="12" Top="0" Bottom="0" Left="0" Right="0" ColumnDirection="Horizontal"/>
    </Page>
  </MasterSpread>
</idPkg:MasterSpread>
` },
    ...spreads,
    ...stories,
  ]
  return parts
}

/** frame document → .idml 바이트(Uint8Array) */
export function frameDocToIdml(doc) {
  return buildStoredZip([{ name: 'mimetype', data: MIMETYPE }, ...frameDocToIdmlParts(doc)])
}
