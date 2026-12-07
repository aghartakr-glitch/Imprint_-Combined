// 중간 문서 모델(IR, schemaVersion 1)
//
// LLM이 만든 결과를 렌더러에 넘기기 전에 거치는 구조화된 문서 표현입니다.
// 미리보기(LaTeX)와 내보내기(IDML)가 같은 모델을 읽는 것이 목표입니다.
// 이 파일은 브라우저와 Node 양쪽에서 돌아야 하므로 DOM/Node 전용 API를 쓰지 않습니다.
//
// 단위는 모두 pt(포인트)입니다. IDML 기하값과 같은 단위입니다.
// 주의: TeX pt(1/72.27in)와 InDesign pt(1/72in)는 다르므로 LaTeX 값을 그대로 옮기면 약 0.4% 어긋납니다.
// 이 변환은 렌더러 쪽에서 처리하고, 모델에는 항상 InDesign 기준 pt를 저장합니다.

export const MODEL_SCHEMA_VERSION = 1

// 현재 지원하는 블록 종류. 제목, 각주, 그림 등은 다음 단계에서 추가합니다.
export const SUPPORTED_BLOCK_TYPES = Object.freeze(['paragraph'])

const JUSTIFICATIONS = Object.freeze([
  'left', 'center', 'right', 'justify',
])

// 글자 위치(첨자). 각주 번호 등에 씁니다.
const POSITIONS = Object.freeze(['superscript'])

// 내장 견본. 모델의 colors에 같은 이름이 있으면 모델 값이 우선합니다. CMYK 0~100.
export const BUILTIN_COLORS = Object.freeze({
  Black: [0, 0, 0, 100],
  Paper: [0, 0, 0, 0],
})

// 스타일·색 이름은 IDML 식별자(Self)와 이름 속성에 그대로 들어가므로 제한합니다.
const STYLE_NAME_RE = /^[\p{L}\p{N} _.-]{1,60}$/u

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v)
}

function isNonNegative(v) {
  return isFiniteNumber(v) && v >= 0
}

function isPositive(v) {
  return isFiniteNumber(v) && v > 0
}

function pushIf(errors, cond, msg) {
  if (!cond) errors.push(msg)
}

function validatePage(page, errors) {
  if (!page || typeof page !== 'object') {
    errors.push('page: 객체가 필요합니다')
    return
  }
  pushIf(errors, isPositive(page.widthPt), 'page.widthPt: 양수여야 합니다')
  pushIf(errors, isPositive(page.heightPt), 'page.heightPt: 양수여야 합니다')

  const m = page.marginsPt
  if (!m || typeof m !== 'object') {
    errors.push('page.marginsPt: 객체가 필요합니다')
  } else {
    for (const k of ['top', 'bottom', 'inside', 'outside']) {
      pushIf(errors, isNonNegative(m[k]), `page.marginsPt.${k}: 0 이상의 수여야 합니다`)
    }
    if (isPositive(page.widthPt) && isNonNegative(m.inside) && isNonNegative(m.outside)) {
      pushIf(errors, m.inside + m.outside < page.widthPt, 'page.marginsPt: 좌우 여백이 쪽 너비를 넘습니다')
    }
    if (isPositive(page.heightPt) && isNonNegative(m.top) && isNonNegative(m.bottom)) {
      pushIf(errors, m.top + m.bottom < page.heightPt, 'page.marginsPt: 상하 여백이 쪽 높이를 넘습니다')
    }
  }

  pushIf(errors, page.pageCount === undefined || (Number.isInteger(page.pageCount) && page.pageCount >= 1), 'page.pageCount: 1 이상의 정수여야 합니다')
  pushIf(errors, page.runningHead === undefined || typeof page.runningHead === 'string', 'page.runningHead: 문자열이어야 합니다')
  const c = page.columns
  if (!c || typeof c !== 'object') {
    errors.push('page.columns: 객체가 필요합니다')
  } else {
    pushIf(errors, Number.isInteger(c.count) && c.count >= 1, 'page.columns.count: 1 이상의 정수여야 합니다')
    pushIf(errors, isNonNegative(c.gutterPt), 'page.columns.gutterPt: 0 이상의 수여야 합니다')
  }
}

