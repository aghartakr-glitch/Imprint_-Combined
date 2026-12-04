# Font Curation & Registry Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `FONT_REGISTRY` to `src/core/fontRegistry.js` describing 35 curated fonts (21 English + 14 Korean) with real visual-character metadata (classification, mood, genres, role restrictions, title-length fit, fallback), copy the 8 missing physical font files into `assets/fonts/`, and prove every registry entry points to a real file on disk.

**Architecture:** Purely additive change. `FONT_REGISTRY` is a new, parallel export — the existing `FONT_CHOICES_EN`/`FONT_CHOICES_KR`/`FONT_CHOICE_EN_NAMES`/`FONT_CHOICE_KR_NAMES` exports and every file that imports them (`resolveParams.js`) are left untouched, so the current pipeline cannot regress. Later phases (role-based rendering, AI selection, family-count validation) will consume `FONT_REGISTRY`; this phase only builds and verifies the data.

**Tech Stack:** Plain ESM JavaScript (Node), no test framework — this repo's tests are plain `.mjs` scripts run with `node` and asserted with `node:assert` (see `tests/generate.test.mjs` for the established pattern: a local `t(name, fn)` helper that runs `fn()`, increments a pass counter, and logs `✓ name`).

---

## File Structure

- **Modify:** `assets/fonts/` — copy 8 physical font files in from `Fonts/Korean/...` (source library). No renaming needed except two files (see Task 1).
- **Modify:** `src/core/fontRegistry.js` — add `FONT_REGISTRY` object (35 entries) + `FONT_REGISTRY_EN_IDS`/`FONT_REGISTRY_KR_IDS` arrays, keep all existing exports as-is.
- **Create:** `tests/fontRegistry.test.mjs` — verifies every entry's required fields and that every referenced file exists in `assets/fonts/`.
- **Modify:** `package.json:13` — append the new test file to the `"test"` script.

---

## Task 1: Copy missing physical font files into `assets/fonts/`

Everything except 5 font families already exists in `assets/fonts/` (confirmed by directory listing). These 5 need copying (8 files total) — do **not** copy anything else, the rest is already present.

**Files:**
- Copy: `Fonts/Korean/Hahmlet/static/Hahmlet-Regular.ttf` → `assets/fonts/Hahmlet-Regular.ttf`
- Copy: `Fonts/Korean/Hahmlet/static/Hahmlet-Bold.ttf` → `assets/fonts/Hahmlet-Bold.ttf`
- Copy: `Fonts/Korean/나눔 글꼴/나눔명조/NanumFontSetup_OTF_MYUNGJO/NanumMyeongjo.otf` → `assets/fonts/NanumMyeongjo-Regular.otf`
- Copy: `Fonts/Korean/나눔 글꼴/나눔명조/NanumFontSetup_OTF_MYUNGJO/NanumMyeongjoBold.otf` → `assets/fonts/NanumMyeongjo-Bold.otf`
- Copy: `Fonts/Korean/Black_Han_Sans/BlackHanSans-Regular.ttf` → `assets/fonts/BlackHanSans-Regular.ttf`
- Copy: `Fonts/Korean/Kirang_Haerang/KirangHaerang-Regular.ttf` → `assets/fonts/KirangHaerang-Regular.ttf`
- Copy: `Fonts/Korean/나눔 글꼴/D2coding/D2CodingLigature/D2Coding-Ver1.3.2-20180524-ligature.ttf` → `assets/fonts/D2Coding-Regular.ttf`
- Copy: `Fonts/Korean/나눔 글꼴/D2coding/D2CodingLigature/D2CodingBold-Ver1.3.2-20180524-ligature.ttf` → `assets/fonts/D2Coding-Bold.ttf`

- [ ] **Step 1: Run the copy commands (PowerShell)**

