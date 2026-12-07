import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveFontFile, readFontCommand } from '../../src/export/idml/fontMap.js'

test('font file names become installed family + style names', () => {
  assert.deepEqual(resolveFontFile('NotoSerifKR-Light.ttf'), { family: 'Noto Serif KR', style: 'Light', known: true })
  assert.deepEqual(resolveFontFile('NotoSerif-Regular'), { family: 'Noto Serif KR', style: 'Regular', known: true })
  assert.deepEqual(resolveFontFile('Pretendard-SemiBold.otf'), { family: 'Pretendard', style: 'SemiBold', known: true })
  assert.deepEqual(resolveFontFile('UnBatangBold.ttf'), { family: 'UnBatang', style: 'Bold', known: true })
  assert.equal(resolveFontFile('UnDotum.ttf').family, 'UnDotum')
  assert.equal(resolveFontFile('hline.ttf').family, 'Baekmuk Headline')
  assert.equal(resolveFontFile('Mystery-Bold').known, false)
})

test('setmainfont options give the real regular and bold weights', () => {
  const sty = String.raw`\setmainfont{NotoSerifKR}[Path=./fonts/,Extension=.ttf,UprightFont=NotoSerifKR-Light,BoldFont=NotoSerifKR-SemiBold]`
  assert.deepEqual(readFontCommand(sty, 'setmainfont'), {
    family: 'Noto Serif KR', regularStyle: 'Light', boldStyle: 'SemiBold', known: true, name: 'NotoSerifKR',
  })
})

test('hangul-only font is read from setmainhangulfont', () => {
  const sty = String.raw`\ifdefined\setmainhangulfont\setmainhangulfont{UnBatang.ttf}[BoldFont=UnBatangBold.ttf,Script=Hangul]\fi`
  const r = readFontCommand(sty, 'setmainhangulfont')
  assert.equal(r.family, 'UnBatang')
  assert.equal(r.regularStyle, 'Regular')
  assert.equal(r.boldStyle, 'Bold')
})

test('missing command returns null', () => {
  assert.equal(readFontCommand('', 'setmainfont'), null)
})