function knownColorNames(model) {
  return new Set([...Object.keys(BUILTIN_COLORS), ...Object.keys(model.colors ?? {})])
}

function validateParagraphStyle(name, style, colorNames, errors) {
  const p = `styles.paragraph.${name}`
  if (!STYLE_NAME_RE.test(name)) {
    errors.push(`${p}: 스타일 이름에 쓸 수 없는 문자가 있거나 너무 깁니다`)
  }
  if (!style || typeof style !== 'object') {
    errors.push(`${p}: 객체가 필요합니다`)
    return
  }
  pushIf(errors, typeof style.fontFamily === 'string' && style.fontFamily.length > 0, `${p}.fontFamily: 글꼴 이름이 필요합니다`)
  pushIf(errors, style.fontStyle === undefined || typeof style.fontStyle === 'string', `${p}.fontStyle: 문자열이어야 합니다`)
  pushIf(errors, isPositive(style.sizePt), `${p}.sizePt: 양수여야 합니다`)
  pushIf(errors, isPositive(style.leadingPt), `${p}.leadingPt: 양수여야 합니다`)
  pushIf(errors, style.spaceBeforePt === undefined || isNonNegative(style.spaceBeforePt), `${p}.spaceBeforePt: 0 이상이어야 합니다`)
  pushIf(errors, style.spaceAfterPt === undefined || isNonNegative(style.spaceAfterPt), `${p}.spaceAfterPt: 0 이상이어야 합니다`)
  pushIf(
    errors,
    style.justification === undefined || JUSTIFICATIONS.includes(style.justification),
    `${p}.justification: ${JUSTIFICATIONS.join(' | ')} 중 하나여야 합니다`,
  )
  pushIf(errors, style.color === undefined || colorNames.has(style.color), `${p}.color: 정의되지 않은 색 "${style.color}"`)
  pushIf(errors, style.leftIndentPt === undefined || isNonNegative(style.leftIndentPt), `${p}.leftIndentPt: 0 이상이어야 합니다`)
  pushIf(errors, style.rightIndentPt === undefined || isNonNegative(style.rightIndentPt), `${p}.rightIndentPt: 0 이상이어야 합니다`)
}

function validateStyles(model, errors) {
  const styles = model.styles
  if (!styles || typeof styles !== 'object') {
    errors.push('styles: 객체가 필요합니다')
    return
  }
  const para = styles.paragraph
  if (!para || typeof para !== 'object' || Object.keys(para).length === 0) {
    errors.push('styles.paragraph: 단락 스타일이 최소 하나 필요합니다')
    return
  }
  const colorNames = knownColorNames(model)
  for (const [name, style] of Object.entries(para)) {
    validateParagraphStyle(name, style, colorNames, errors)
  }
}

function validateColors(colors, errors) {
  if (colors === undefined) return
  if (!colors || typeof colors !== 'object') {
    errors.push('colors: { 이름: [C, M, Y, K] } 객체여야 합니다')
    return
  }
  for (const [name, cmyk] of Object.entries(colors)) {
    if (!STYLE_NAME_RE.test(name)) {
      errors.push(`colors.${name}: 색 이름에 쓸 수 없는 문자가 있습니다`)
    }
    const ok = Array.isArray(cmyk) && cmyk.length === 4 && cmyk.every((v) => isFiniteNumber(v) && v >= 0 && v <= 100)
    pushIf(errors, ok, `colors.${name}: [C, M, Y, K] 각 값은 0~100이어야 합니다`)
  }
}

