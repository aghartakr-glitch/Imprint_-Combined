# Reference Style Report

- generated_at: 2026-06-23T03:52:17.599Z
- 전체 참고자료 개수: 271
- 이미지 파일: 270
- Editorial_Style_Data.xlsx: 212919 bytes
- 분석 성공: 270
- 분석 실패: 0

## 자주 등장하는 판형 유형
- vertical: 117
- square: 63
- vertical_narrow: 62
- horizontal: 21
- near_square_or_book: 7

## 자주 등장하는 여백 구조
- balanced margins: 265
- wide whitespace: 3
- tight margins / dense field: 2

## 자주 등장하는 그리드 구조
- moderate column grid: 265
- loose/asymmetric grid: 3
- strict modular grid: 2

## 자주 등장하는 제목 배치 유형
- upper-left or grid-start title blocks: 3
- centered quiet title blocks: 3
- large page-filling title blocks: 4

## 자주 등장하는 정보 위계 / 타이포그래피 조합
- density 아주 적은 정보: 3
- density 많은 정보: 2
- density 적은 정보: 2
- density 보통: 2
- density 아주 많은 정보: 1
- font sans: 6
- font serif: 4

## 장르별 / 정보 밀도별 표지 구조 경향
- 실험적인: 5
- 현대적인: 4
- 정보적인: 3
- 차분한: 3
- 여백이 많은: 3
- 학술적인: 2
- 날카로운: 2
- 조용한: 2

## 정사각형 / 세로형 / 가로형 경향
- square: 여백과 중앙축이 강한 조용한 표지, 또는 실험적 제목 배치에 유리
- vertical: 문학/연구/자료집에서 안정적인 위계와 판형 인식이 강함
- horizontal: 잡지/리포트/시각 자료 성격에서 넓은 정보 배열에 유리

## 텍스트 중심 / 이미지 없는 표지 경향
- 표지다움은 이미지보다 제목 블록의 위치, 여백 비율, 메타정보 거리, 서체 대비에서 발생
- 정보가 적을수록 여백과 작은 제목의 긴장이 중요
- 정보가 많을수록 엄격한 컬럼과 기준선, 작고 정확한 메타정보가 필요

## 시스템에 적용할 디자인 규칙
- text-heavy informational book: B5/A4-like vertical format or magazine ratio; 8-10 columns, strict baseline, compact margins; sans-serif hierarchy, smaller metadata, clear modular blocks
- literary calm book: A5 or compact vertical format; 4-6 columns with quiet baseline rhythm; serif/CJK batang, moderate title scale, generous whitespace
- experimental visual/literary book: square or slightly elongated vertical format; loose asymmetric grid, title anchored to one structural axis; high contrast in title placement, avoid direct reference imitation
- catalog or archive book: large vertical or square format; modular grid with metadata zone and strong margin discipline; sans-serif or neutral serif, image-free hierarchy through spacing

## 현재 시스템에 빠진 요소
- 실제 OCR 기반 텍스트 블록 위치 추출
- Editorial_Style_Data.xlsx의 셀 단위 구조 파싱
- PDF 렌더링 후 시각적 충돌 검사

## 추가로 필요한 데이터
- 장르 라벨이 붙은 표지별 판형/여백/타이포그래피 정답 데이터
- 한글 제목 길이별 줄바꿈/자간 품질 평가 데이터

## 구현 우선순위
1. 단일 AI 생성 플로우와 결과 후 표시 구조
2. 참고자료 지식 JSON을 디자인 판단에 연결
3. StyleSupervisorAI / LatexContentSupervisorAI / DesignReviewAI 결과 저장
4. xelatex 컴파일 및 시트 기록 연결
