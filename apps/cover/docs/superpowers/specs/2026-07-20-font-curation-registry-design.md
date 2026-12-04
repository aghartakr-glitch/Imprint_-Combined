# 폰트 큐레이션 & 레지스트리 설계 (1단계)

**날짜:** 2026-07-20
**범위:** 표지 제목/부제/저자용 서체를 대분류(serif/sans) 대신 실제 시각적 성격·장르·역할 기준으로 큐레이션하고, `fontRegistry.js`를 확장된 메타데이터 레지스트리로 재구성한다.

## 배경

`Imprint_Font_Selection_Instruction.md`(사용자 제공 지시문)는 ~50개 폰트 패밀리를 명조/고딕/모노/기타로 분류하고 장르·역할·굵기별 사용 규칙을 정의한다. 이 요구사항은 4단계로 분해된다:

1. **폰트 큐레이션 & 레지스트리** (이 문서의 범위)
2. 역할별 서체 적용 구조 개편(현재 클래스(sans/serif) 단위 오버라이드 → title/subtitle/author/publisher 역할 단위)
3. AI 선택 로직(2차 LLM 호출, 작은 스키마로 grammar timeout 회피) + 패밀리 수 2개 이하 코드 강제 검증
4. 실측 xelatex 컴파일 테스트

프로젝트에는 원본 폰트 라이브러리(`Fonts/Classic~41`에 활자사 100종, `Fonts/Korean`에 다수 한글 패밀리)가 이미 존재하며, 지시문이 언급한 폰트 대부분이 여기서 실제로 확인됐다. 단, 지시문에 나열된 일부(Adobe Garamond Pro, Frutiger, 조선 계열 다수, KoPubWorldBatang, 42dot Sans 등)는 이번 1단계 범위에서 제외한다(존재 미확인이거나 사용자가 선정 과정에서 제외).

## 최종 선정 목록

### 영문 20종

| font_id | 실제 파일(대표) | 분류 | 장르 | 역할 제한 |
|---|---|---|---|---|
| helvetica_neue | HelveticaNeue-Regular/Bold.otf | 고딕·네오그로테스크 | 디자인/건축/기업/보고서 | 전 요소 |
| futura | Futura-Regular/Bold.otf | 고딕·기하학 | 건축/디자인/예술/기술 | 짧은 제목/키워드 |
| gotham | Gotham-Regular/Bold.otf | 고딕·기하학(도시적) | 도시/건축/정치/브랜딩 | 제목/부제/저자 |
| gill_sans | GillSans-Regular/Bold.otf | 고딕·휴머니스트 | 박물관/문화/교육/역사 | 제목/부제/저자 |
| news_gothic | NewsGothic-Regular/Bold.otf | 고딕(신문) | 신문/다큐/기록물 | 긴 제목/부제/저자 |
| baskerville | Baskerville-Regular/Bold.otf | 명조·전이형 | 고전문학/철학/에세이 | 제목/부제/저자 |
| didot | Didot-Regular/Bold.otf | 명조·고대비 | 패션/사진/문화/럭셔리 | 짧은 제목/부제 |
| garamond | Garamond-Regular/Bold.otf (Classic~41/002) | 명조·올드스타일 | 문학/소설/인문/역사 | 제목/부제/저자/본문 |
| univers | Univers-*.otf (Classic~41/010) | 고딕·스위스 | 건축/전시/디자인/기업 | 전 요소 |
| franklin_gothic | FranklinGothic-*.otf (Classic~41/012) | 고딕(헤드라인) | 뉴스/정치/스포츠 | 강한 제목/숫자 |
| times | Times-Roman/Bold/Italic.otf | 명조(학술) | 논문/법률/역사/신문 | 본문/부제/저자/보수적 제목 |
| times_europa | TimesEuropa-Roman/Bold.otf | 명조(저널리즘) | 저널리즘/잡지/논픽션 | 제목/부제/본문 |
| lucida_bright | LucidaBrightEF-Roman/DemiBold.otf | 명조(실용) | 교육/과학/매뉴얼 | 부제/저자/본문/중립 제목 |
| lucida_bright_narrow | LucidaBrightNarEF-*.otf | 명조(좁은 폭) | 사전/색인/데이터북 | 긴 제목/부제/좁은 정보 |
| lucida_fax | LucidaFaxEF-Roman/DemiBold.otf | 명조(사무적) | 비즈니스/매뉴얼/보고서 | 부제/저자/본문/짧은 제목 |
| lucida_mono | LucidaMonoEF-Roman/Bold.otf | 모노(디지털) | 코딩/데이터/AI | 제목/키워드/메타데이터 |
| lucida_typewriter | LucidaTypewriterEF-Regular/Bold.otf | 모노(타자기) | 서신/기록/연구노트 | 제목/부제/인용/날짜 |
| lucida_blackletter | LucidaBlackletterEF.otf | 블랙레터 | 중세사/판타지/종교사 | 매우 짧은 영문 제목만 |
| lucida_calligraphy | LucidaCalligraphyEF.otf | 캘리그래피 | 클래식음악/시/럭셔리 | 짧은 제목/인용문 |
| lucida_casual | LucidaCasualEF-Roman/Italic.otf | 캐주얼 | 어린이/취미/생활 | 짧은 제목/부제 |
| lucida_handwriting | LucidaHandwritingEF.otf | 필기체 | 회고록/편지/로맨스 | 짧은 제목/서명 |

