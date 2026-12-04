// Imprint 공용 크롬 — Imprint(Text)의 헤더/패널/필드 스타일을 그대로 옮긴 것.
// 이 파일을 고치면 apps/cover/src/chrome.jsx, apps/image-text/src/frontend/chrome.jsx 에도 복사하세요.
import { useState } from 'react'
import { T } from './theme.js'

// 헤더: 로고(I) · Imprint · 버전 · (가운데) 단계 필 · 오른쪽: ENG/KOR 토글 + 슬롯
// 언어 토글은 항상 헤더 오른쪽에 있다 (Text와 동일 위치).
// 통합 랜딩(오프닝/선택) 주소. 배포 시 VITE_LANDING_URL 로 지정.
export const LANDING = import.meta.env?.VITE_LANDING_URL || `http://${window.location.hostname}:5170/`

export function Header({ version, sub, lang, setLang, steps, current = 0, children }) {
  return (
    <header style={{ position: 'relative', height: 60, display: 'flex', alignItems: 'center', gap: 16, padding: '0 24px', color: T.ink, background: 'transparent', flexShrink: 0, zIndex: 100 }}>
      <a href={LANDING} title={lang === 'ko' ? '첫 화면으로' : 'Back to start'} style={{ display: 'flex', alignItems: 'center', gap: 16, color: 'inherit', textDecoration: 'none' }}>
        <span style={{ width: 30, height: 30, borderRadius: 9, background: T.ink, color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 700 }}>I</span>
        <span style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1 }}>Imprint</span>
      </a>
      {sub && <span style={{ fontSize: 13, fontWeight: 500, color: T.muted }}>{sub}</span>}
      <span style={{ fontSize: 11, color: T.muted, letterSpacing: '0.02em' }}>v{version}</span>
      <a href={`${LANDING}#select`} style={{ height: 28, padding: '0 12px', display: 'inline-flex', alignItems: 'center', fontSize: 11, fontWeight: 500, color: T.muted, border: `1px solid ${T.border}`, borderRadius: 999, background: T.surface, textDecoration: 'none' }}>← {lang === 'ko' ? '버전 선택' : 'Versions'}</a>
      {steps && (
        <div style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', display: 'flex', gap: 2, padding: 4, borderRadius: 999, background: T.ink }}>
          {steps.map((label, i) => (
            <span key={label} style={{ padding: '7px 20px', borderRadius: 999, fontSize: 12, fontWeight: 500, background: i === current ? '#fff' : 'transparent', color: i === current ? T.ink : '#A3A39E', transition: 'background .3s, color .3s' }}>{label}</span>
          ))}
        </div>
      )}
      <div style={{ flex: 1 }} />
      <LangToggle lang={lang} setLang={setLang} />
      {children}
    </header>
  )
}

export function LangToggle({ lang, setLang }) {
  return (
    <div style={{ display: 'flex', padding: 3, gap: 2, border: `1px solid ${T.border}`, background: T.surface, borderRadius: 999, overflow: 'hidden' }}>
      {['en', 'ko'].map((code) => (
        <button key={code} type="button" onClick={() => setLang(code)} aria-pressed={lang === code}
          style={{ height: 24, padding: '0 12px', fontSize: 11, fontWeight: 500, border: 'none', background: lang === code ? T.ink : 'transparent', color: lang === code ? '#fff' : T.muted, cursor: 'pointer', borderRadius: 999 }}>
          {code === 'ko' ? 'KOR' : 'ENG'}
        </button>
      ))}
    </div>
  )
}