```powershell
$root = 'C:\Users\mjungpk\Desktop\Imprint(Cover)'
Copy-Item "$root\Fonts\Korean\Hahmlet\static\Hahmlet-Regular.ttf" "$root\assets\fonts\Hahmlet-Regular.ttf"
Copy-Item "$root\Fonts\Korean\Hahmlet\static\Hahmlet-Bold.ttf" "$root\assets\fonts\Hahmlet-Bold.ttf"
Copy-Item "$root\Fonts\Korean\나눔 글꼴\나눔명조\NanumFontSetup_OTF_MYUNGJO\NanumMyeongjo.otf" "$root\assets\fonts\NanumMyeongjo-Regular.otf"
Copy-Item "$root\Fonts\Korean\나눔 글꼴\나눔명조\NanumFontSetup_OTF_MYUNGJO\NanumMyeongjoBold.otf" "$root\assets\fonts\NanumMyeongjo-Bold.otf"
Copy-Item "$root\Fonts\Korean\Black_Han_Sans\BlackHanSans-Regular.ttf" "$root\assets\fonts\BlackHanSans-Regular.ttf"
Copy-Item "$root\Fonts\Korean\Kirang_Haerang\KirangHaerang-Regular.ttf" "$root\assets\fonts\KirangHaerang-Regular.ttf"
Copy-Item "$root\Fonts\Korean\나눔 글꼴\D2coding\D2CodingLigature\D2Coding-Ver1.3.2-20180524-ligature.ttf" "$root\assets\fonts\D2Coding-Regular.ttf"
Copy-Item "$root\Fonts\Korean\나눔 글꼴\D2coding\D2CodingLigature\D2CodingBold-Ver1.3.2-20180524-ligature.ttf" "$root\assets\fonts\D2Coding-Bold.ttf"
```

- [ ] **Step 2: Verify all 8 files landed**

Run:
```powershell
Get-ChildItem 'C:\Users\mjungpk\Desktop\Imprint(Cover)\assets\fonts' | Where-Object { $_.Name -match 'Hahmlet|NanumMyeongjo|BlackHanSans|KirangHaerang|D2Coding' } | Select-Object Name
```
Expected: 8 lines — `Hahmlet-Regular.ttf`, `Hahmlet-Bold.ttf`, `NanumMyeongjo-Regular.otf`, `NanumMyeongjo-Bold.otf`, `BlackHanSans-Regular.ttf`, `KirangHaerang-Regular.ttf`, `D2Coding-Regular.ttf`, `D2Coding-Bold.ttf`

- [ ] **Step 3: Commit**

```bash
git add assets/fonts/Hahmlet-Regular.ttf assets/fonts/Hahmlet-Bold.ttf assets/fonts/NanumMyeongjo-Regular.otf assets/fonts/NanumMyeongjo-Bold.otf assets/fonts/BlackHanSans-Regular.ttf assets/fonts/KirangHaerang-Regular.ttf assets/fonts/D2Coding-Regular.ttf assets/fonts/D2Coding-Bold.ttf
git commit -m "Add missing font files for font registry expansion (Hahmlet, Nanum Myeongjo, Black Han Sans, Kirang Haerang, D2 Coding)"
```

---

## Task 2: Write the failing test for `FONT_REGISTRY` structure

**Files:**
- Test: `tests/fontRegistry.test.mjs` (create)

- [ ] **Step 1: Write the test file**

```js
// 폰트 레지스트리 검증 (node tests/fontRegistry.test.mjs)
import assert from 'node:assert'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FONT_REGISTRY, FONT_REGISTRY_EN_IDS, FONT_REGISTRY_KR_IDS } from '../src/core/fontRegistry.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const FONTS_DIR = join(ROOT, 'assets', 'fonts')
let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✓ ${name}`) }

const REQUIRED_FIELDS = [
  'font_id', 'script', 'files', 'classification', 'mood', 'genres',
  'roles_allowed', 'roles_banned', 'title_length_fit', 'fallback_font_id', 'license_status',
]

t('FONT_REGISTRY has exactly 35 entries', () => {
  assert.equal(Object.keys(FONT_REGISTRY).length, 35)
})

t('FONT_REGISTRY_EN_IDS has 21 entries, FONT_REGISTRY_KR_IDS has 14', () => {
  assert.equal(FONT_REGISTRY_EN_IDS.length, 21)
  assert.equal(FONT_REGISTRY_KR_IDS.length, 14)
})

t('every entry key matches its own font_id', () => {
  for (const [key, entry] of Object.entries(FONT_REGISTRY)) {
    assert.equal(entry.font_id, key, `key ${key} does not match font_id ${entry.font_id}`)
  }
})

t('every entry has all required fields', () => {
  for (const [id, entry] of Object.entries(FONT_REGISTRY)) {
    for (const field of REQUIRED_FIELDS) {
      assert.ok(field in entry, `${id} is missing field "${field}"`)
    }
  }
})

t('every entry has script "en" or "kr"', () => {
  for (const [id, entry] of Object.entries(FONT_REGISTRY)) {
    assert.ok(['en', 'kr'].includes(entry.script), `${id} has invalid script "${entry.script}"`)
  }
})

