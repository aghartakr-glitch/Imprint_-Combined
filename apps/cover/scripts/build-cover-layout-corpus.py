import json
import re
import sys

import openpyxl

XLSX_PATH = sys.argv[1] if len(sys.argv) > 1 else r'C:\Users\mjungpk\Downloads\Editorial_Cover_Dataset.xlsx'

SHEET_NAMES = {
    'reference': '레퍼런스', 'format': '판형', 'design_area': '디자인영역',
    'element': '요소', 'font': '서체', 'layout': '레이아웃',
    'rule': '생성규칙', 'review': '검수',
}


def load_sheet(wb, name):
    ws = wb[name]
    rows = list(ws.iter_rows(values_only=True))
    header = [h for h in rows[0] if h is not None]
    out = []
    for r in rows[1:]:
        if r[0] is None:
            continue
        row = dict(zip(header, r[:len(header)]))
        out.append({k: ('' if v is None else str(v)) for k, v in row.items()})
    return out


def num(v, default=None):
    if v is None:
        return default
    v = v.strip()
    if v in ('', '없음', 'unknown'):
        return default
    m = re.search(r'-?\d+(\.\d+)?', v)
    return float(m.group()) if m else default


def parse_zone(v):
    if not v or v.strip() in ('없음', ''):
        return None
    parts = v.split('/')
    zones = []
    for p in parts:
        m = re.findall(r'([xywh])(-?\d+(?:\.\d+)?)', p)
        if m:
            zones.append({k: float(val) for k, val in m})
    return zones[0] if len(zones) == 1 else (zones or None)


if XLSX_PATH.lower().endswith('.json'):
    # scripts/fetch-cover-layout-sheet.mjs 가 구글시트 API로 직접 받아온 raw tables
    # JSON (수동 엑셀 다운로드 없이 실시간 반영) — 파싱 로직은 동일하게 재사용한다.
    tables = json.load(open(XLSX_PATH, encoding='utf-8'))
else:
    wb = openpyxl.load_workbook(XLSX_PATH, data_only=True)
    tables = {k: load_sheet(wb, v) for k, v in SHEET_NAMES.items()}
for k, rows in tables.items():
    print(k, len(rows), 'rows')

by_ref = {}
for r in tables['reference']:
    by_ref[r['레퍼런스번호']] = {
        'ref_id': r['레퍼런스번호'], 'genre_raw': r['대상분류'],
        'title': r['대표제목'], 'note': r['메모'],
    }

for f in tables['format']:
    rid = f['레퍼런스번호']
    if rid in by_ref:
        by_ref[rid]['format'] = {
            'w_mm': num(f['실제가로밀리미터']), 'h_mm': num(f['실제세로밀리미터']),
            'ratio': num(f['실제가로세로비']), 'orientation': f['판형분류'],
        }

for l in tables['layout']:
    rid = l['레퍼런스번호']
    if rid in by_ref:
        by_ref[rid]['grid'] = {
            'type': l['레이아웃유형'], 'axis': l['주요축'],
            'columns': num(l['추정열수']), 'rows': num(l['추정행수']),
            'occupied_ratio': num(l['점유면적비율']), 'empty_ratio': num(l['빈공간비율']),
            'margins_mm': {
                'top': num(l['상단여백밀리미터']), 'left': num(l['좌측여백밀리미터']),
                'right': num(l['우측여백밀리미터']), 'bottom': num(l['하단여백밀리미터']),
            },
            'hierarchy_levels': num(l['위계단계수']), 'size_contrast': l['크기대비'],
            'align_strategy': l['정렬전략'],
        }

elements_by_ref = {}
for e in tables['element']:
    rid = e['레퍼런스번호']
    elements_by_ref.setdefault(rid, []).append({
        'role': e['요소역할'], 'content': e['정제내용'],
        'rel': {'x': num(e['상대가로위치']), 'y': num(e['상대세로위치']),
                'w': num(e['상대너비']), 'h': num(e['상대높이'])},
        'align': e['지면정렬'], 'area_ratio': num(e['면적비율']), 'position_label': e['위치라벨'],
    })
for rid, els in elements_by_ref.items():
    if rid in by_ref:
        by_ref[rid]['elements'] = els

for r in tables['rule']:
    rid = r['레퍼런스번호']
    if rid in by_ref:
        by_ref[rid]['rule'] = {
            'suitable_for': [s.strip() for s in r['적합용도'].split(',') if s.strip()],
            'avoid_for': [s.strip() for s in r['비추천용도'].split(',') if s.strip()],
            'template_name': r['레이아웃템플릿'],
            'zones': {
                'title': parse_zone(r['제목영역상대좌표']),
                'subtitle': parse_zone(r['소제목영역상대좌표']),
                'author': parse_zone(r['저자영역상대좌표']),
                'publisher': parse_zone(r['출판사영역상대좌표']),
                'image': parse_zone(r['이미지영역상대좌표']),
                'empty': parse_zone(r['비움영역상대좌표']),
            },
            'font_instruction': r['서체생성지시'],
            'layout_instruction': r['레이아웃생성지시'],
            'color_instruction': r['색상생성지시'],
            'keywords': [k.strip() for k in r['생성키워드'].split(',') if k.strip()],
            'confidence': r['규칙신뢰도'],
        }

for rv in tables['review']:
    rid = rv['레퍼런스번호']
    if rid in by_ref:
        by_ref[rid]['review'] = {
            'layout_confidence': rv['레이아웃신뢰도'], 'font_confidence': rv['서체신뢰도'],
            'final_approved': rv['최종승인'] == '예',
        }

corpus = []
for c in by_ref.values():
    c['usable'] = (
        c.get('review', {}).get('layout_confidence') != '낮음'
        and c.get('rule', {}).get('confidence') != '낮음'
        and 'rule' in c and 'grid' in c
    )
    corpus.append(c)

json.dump(corpus, open('config/cover_layout_corpus.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print()
print('corpus total:', len(corpus))
print('with rule+grid:', sum(1 for c in corpus if 'rule' in c and 'grid' in c))
print('usable:', sum(1 for c in corpus if c['usable']))