function validateBlocks(blocks, styles, errors) {
  if (!Array.isArray(blocks)) {
    errors.push('blocks: 배열이어야 합니다')
    return
  }
  blocks.forEach((block, i) => {
    const p = `blocks[${i}]`
    if (!block || typeof block !== 'object') {
      errors.push(`${p}: 객체가 필요합니다`)
      return
    }
    if (!SUPPORTED_BLOCK_TYPES.includes(block.type)) {
      errors.push(`${p}.type: 지원하지 않는 블록 종류 "${block.type}"`)
      return
    }
    // paragraph
    const styleName = block.style
    if (!styles?.paragraph || !Object.hasOwn(styles.paragraph, styleName)) {
      errors.push(`${p}.style: 정의되지 않은 단락 스타일 "${styleName}"`)
    }
    if (!Array.isArray(block.runs) || block.runs.length === 0) {
      errors.push(`${p}.runs: 한 개 이상의 텍스트 런이 필요합니다`)
      return
    }
    block.runs.forEach((run, j) => {
      const rp = `${p}.runs[${j}]`
      if (!run || typeof run.text !== 'string') {
        errors.push(`${rp}.text: 문자열이어야 합니다`)
        return
      }
      if (/[\r\n]/.test(run.text)) {
        errors.push(`${rp}.text: 줄바꿈은 블록 단위로 나눠 주세요`)
      }
      if (run.characterStyle !== undefined) {
        const cs = styles.character?.[run.characterStyle]
        if (!cs) errors.push(`${rp}.characterStyle: 정의되지 않은 글자 스타일 "${run.characterStyle}"`)
      }
    })
  })
}

function validateCharacterStyles(model, errors) {
  const character = model.styles?.character
  if (character === undefined) return
  if (!character || typeof character !== 'object') {
    errors.push('styles.character: 객체여야 합니다')
    return
  }
  const colorNames = knownColorNames(model)
  for (const [name, style] of Object.entries(character)) {
    const p = `styles.character.${name}`
    if (!STYLE_NAME_RE.test(name)) {
      errors.push(`${p}: 스타일 이름에 쓸 수 없는 문자가 있습니다`)
    }
    if (!style || typeof style !== 'object') {
      errors.push(`${p}: 객체가 필요합니다`)
      continue
    }
    pushIf(errors, style.fontFamily === undefined || typeof style.fontFamily === 'string', `${p}.fontFamily: 문자열이어야 합니다`)
    pushIf(errors, style.fontStyle === undefined || typeof style.fontStyle === 'string', `${p}.fontStyle: 문자열이어야 합니다`)
    pushIf(errors, style.sizePt === undefined || isPositive(style.sizePt), `${p}.sizePt: 양수여야 합니다`)
    pushIf(errors, style.color === undefined || colorNames.has(style.color), `${p}.color: 정의되지 않은 색 "${style.color}"`)
    pushIf(errors, style.position === undefined || POSITIONS.includes(style.position), `${p}.position: ${POSITIONS.join(' | ')} 중 하나여야 합니다`)
  }
}

/**
 * 모델을 검사합니다. 오류 목록을 돌려주며, 비어 있으면 통과입니다.
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validateModel(model) {
  const errors = []
  if (!model || typeof model !== 'object') {
    return { ok: false, errors: ['model: 객체가 필요합니다'] }
  }
  pushIf(errors, model.schemaVersion === MODEL_SCHEMA_VERSION, `schemaVersion: ${MODEL_SCHEMA_VERSION}이어야 합니다`)
  validatePage(model.page, errors)
  validateColors(model.colors, errors)
  validateStyles(model, errors)
  validateCharacterStyles(model, errors)
  validateBlocks(model.blocks, model.styles, errors)
  return { ok: errors.length === 0, errors }
}

/** 검사에 실패하면 모든 오류를 담은 Error를 던집니다. */
export function assertValidModel(model) {
  const { ok, errors } = validateModel(model)
  if (!ok) {
    const err = new Error(`문서 모델 검증 실패:\n- ${errors.join('\n- ')}`)
    err.details = errors
    throw err
  }
  return model
}