t('every entry has license_status "confirmed"', () => {
  for (const [id, entry] of Object.entries(FONT_REGISTRY)) {
    assert.equal(entry.license_status, 'confirmed', `${id} has license_status "${entry.license_status}"`)
  }
})

t('every entry mood/genres/roles_allowed/roles_banned are non-empty-or-empty arrays', () => {
  for (const [id, entry] of Object.entries(FONT_REGISTRY)) {
    assert.ok(Array.isArray(entry.mood), `${id}.mood is not an array`)
    assert.ok(Array.isArray(entry.genres), `${id}.genres is not an array`)
    assert.ok(Array.isArray(entry.roles_allowed) && entry.roles_allowed.length > 0, `${id}.roles_allowed must be a non-empty array`)
    assert.ok(Array.isArray(entry.roles_banned), `${id}.roles_banned is not an array`)
  }
})

t('every entry files.regular file exists on disk', () => {
  for (const [id, entry] of Object.entries(FONT_REGISTRY)) {
    const { file, ext } = entry.files.regular
    const path = join(FONTS_DIR, `${file}.${ext}`)
    assert.ok(existsSync(path), `${id}.files.regular points to missing file: ${path}`)
  }
})

t('every entry files.bold (when not null) exists on disk', () => {
  for (const [id, entry] of Object.entries(FONT_REGISTRY)) {
    if (entry.files.bold === null) continue
    const { file, ext } = entry.files.bold
    const path = join(FONTS_DIR, `${file}.${ext}`)
    assert.ok(existsSync(path), `${id}.files.bold points to missing file: ${path}`)
  }
})

t('every fallback_font_id (when not null) points to an existing entry', () => {
  for (const [id, entry] of Object.entries(FONT_REGISTRY)) {
    if (entry.fallback_font_id === null) continue
    assert.ok(FONT_REGISTRY[entry.fallback_font_id], `${id}.fallback_font_id "${entry.fallback_font_id}" does not exist in FONT_REGISTRY`)
  }
})

