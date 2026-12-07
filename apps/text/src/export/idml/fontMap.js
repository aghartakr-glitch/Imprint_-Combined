// Imprint(.sty)의 글꼴 지정 → InDesign이 찾는 "설치된 패밀리 이름 + 스타일 이름".
// IDML은 글꼴 파일을 싣지 않고 이름만 적습니다. 이름이 어긋나면 InDesign이 대체 글꼴로 엽니다.
// 지원 목록은 src/styFonts.js 의 SERIF_FONTS / SANS_FONTS 와 맞춥니다. 목록에 없는 이름은 그대로 씁니다.

// 파일 이름 앞부분(소문자, 확장자·굵기 뺀 것) → InDesign 패밀리 이름
const FAMILY_BY_STEM = Object.freeze({
  notoserif: 'Noto Serif KR',
  notoserifkr: 'Noto Serif KR',
  notosans: 'Noto Sans KR',
  notosanskr: 'Noto Sans KR',
  pretendard: 'Pretendard',
  nanummyeongjo: 'NanumMyeongjo',
  // TeX Live 기본 한글 폰트(un-fonts)와 백묵은 파일 이름이 곧 패밀리 이름입니다.
  unbatang: 'UnBatang',
  undotum: 'UnDotum',
  ungraphic: 'UnGraphic',
  undinaru: 'UnDinaru',
  ungungseo: 'UnGungseo',
  unpilgi: 'UnPilgi',
  unpen: 'UnPen',
  unyetgul: 'UnYetgul',
  unshinmun: 'UnShinmun',
  batang: 'Baekmuk Batang',
  gulim: 'Baekmuk Gulim',
  hline: 'Baekmuk Headline',
})

// 파일 이름 뒤쪽 굵기 → InDesign 스타일 이름
const STYLE_BY_TOKEN = Object.freeze({
  thin: 'Thin',
  extralight: 'ExtraLight',
  light: 'Light',
  regular: 'Regular',
  medium: 'Medium',
  semibold: 'SemiBold',
  bold: 'Bold',
  extrabold: 'ExtraBold',
  black: 'Black',
})

const stripExt = (s) => s.replace(/\.(ttf|otf|ttc)$/i, '')

// "NotoSerifKR-Light" → { family:'Noto Serif KR', style:'Light' }
// "UnBatangBold"     → { family:'UnBatang', style:'Bold' }
// "UnBatang"         → { family:'UnBatang', style:'Regular' }
export function resolveFontFile(file) {
  const stem = stripExt(String(file).trim())
  let base = stem
  let token = ''
  const dash = stem.lastIndexOf('-')
  if (dash > 0) {
    base = stem.slice(0, dash)
    token = stem.slice(dash + 1)
  } else if (/bold$/i.test(stem) && FAMILY_BY_STEM[stem.replace(/bold$/i, '').toLowerCase()]) {
    base = stem.replace(/bold$/i, '')
    token = 'Bold'
  }
  const key = base.toLowerCase()
  const style = STYLE_BY_TOKEN[token.toLowerCase()] ?? 'Regular'
  return { family: FAMILY_BY_STEM[key] ?? base, style, known: key in FAMILY_BY_STEM }
}

// \setmainfont / \setsansfont 한 줄에서 쓰는 패밀리와 보통·굵은 스타일을 읽습니다.
//   \setmainfont{NotoSerifKR}[Path=./fonts/,Extension=.ttf,UprightFont=NotoSerifKR-Light,BoldFont=NotoSerifKR-SemiBold]
// 옵션이 없으면 { 이름의 패밀리, Regular, Bold } 로 둡니다.
export function readFontCommand(sty, command) {
  const re = new RegExp(`\\\\${command}\\{([^}]+)\\}\\s*(?:\\[([^\\]]*)\\])?`)
  const m = re.exec(sty)
  if (!m) return null
  const name = m[1].trim()
  const opts = m[2] ?? ''
  const ext = /Extension\s*=\s*(\.\w+)/.exec(opts)?.[1] ?? ''
  const opt = (key) => new RegExp(`${key}\\s*=\\s*([^,\\]\\s]+)`).exec(opts)?.[1]
  const upright = opt('UprightFont')
  const bold = opt('BoldFont')
  // 이름만 있는 경우(파일명에 확장자가 들어 있는 한글 폰트 포함)
  const regular = upright ? resolveFontFile(upright + ext) : resolveFontFile(name)
  const boldRes = bold ? resolveFontFile(bold + (/\.\w+$/.test(bold) ? '' : ext)) : null
  return {
    family: regular.family,
    regularStyle: regular.style,
    boldStyle: boldRes ? boldRes.style : 'Bold',
    known: regular.known,
    name,
  }
}