(Lucida 계열은 지시문상 하나의 "Lucida" 패밀리 그룹에 속하지만 시각적 성격이 완전히 다른 하위 패밀리이므로 각각 독립 `font_id`로 등록한다.)

### 한글 14종

| font_id | 분류 | 장르 | 역할 제한 |
|---|---|---|---|
| kr_sans (Pretendard 별칭) | 고딕(중립) | 일반 논픽션/기술/디자인 | 전 요소 |
| kr_serif | 명조 | 문학/인문/학술 | 전 요소 |
| ibm_plex_sans_kr | 고딕(기술적) | AI/과학/데이터/연구 | 전 요소 |
| song_myung | 디스플레이 명조(전통) | 시집/전통문화/역사/종교 | 짧은 제목만 |
| hahmlet | 명조(가변 굵기) | 범용 | 전 요소 |
| nanum_myeongjo | 명조(안정적, 학술) | 학술서/교재/보고서/인문 | 부제/저자/본문, 절제된 제목 |
| gugi | 디스플레이(SF/실험) | 게임/SF/기술문화 | 짧은 제목만 |
| black_han_sans | 고딕(강한 헤드라인) | 뉴스/스포츠/사회문제 | 짧은 제목만 |
| kirang_haerang | 손글씨풍(친근) | 생활/공예/친근한 에세이 | 제목/짧은 부제 |
| d2_coding | 모노(코드/데이터) | 기술/데이터/아카이브 | 짧은 제목/키워드/메타정보 |
| diphylleia | 디스플레이 명조(서정적) | 시집/에세이/예술/뷰티 | 큰 짧은 제목만 |
| sunflower | 디스플레이 고딕(개성) | 생활/문화/공예/어린이 | 제목/짧은 부제 |
| gmarket_sans | 고딕(기하학적 브랜드) | 생활/상업/브랜드/실용서 | 제목/부제 |
| do_hyeon | 디스플레이 고딕(굵고 복고) | 대중문화/레트로/청소년 | 짧은 제목만 |

## 레지스트리 스키마

`src/core/fontRegistry.js`를 다음 구조로 확장한다(기존 `FONT_CHOICES_EN`/`FONT_CHOICES_KR`의 단순 파일 매핑을 대체):

```js
export const FONT_REGISTRY = {
  garamond: {
    font_id: 'garamond',
    script: 'en',
    files: {
      regular: { file: 'Garamond-Regular', ext: 'otf' },
      bold: { file: 'Garamond-Bold', ext: 'otf' }, // 없으면 null — LaTeX가 인위 합성하지 않도록
    },
    classification: '명조·세리프',
    mood: ['classic', 'literary', 'gentle'],
    genres: ['문학', '소설', '인문', '역사', '예술'],
    roles_allowed: ['title', 'subtitle', 'author', 'body'],
    roles_banned: [],
    title_length_fit: 'any',
    fallback_font_id: 'kr_serif', // script별 폴백은 별도 필드로 구분 가능
    license_status: 'confirmed',
  },
  // ... 나머지 33종
}
```

필드 설명:
- `font_id`: AI(2단계 이후)가 선택할 유일한 식별자. 파일 경로/LaTeX 명령은 노출하지 않는다.
- `files.bold`가 `null`인 폰트(Song Myung, Gugi 등 Regular만 보유)는 2단계 렌더링 로직에서 인위 볼드 합성을 금지하는 규칙과 연결된다.
- `roles_allowed`/`roles_banned`: 지시문 3~9장의 굵기·역할 제한을 코드로 표현.
- `title_length_fit`: `short`/`medium`/`long`/`any` — 긴 제목에 디스플레이 서체가 선택되는 것을 후속 단계에서 방지하는 근거 데이터.
- `fallback_font_id`: 컴파일 실패 시 대체할 폰트.
- `license_status`: 이번 34종은 모두 `confirmed`(사용자 확인).

## 검증 범위 (1단계 한정)

- 각 `font_id`의 `files.regular` 파일이 `assets/fonts/`에 실제로 존재하는지 정적 점검(개발 시 1회, 배포 게이팅 아님).
- Bold 파일 유무를 정확히 기록해 2단계의 "존재하지 않는 굵기 인위 합성 금지" 규칙이 참조할 수 있게 한다.

## 이번 단계에서 하지 않는 것

- AI가 실제로 `font_id`를 고르는 2차 LLM 호출 로직 (2단계)
- role 단위 렌더링(`\TitleOverrideFontSet` 등 .sty 매크로, generate.js 오버라이드 배관) (2단계)
- 패밀리 수 2개 이하 코드 강제 검증 (3단계)
- xelatex 실측 컴파일 테스트, 글리프 누락 검사 (4단계)

## 다음 단계

이 설계가 승인되면 `writing-plans` 스킬로 넘어가 1단계(레지스트리 확장 코드 작성)의 구체적인 구현 계획을 세운다. 2~4단계는 1단계 완료 후 각각 별도로 브레인스토밍한다.