console.log(`\n${pass} passed`)
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tests/fontRegistry.test.mjs`
Expected: FAIL with an import error — `FONT_REGISTRY` is not exported from `../src/core/fontRegistry.js` (it doesn't exist yet).

---

## Task 3: Implement `FONT_REGISTRY` in `src/core/fontRegistry.js`

**Files:**
- Modify: `src/core/fontRegistry.js` (append after the existing `FONT_CHOICE_KR_NAMES` export, do not remove or change anything above)

- [ ] **Step 1: Append the registry**

Add this to the end of `src/core/fontRegistry.js`:

```js
// =====================================================================
// FONT_REGISTRY — 표지 제목/부제/저자용 서체를 실제 시각적 성격·장르·역할
// 기준으로 큐레이션한 레지스트리(대분류 sans/serif가 아닌 폰트별 메타데이터).
// 사용자 제공 지시문(Imprint_Font_Selection_Instruction.md) 기준 큐레이션,
// docs/superpowers/specs/2026-07-20-font-curation-registry-design.md 참조.
// AI(2단계 이후)는 font_id만 선택하며, 실제 파일 경로는 이 레지스트리가 매핑한다.
// =====================================================================
export const FONT_REGISTRY = {
  // ── 영문 21종 ──────────────────────────────────────────────────────
  helvetica_neue: {
    font_id: 'helvetica_neue', script: 'en',
    files: { regular: { file: 'HelveticaNeue-Regular', ext: 'otf' }, bold: { file: 'HelveticaNeue-Bold', ext: 'otf' } },
    classification: '고딕·네오그로테스크', mood: ['neutral', 'systematic', 'contemporary'],
    genres: ['디자인', '건축', '기업', '전시', '보고서'],
    roles_allowed: ['title', 'subtitle', 'author', 'publisher', 'body'], roles_banned: [],
    title_length_fit: 'any', fallback_font_id: 'gill_sans', license_status: 'confirmed',
  },
  futura: {
    font_id: 'futura', script: 'en',
    files: { regular: { file: 'Futura-Regular', ext: 'otf' }, bold: { file: 'Futura-Bold', ext: 'otf' } },
    classification: '고딕·기하학', mood: ['geometric', 'modernist'],
    genres: ['건축', '디자인', '예술', '기술', '모더니즘'],
    roles_allowed: ['title'], roles_banned: ['subtitle', 'author', 'publisher', 'body'],
    title_length_fit: 'short', fallback_font_id: 'helvetica_neue', license_status: 'confirmed',
  },
  gotham: {
    font_id: 'gotham', script: 'en',
    files: { regular: { file: 'Gotham-Regular', ext: 'otf' }, bold: { file: 'Gotham-Bold', ext: 'otf' } },
    classification: '고딕·기하학(도시적)', mood: ['urban', 'solid', 'contemporary'],
    genres: ['도시', '건축', '정치', '브랜딩', '비즈니스', '데이터'],
    roles_allowed: ['title', 'subtitle', 'author'], roles_banned: ['body'],
    title_length_fit: 'short', fallback_font_id: 'helvetica_neue', license_status: 'confirmed',
  },
  gill_sans: {
    font_id: 'gill_sans', script: 'en',
    files: { regular: { file: 'GillSans-Regular', ext: 'otf' }, bold: { file: 'GillSans-Bold', ext: 'otf' } },
    classification: '고딕·휴머니스트', mood: ['humanist', 'gentle', 'cultural'],
    genres: ['박물관', '문화', '교육', '문학', '역사', '전시'],
    roles_allowed: ['title', 'subtitle', 'author'], roles_banned: [],
    title_length_fit: 'any', fallback_font_id: 'helvetica_neue', license_status: 'confirmed',
  },
  news_gothic: {
    font_id: 'news_gothic', script: 'en',
    files: { regular: { file: 'NewsGothic-Regular', ext: 'otf' }, bold: { file: 'NewsGothic-Bold', ext: 'otf' } },
    classification: '고딕(신문)', mood: ['practical', 'narrow', 'editorial'],
    genres: ['신문', '다큐멘터리', '기록물', '인덱스', '전시'],
    roles_allowed: ['title', 'subtitle', 'author'], roles_banned: [],
    title_length_fit: 'long', fallback_font_id: 'franklin_gothic', license_status: 'confirmed',
  },
  baskerville: {
    font_id: 'baskerville', script: 'en',
    files: { regular: { file: 'Baskerville-Regular', ext: 'otf' }, bold: { file: 'Baskerville-Bold', ext: 'otf' } },
    classification: '명조·전이형', mood: ['authoritative', 'refined', 'classic'],
    genres: ['고전문학', '철학', '전기', '에세이', '고급교양서'],
    roles_allowed: ['title', 'subtitle', 'author'], roles_banned: ['body'],
    title_length_fit: 'short', fallback_font_id: 'garamond', license_status: 'confirmed',
  },
  didot: {
    font_id: 'didot', script: 'en',
    files: { regular: { file: 'Didot-Regular', ext: 'otf' }, bold: { file: 'Didot-Bold', ext: 'otf' } },
    classification: '명조·고대비', mood: ['elegant', 'high_contrast', 'fashion'],
    genres: ['패션', '사진', '문화', '예술', '럭셔리', '브랜드북'],
    roles_allowed: ['title', 'subtitle'], roles_banned: ['author', 'publisher', 'body'],
    title_length_fit: 'short', fallback_font_id: 'baskerville', license_status: 'confirmed',
  },
  garamond: {
    font_id: 'garamond', script: 'en',
    files: { regular: { file: 'AGaramond-Regular', ext: 'otf' }, bold: { file: 'AGaramond-Bold', ext: 'otf' } },
    classification: '명조·올드스타일', mood: ['classic', 'literary', 'gentle'],
    genres: ['문학', '소설', '인문', '역사', '예술'],
    roles_allowed: ['title', 'subtitle', 'author', 'body'], roles_banned: [],
    title_length_fit: 'any', fallback_font_id: 'kr_serif', license_status: 'confirmed',
  },
  univers: {
    font_id: 'univers', script: 'en',
    files: { regular: { file: 'Univers', ext: 'otf' }, bold: { file: 'Univers-Bold', ext: 'otf' } },
    classification: '고딕·스위스', mood: ['systematic', 'precise', 'swiss'],
    genres: ['건축', '전시', '디자인', '정보시스템', '기업', '교통'],
    roles_allowed: ['title', 'subtitle', 'author', 'publisher'], roles_banned: [],
    title_length_fit: 'any', fallback_font_id: 'helvetica_neue', license_status: 'confirmed',
  },
  franklin_gothic: {
    font_id: 'franklin_gothic', script: 'en',
    files: { regular: { file: 'FranklinGothicLT-Book', ext: 'otf' }, bold: { file: 'FranklinGothicLT-Demi', ext: 'otf' } },
    classification: '고딕(헤드라인)', mood: ['strong', 'headline'],
    genres: ['뉴스', '정치', '스포츠', '역사', '사회문제'],
    roles_allowed: ['title'], roles_banned: ['subtitle', 'author', 'publisher', 'body'],
    title_length_fit: 'short', fallback_font_id: 'news_gothic', license_status: 'confirmed',
  },
  times: {
    font_id: 'times', script: 'en',
    files: { regular: { file: 'Times-Roman', ext: 'otf' }, bold: { file: 'Times-Bold', ext: 'otf' } },
    classification: '명조(학술/전통)', mood: ['traditional', 'institutional'],
    genres: ['논문', '법률', '역사', '신문', '학술', '제도적보고서'],
    roles_allowed: ['title', 'subtitle', 'author', 'body'], roles_banned: [],
    title_length_fit: 'any', fallback_font_id: 'garamond', license_status: 'confirmed',
  },
  times_europa: {
    font_id: 'times_europa', script: 'en',
    files: { regular: { file: 'TimesEuropa-Roman', ext: 'otf' }, bold: { file: 'TimesEuropa-Bold', ext: 'otf' } },
    classification: '명조(저널리즘)', mood: ['journalistic', 'bold_serif'],
    genres: ['저널리즘', '잡지', '시사', '논픽션', '보고서'],
    roles_allowed: ['title', 'subtitle', 'body'], roles_banned: ['author'],
    title_length_fit: 'any', fallback_font_id: 'times', license_status: 'confirmed',
  },
  lucida_bright: {
    font_id: 'lucida_bright', script: 'en',
    files: { regular: { file: 'LucidaBrightEF-Roman', ext: 'otf' }, bold: { file: 'LucidaBrightEF-DemiBold', ext: 'otf' } },
    classification: '명조(실용)', mood: ['solid', 'clear', 'practical'],
    genres: ['교육', '과학', '참고서', '매뉴얼', '전문서'],
    roles_allowed: ['title', 'subtitle', 'author'], roles_banned: ['publisher'],
    title_length_fit: 'medium', fallback_font_id: 'times', license_status: 'confirmed',
  },
  lucida_bright_narrow: {
    font_id: 'lucida_bright_narrow', script: 'en',
    files: { regular: { file: 'LucidaBrightNarEF-Roman', ext: 'otf' }, bold: { file: 'LucidaBrightNarEF-DeBol', ext: 'otf' } },
    classification: '명조(좁은 폭)', mood: ['narrow', 'dense'],
    genres: ['사전', '색인', '데이터북', '밀도높은보고서'],
    roles_allowed: ['title', 'subtitle'], roles_banned: ['author', 'publisher'],
    title_length_fit: 'long', fallback_font_id: 'lucida_bright', license_status: 'confirmed',
  },
  lucida_fax: {
    font_id: 'lucida_fax', script: 'en',
    files: { regular: { file: 'LucidaFaxEF-Roman', ext: 'otf' }, bold: { file: 'LucidaFaxEF-DemiBold', ext: 'otf' } },
    classification: '명조(사무적)', mood: ['businesslike', 'sturdy'],
    genres: ['비즈니스', '매뉴얼', '보고서', '기술문서'],
    roles_allowed: ['title', 'subtitle', 'author'], roles_banned: ['publisher'],
    title_length_fit: 'short', fallback_font_id: 'lucida_bright', license_status: 'confirmed',
  },
  lucida_mono: {
    font_id: 'lucida_mono', script: 'en',
    files: { regular: { file: 'LucidaMonoEF-Roman', ext: 'otf' }, bold: { file: 'LucidaMonoEF-Bold', ext: 'otf' } },
    classification: '모노(디지털)', mood: ['digital', 'technical'],
    genres: ['코딩', '데이터', 'AI', '아카이브', '디지털문화'],
    roles_allowed: ['title', 'body'], roles_banned: ['subtitle', 'author', 'publisher'],
    title_length_fit: 'short', fallback_font_id: 'd2_coding', license_status: 'confirmed',
  },
  lucida_typewriter: {
    font_id: 'lucida_typewriter', script: 'en',
    files: { regular: { file: 'LucidaTypewriterEF-Regular', ext: 'otf' }, bold: { file: 'LucidaTypewriterEF-Bold', ext: 'otf' } },
    classification: '모노(타자기)', mood: ['documentary', 'archival'],
    genres: ['서신', '기록', '다큐멘터리', '연구노트', '문학'],
    roles_allowed: ['title', 'subtitle'], roles_banned: ['author', 'publisher'],
    title_length_fit: 'short', fallback_font_id: 'lucida_mono', license_status: 'confirmed',
  },
  lucida_blackletter: {
    font_id: 'lucida_blackletter', script: 'en',
    files: { regular: { file: 'LucidaBlackletterEF', ext: 'otf' }, bold: null },
    classification: '블랙레터(중세)', mood: ['medieval', 'historic'],
    genres: ['중세사', '판타지', '종교사', '메탈', '고딕문화'],
    roles_allowed: ['title'], roles_banned: ['subtitle', 'author', 'publisher', 'body'],
    title_length_fit: 'short', fallback_font_id: 'baskerville', license_status: 'confirmed',
  },
  lucida_calligraphy: {
    font_id: 'lucida_calligraphy', script: 'en',
    files: { regular: { file: 'LucidaCalligraphyEF', ext: 'otf' }, bold: null },
    classification: '캘리그래피', mood: ['elegant', 'formal'],
    genres: ['클래식음악', '시', '예술', '럭셔리', '초대장형출판물'],
    roles_allowed: ['title'], roles_banned: ['subtitle', 'author', 'publisher', 'body'],
    title_length_fit: 'short', fallback_font_id: 'didot', license_status: 'confirmed',
  },
  lucida_casual: {
    font_id: 'lucida_casual', script: 'en',
    files: { regular: { file: 'LucidaCasualEF-Roman', ext: 'otf' }, bold: null },
    classification: '캐주얼', mood: ['friendly', 'handwritten'],
    genres: ['어린이', '취미', '생활', '여행', '친근한안내서'],
    roles_allowed: ['title', 'subtitle'], roles_banned: ['author', 'publisher', 'body'],
    title_length_fit: 'short', fallback_font_id: 'gill_sans', license_status: 'confirmed',
  },
  lucida_handwriting: {
    font_id: 'lucida_handwriting', script: 'en',
    files: { regular: { file: 'LucidaHandwritingEF', ext: 'otf' }, bold: null },
    classification: '필기체', mood: ['personal', 'emotional'],
    genres: ['회고록', '편지', '일기', '로맨스', '개인에세이'],
    roles_allowed: ['title'], roles_banned: ['subtitle', 'author', 'publisher', 'body'],
    title_length_fit: 'short', fallback_font_id: 'lucida_casual', license_status: 'confirmed',
  },

  // ── 한글 14종 ──────────────────────────────────────────────────────
  kr_sans: {
    font_id: 'kr_sans', script: 'kr',
    files: { regular: { file: 'Pretendard-Regular', ext: 'otf' }, bold: { file: 'Pretendard-Bold', ext: 'otf' } },
    classification: '고딕(중립)', mood: ['neutral', 'stable'],
    genres: ['일반논픽션', '기술', '보고서', '디자인', '정보서'],
    roles_allowed: ['title', 'subtitle', 'author', 'publisher', 'body'], roles_banned: [],
    title_length_fit: 'any', fallback_font_id: null, license_status: 'confirmed',
  },
  kr_serif: {
    font_id: 'kr_serif', script: 'kr',
    files: { regular: { file: 'KR-Serif-Regular', ext: 'ttf' }, bold: { file: 'KR-Serif-Bold', ext: 'ttf' } },
    classification: '명조', mood: ['neutral', 'literary'],
    genres: ['문학', '인문', '학술', '보고서'],
    roles_allowed: ['title', 'subtitle', 'author', 'publisher', 'body'], roles_banned: [],
    title_length_fit: 'any', fallback_font_id: null, license_status: 'confirmed',
  },
  ibm_plex_sans_kr: {
    font_id: 'ibm_plex_sans_kr', script: 'kr',
    files: { regular: { file: 'IBMPlexSansKR-Regular', ext: 'ttf' }, bold: { file: 'IBMPlexSansKR-Bold', ext: 'ttf' } },
    classification: '고딕(기술적)', mood: ['technical', 'human'],
    genres: ['AI', '과학', '데이터', '연구', '현대인문'],
    roles_allowed: ['title', 'subtitle', 'author', 'body'], roles_banned: [],
    title_length_fit: 'any', fallback_font_id: 'kr_sans', license_status: 'confirmed',
  },
  song_myung: {
    font_id: 'song_myung', script: 'kr',
    files: { regular: { file: 'SongMyung-Regular', ext: 'ttf' }, bold: null },
    classification: '디스플레이 명조(전통)', mood: ['traditional', 'brush_print'],
    genres: ['시집', '전통문화', '역사', '종교', '고전'],
    roles_allowed: ['title'], roles_banned: ['subtitle', 'author', 'publisher', 'body'],
    title_length_fit: 'short', fallback_font_id: 'kr_serif', license_status: 'confirmed',
  },
  hahmlet: {
    font_id: 'hahmlet', script: 'kr',
    files: { regular: { file: 'Hahmlet-Regular', ext: 'ttf' }, bold: { file: 'Hahmlet-Bold', ext: 'ttf' } },
    classification: '명조(가변 굵기)', mood: ['literary', 'variable'],
    genres: ['문학', '인문', '일반'],
    roles_allowed: ['title', 'subtitle', 'author', 'body'], roles_banned: [],
    title_length_fit: 'any', fallback_font_id: 'kr_serif', license_status: 'confirmed',
  },
  nanum_myeongjo: {
    font_id: 'nanum_myeongjo', script: 'kr',
    files: { regular: { file: 'NanumMyeongjo-Regular', ext: 'otf' }, bold: { file: 'NanumMyeongjo-Bold', ext: 'otf' } },
    classification: '명조(안정적, 학술)', mood: ['stable', 'academic'],
    genres: ['학술서', '교재', '보고서', '인문', '공공출판물'],
    roles_allowed: ['title', 'subtitle', 'author', 'body'], roles_banned: ['publisher'],
    title_length_fit: 'medium', fallback_font_id: 'kr_serif', license_status: 'confirmed',
  },
  gugi: {
    font_id: 'gugi', script: 'kr',
    files: { regular: { file: 'Gugi-Regular', ext: 'ttf' }, bold: null },
    classification: '디스플레이(SF/실험)', mood: ['geometric', 'retro_digital'],
    genres: ['게임', 'SF', '기술문화', '청소년', '실험디자인'],
    roles_allowed: ['title'], roles_banned: ['subtitle', 'author', 'publisher', 'body'],
    title_length_fit: 'short', fallback_font_id: 'ibm_plex_sans_kr', license_status: 'confirmed',
  },
  black_han_sans: {
    font_id: 'black_han_sans', script: 'kr',
    files: { regular: { file: 'BlackHanSans-Regular', ext: 'ttf' }, bold: null },
    classification: '고딕(강한 헤드라인)', mood: ['strong', 'headline'],
    genres: ['뉴스', '스포츠', '사회문제', '대중문화', '포스터형표지'],
    roles_allowed: ['title'], roles_banned: ['subtitle', 'author', 'publisher', 'body'],
    title_length_fit: 'short', fallback_font_id: 'kr_sans', license_status: 'confirmed',
  },
  kirang_haerang: {
    font_id: 'kirang_haerang', script: 'kr',
    files: { regular: { file: 'KirangHaerang-Regular', ext: 'ttf' }, bold: null },
    classification: '손글씨풍(친근)', mood: ['friendly', 'handwritten'],
    genres: ['생활', '공예', '친근한에세이'],
    roles_allowed: ['title', 'subtitle'], roles_banned: ['author', 'publisher', 'body'],
    title_length_fit: 'short', fallback_font_id: 'kr_sans', license_status: 'confirmed',
  },
  d2_coding: {
    font_id: 'd2_coding', script: 'kr',
    files: { regular: { file: 'D2Coding-Regular', ext: 'ttf' }, bold: { file: 'D2Coding-Bold', ext: 'ttf' } },
    classification: '모노(코드/데이터)', mood: ['technical', 'monospace'],
    genres: ['기술', '데이터', '아카이브'],
    roles_allowed: ['title', 'body'], roles_banned: ['subtitle', 'author', 'publisher'],
    title_length_fit: 'short', fallback_font_id: 'lucida_mono', license_status: 'confirmed',
  },
  diphylleia: {
    font_id: 'diphylleia', script: 'kr',
    files: { regular: { file: 'Diphylleia-Regular', ext: 'ttf' }, bold: null },
    classification: '디스플레이 명조(서정적)', mood: ['lyrical', 'delicate'],
    genres: ['시집', '에세이', '예술', '뷰티'],
    roles_allowed: ['title'], roles_banned: ['subtitle', 'author', 'publisher', 'body'],
    title_length_fit: 'short', fallback_font_id: 'kr_serif', license_status: 'confirmed',
  },
  sunflower: {
    font_id: 'sunflower', script: 'kr',
    // Sunflower에는 Regular 굵기가 없다(Light/Medium/Bold만 존재) — Medium을 기본으로 쓴다.
    files: { regular: { file: 'Sunflower-Medium', ext: 'ttf' }, bold: { file: 'Sunflower-Bold', ext: 'ttf' } },
    classification: '디스플레이 고딕(개성)', mood: ['soft', 'characterful'],
    genres: ['생활', '문화', '공예', '어린이'],
    roles_allowed: ['title', 'subtitle'], roles_banned: ['author', 'publisher', 'body'],
    title_length_fit: 'short', fallback_font_id: 'kr_sans', license_status: 'confirmed',
  },
  gmarket_sans: {
    font_id: 'gmarket_sans', script: 'kr',
    // Gmarket Sans에도 Regular 굵기가 없다(Light/Medium/Bold만 존재) — Medium을 기본으로 쓴다.
    files: { regular: { file: 'GmarketSansTTFMedium', ext: 'ttf' }, bold: { file: 'GmarketSansTTFBold', ext: 'ttf' } },
    classification: '고딕(기하학적 브랜드)', mood: ['geometric', 'brand'],
    genres: ['생활', '상업', '브랜드', '실용서'],
    roles_allowed: ['title', 'subtitle'], roles_banned: ['author', 'publisher', 'body'],
    title_length_fit: 'medium', fallback_font_id: 'kr_sans', license_status: 'confirmed',
  },
  do_hyeon: {
    font_id: 'do_hyeon', script: 'kr',
    files: { regular: { file: 'DoHyeon-Regular', ext: 'ttf' }, bold: null },
    classification: '디스플레이 고딕(굵고 복고)', mood: ['bold', 'retro'],
    genres: ['대중문화', '레트로', '청소년'],
    roles_allowed: ['title'], roles_banned: ['subtitle', 'author', 'publisher', 'body'],
    title_length_fit: 'short', fallback_font_id: 'black_han_sans', license_status: 'confirmed',
  },
}

