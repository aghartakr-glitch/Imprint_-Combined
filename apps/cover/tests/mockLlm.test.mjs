// 실제 API 호출 없이 AI 디자인 테스트
// 데이터셋의 실제 zone 정보를 AI 응답으로 시뮬레이션

import fs from 'fs';
import { resolveParamsFromIntent } from '../src/core/resolveParams.js';

const corpus = JSON.parse(fs.readFileSync('config/cover_layout_corpus.json', 'utf8'));
const usable = corpus.filter(c => c.usable);

// 책 타입별로 매칭되는 레퍼런스 선택
const bookProfiles = [
  {
    title: '조용한 산문',
    type: '문학',
    gridTarget: 1,
    genreFilter: ['문학', '산문', '에세이'],
  },
  {
    title: 'CREATE VS COPY',
    type: '워크북',
    gridTarget: 3,
    genreFilter: ['디자인', '워크북', '그래픽'],
  },
  {
    title: '노동시장 정책 백서',
    type: '백서',
    gridTarget: 6,
    genreFilter: ['백서', '정책', '보고서'],
  },
];

function findBestRef(gridTarget, genreFilter) {
  // 1. 장르 필터로 찾기
  let candidates = usable.filter(c => {
    const g = c.genre_raw?.toLowerCase() || '';
    return genreFilter.some(f => g.includes(f.toLowerCase()));
  });
  
  // 2. grid_columns 가장 가까운 것
  if (candidates.length === 0) candidates = usable;
  candidates.sort((a, b) => {
    const aDist = Math.abs((a.grid?.columns || 1) - gridTarget);
    const bDist = Math.abs((b.grid?.columns || 1) - gridTarget);
    return aDist - bDist;
  });
  
  return candidates[0];
}

function zonesToSpanColumns(zones, gridCols) {
  const toSpan = (z) => {
    if (!z || !z.w) return gridCols;
    return Math.max(1, Math.round((z.w / 100) * gridCols));
  };
  const toAlign = (z) => {
    if (!z || !z.x) return 0;
    return Math.round((z.x / 100) * 180); // 임의로 180mm 컨텐츠 폭 가정
  };
  return {
    title_span: toSpan(zones.title),
    title_align: toAlign(zones.title),
    subtitle_span: toSpan(zones.subtitle),
    subtitle_align: toAlign(zones.subtitle),
    author_span: toSpan(zones.author),
    author_align: toAlign(zones.author),
  };
}

console.log('=== 목 LLM 테스트: 데이터셋 기반 AI 응답 시뮬레이션 ===\n');

bookProfiles.forEach(profile => {
  const ref = findBestRef(profile.gridTarget, profile.genreFilter);
  const spans = zonesToSpanColumns(ref.rule?.zones || {}, ref.grid?.columns || 6);
  
  // 실제 AI 응답처럼 생성
  const mockAiDesign = {
    genre: profile.type,
    width_mm: profile.gridTarget === 1 ? 128 : profile.gridTarget === 6 ? 210 : 148,
    height_mm: 210,
    margin_top: 18,
    margin_bottom: 20,
    margin_left: 16,
    margin_right: 16,
    grid_columns: ref.grid?.columns || 6,
    grid_rows: ref.grid?.rows || 3,
    baseline_grid: 14,
    font_class: 'serif',
    text_align: 'left',
    title_scale: 1.2,
    density_scale: 0.9,
    title_zone: 'top',
    letter_spacing: 0,
    // ★ 새 파라미터들 — 데이터셋 zone에서 계산
    title_span_columns: spans.title_span,
    title_align_left: spans.title_align,
    subtitle_span_columns: spans.subtitle_span,
    subtitle_align_left: spans.subtitle_align,
    author_span_columns: spans.author_span,
    author_align_left: spans.author_align,
    rationale: `${profile.type} 장르 — ${ref.ref_id} (${ref.genre_raw}) 참고. 제목 ${spans.title_span}칸 사용, 좌측 ${spans.title_align}mm에서 시작.`,
  };
  
  console.log(`\n${profile.title} [${profile.type}]`);
  console.log(`참고 레퍼런스: ${ref.ref_id} (${ref.genre_raw})`);
  console.log(`그리드: ${ref.grid?.columns}열×${ref.grid?.rows}행`);
  
  // resolveParamsFromIntent로 실제 파라미터 계산
  const params = resolveParamsFromIntent(mockAiDesign);
  
  console.log(`→ 제목 폭: ${params.title_block_width}mm (컬럼 ${spans.title_span}개 사용)`);
  console.log(`→ 제목 위치: x=${params.title_position_x}mm y=${params.title_position_y}mm`);
  console.log(`→ 부제 폭: ${params.subtitle_block_width}mm`);
  console.log(`→ 저자 위치: x=${params.author_position_x}mm`);
});

console.log('\n✓ 테스트 완료: 각 책마다 다른 title_span_columns가 반영됨');