// Text 헤더의 API 키 버튼 (+ 인라인 입력)
export function ApiKeyButton({ apiKey, onSave, L }) {
  const [editing, setEditing] = useState(false)
  const save = (v) => { onSave(v); setEditing(false) }
  if (editing) {
    return (
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input type="password" placeholder="sk-ant-api03-..." defaultValue={apiKey} autoFocus
          onKeyDown={(e) => { if (e.key === 'Enter') save(e.target.value.trim()); if (e.key === 'Escape') setEditing(false) }}
          style={{ width: 200, padding: '4px 12px', fontSize: 12, fontFamily: T.mono, border: `1px solid ${T.ink}`, borderRadius: 10, background: T.surface, color: T.ink }} />
        <button type="button" onClick={(e) => save(e.currentTarget.parentElement.querySelector('input').value.trim())}
          style={{ padding: '4px 12px', fontSize: 12, fontWeight: 600, border: 'none', borderRadius: 10, background: T.ink, color: '#fff', cursor: 'pointer' }}>{L('저장', 'Save')}</button>
        <button type="button" onClick={() => setEditing(false)} aria-label="cancel"
          style={{ padding: '4px 8px', fontSize: 12, border: `1px solid ${T.border}`, borderRadius: 10, background: 'transparent', cursor: 'pointer', color: T.muted }}>✕</button>
      </div>
    )
  }
  return (
    <button type="button" onClick={() => setEditing(true)}
      style={{ height: 36, padding: '0 16px', fontSize: 12, fontWeight: 500, border: `1px solid ${T.border}`, borderRadius: 999, background: T.surface, color: T.ink, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ width: 7, height: 7, borderRadius: '50%', background: apiKey ? T.lime : '#C9C9C4', display: 'inline-block' }} />
      {apiKey ? L('API 연결됨', 'API Connected') : L('API 키 입력', 'Enter API Key')}
    </button>
  )
}

// 헤더 우측용 상태 필
export function StatusPill({ children }) {
  return <span style={{ height: 36, padding: '0 16px', display: 'inline-flex', alignItems: 'center', fontSize: 12, fontWeight: 500, color: T.muted, border: `1px solid ${T.border}`, borderRadius: 999, background: T.surface, whiteSpace: 'nowrap' }}>{children}</span>
}

// 3칼럼 본문 컨테이너 / 패널 카드
export const bodyGrid = (cols) => ({ flex: 1, display: 'grid', gridTemplateColumns: cols, gap: 16, padding: '4px 16px 16px', background: 'transparent', overflow: 'hidden', minHeight: 0, minWidth: 0 })
export const panel = { display: 'flex', flexDirection: 'column', borderRadius: 16, boxShadow: '0 0 0 1px rgba(0,0,0,.05)', border: 'none', background: T.surface, overflow: 'hidden', minHeight: 0 }
export const panelHead = { display: 'flex', alignItems: 'center', gap: 8, height: 52, borderBottom: `1px solid ${T.border}`, padding: '0 20px', flexShrink: 0, fontSize: 13, fontWeight: 500 }
export const panelBody = { flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0 }

// 필드 공통
export const labelStyle = { display: 'flex', gap: 8, fontSize: 11, fontWeight: 500, letterSpacing: '0.02em', color: T.muted, marginBottom: 6 }
export const fieldStyle = { width: '100%', padding: '10px 12px', fontSize: 13, border: `1px solid ${T.border}`, borderRadius: 12, background: T.bg, color: T.ink, lineHeight: 1.65, transition: 'border 150ms' }
export const focusInk = { onFocus: (e) => { e.target.style.borderColor = T.ink }, onBlur: (e) => { e.target.style.borderColor = T.border } }
export const btnPrimary = { height: 36, padding: '0 16px', border: 'none', borderRadius: 10, background: T.accent, color: '#fff', fontSize: 13, fontWeight: 500, cursor: 'pointer' }
export const btnSecondary = { height: 30, padding: '0 12px', border: `1px solid ${T.border}`, borderRadius: 10, background: 'transparent', color: T.ink, fontSize: 12, fontWeight: 500, cursor: 'pointer' }

export function Field({ n, label, children }) {
  return (
    <div>
      <label style={labelStyle}>{n && <span style={{ color: T.ink }}>{String(n).padStart(2, '0')}</span>}{label}</label>
      {children}
    </div>
  )
}