export const FONT_REGISTRY_EN_IDS = Object.values(FONT_REGISTRY).filter((f) => f.script === 'en').map((f) => f.font_id)
export const FONT_REGISTRY_KR_IDS = Object.values(FONT_REGISTRY).filter((f) => f.script === 'kr').map((f) => f.font_id)
```

- [ ] **Step 2: Run the test to verify it passes**

Run: `node tests/fontRegistry.test.mjs`
Expected: PASS — `10 passed` (all `t()` blocks logged with ✓, no assertion errors)

If any `existsSync` assertion fails, re-check Task 1's copy step completed and the filename/extension in the failing entry matches exactly what's in `assets/fonts/`.

- [ ] **Step 3: Commit**

```bash
git add src/core/fontRegistry.js tests/fontRegistry.test.mjs
git commit -m "Add FONT_REGISTRY with 35 curated fonts (21 EN + 14 KR) and structural tests"
```

---

## Task 4: Wire the new test into the npm test script

**Files:**
- Modify: `package.json:13`

- [ ] **Step 1: Update the test script**

Change:
```json
"test": "node tests/resolveParams.test.mjs && node tests/generate.test.mjs && node tests/sheetRows.test.mjs",
```
To:
```json
"test": "node tests/resolveParams.test.mjs && node tests/generate.test.mjs && node tests/sheetRows.test.mjs && node tests/fontRegistry.test.mjs",
```

- [ ] **Step 2: Run the full suite**

Run: `npm test`
Expected: All four test files run and pass, no errors. The last block of output ends with `fontRegistry.test.mjs`'s `10 passed`.

- [ ] **Step 3: Commit**

```bash
git add package.json
git commit -m "Wire fontRegistry.test.mjs into the npm test script"
```

---

## Self-Review Notes

- **Spec coverage:** Every font in the approved 35-font list (21 EN + 14 KR, per user's final confirmation across the brainstorming turns) has a registry entry in Task 3. The spec's schema fields (`font_id`, `files`, `classification`, `mood`, `genres`, `roles_allowed`, `roles_banned`, `title_length_fit`, `fallback_font_id`, `license_status`) are all present on every entry and covered by Task 2's structural test.
- **Scope boundary respected:** No changes to `resolveParams.js`, `generate.js`, `llm.mjs`, or the `.sty` template — those are phases 2–3 and are explicitly out of scope here, matching the approved design doc.
- **File existence verified up front:** every `files.regular`/`files.bold` path used in Task 3 was confirmed to exist on disk during brainstorming (via `Get-ChildItem`/hash checks), except the 8 files Task 1 copies in — those copy sources were also confirmed to exist before this plan was written.
- **Known irregularities documented inline:** `sunflower` and `gmarket_sans` have no true "Regular" weight (only Light/Medium/Bold) — the plan uses their Medium weight as `files.regular` and notes this in a code comment, so a future reader isn't confused about why the filename says "Medium" for the "regular" slot.
