'use client'

import { useEffect, useMemo, useState } from 'react'
import { NEWS_CATEGORY_LABELS, type NewsCategory } from '@/lib/news/areas'

type NewsStatus = 'candidate' | 'needs_confirmation' | 'pending_review' | 'approved' | 'rejected' | 'duplicate' | 'expired'

type NewsItem = {
  id: string
  sourceLabel: string
  sourceUrl: string | null
  category: string
  title: string | null
  summary: string
  status: NewsStatus
  priority: string
  needsConfirmation: boolean
  confirmationNotes: string | null
  confirmedBy: string[]
  publicAttribution: string | null
  mediaCredit: string | null
  moderationFlags: string[]
  rejectionReason: string | null
  mediaPolicy: string | null
  telegramStatus: string | null
  createdAt: string
  approvedAt: string | null
  reviewedAt: string | null
  expiresAt: string
  media?: Array<{ id: string; type: string; sourceUrl: string | null; isAd: boolean; approved: boolean }>
}

type ApiResponse = { items: NewsItem[]; shabbat?: boolean; error?: string }

const statuses: NewsStatus[] = ['pending_review', 'needs_confirmation', 'candidate', 'approved', 'rejected', 'duplicate', 'expired']
const categories = Object.keys(NEWS_CATEGORY_LABELS) as NewsCategory[]

const button: React.CSSProperties = { padding: '8px 12px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 700 }

function dateText(value: string | null | undefined) {
  if (!value) return '—'
  return new Date(value).toLocaleString()
}

export default function AdminNewsPage() {
  const [token, setToken] = useState<string | null>(null)
  const [pwInput, setPwInput] = useState('')
  const [status, setStatus] = useState<NewsStatus>('pending_review')
  const [category, setCategory] = useState('')
  const [data, setData] = useState<ApiResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState({ title: '', summary: '', category: '', publicAttribution: '', moderationFlags: '' })

  useEffect(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('c2k_admin_token') : null
    if (saved) setToken(saved)
  }, [])

  const query = useMemo(() => {
    const params = new URLSearchParams({ status })
    if (category) params.set('category', category)
    return params.toString()
  }, [status, category])

  async function loadNews() {
    if (!token) return
    setLoading(true)
    setErr('')
    try {
      const res = await fetch(`/api/admin/news?${query}`, { headers: { Authorization: `Bearer ${token}` } })
      const body = await res.json().catch(() => ({}))
      if (res.status === 401) {
        localStorage.removeItem('c2k_admin_token')
        setToken(null)
        throw new Error('Invalid password')
      }
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`)
      setData(body)
    } catch (e: any) {
      setErr(e.message || 'Failed to load news')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadNews() }, [token, query])

  async function newsAction(id: string, action: 'approve' | 'reject' | 'duplicate' | 'edit', extra: Record<string, unknown> = {}) {
    if (!token) return
    const res = await fetch('/api/admin/news', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ id, action, ...extra }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) {
      window.alert(body.error || `Action failed: HTTP ${res.status}`)
      return
    }
    setEditingId(null)
    await loadNews()
  }

  function startEdit(item: NewsItem) {
    setEditingId(item.id)
    setDraft({
      title: item.title || '',
      summary: item.summary || '',
      category: item.category || 'world',
      publicAttribution: item.publicAttribution || '',
      moderationFlags: (item.moderationFlags || []).join(', '),
    })
  }

  if (!token) {
    return (
      <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0f172a', fontFamily: 'system-ui' }}>
        <form onSubmit={e => { e.preventDefault(); if (pwInput) { localStorage.setItem('c2k_admin_token', pwInput); setToken(pwInput) } }} style={{ background: 'white', padding: 40, borderRadius: 12, width: 380, boxShadow: '0 20px 60px rgba(0,0,0,0.5)' }}>
          <h1 style={{ marginTop: 0, color: '#0f172a' }}>📰 News Admin</h1>
          <p style={{ color: '#64748b', fontSize: 14 }}>Enter admin password</p>
          <input type="password" value={pwInput} onChange={e => setPwInput(e.target.value)} autoFocus style={{ width: '100%', padding: 12, border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 16, marginBottom: 16 }} />
          <button type="submit" style={{ ...button, width: '100%', background: '#059669', color: 'white' }}>Login</button>
        </form>
      </main>
    )
  }

  return (
    <main style={{ minHeight: '100vh', background: '#f1f5f9', fontFamily: 'system-ui', color: '#0f172a' }}>
      <header style={{ background: 'linear-gradient(135deg,#1e3a5f,#2d5a87)', color: 'white', padding: '16px 24px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <h1 style={{ margin: 0, fontSize: 22, flex: 1 }}>📰 Connect2Kehilla News Admin</h1>
        <a href="/admin" style={{ color: 'white', textDecoration: 'none', opacity: 0.9 }}>Dashboard</a>
        <a href="/news" target="_blank" rel="noreferrer" style={{ color: 'white', textDecoration: 'none', opacity: 0.9 }}>Public news</a>
        <button onClick={() => { localStorage.removeItem('c2k_admin_token'); setToken(null) }} style={{ ...button, background: 'rgba(220,38,38,0.85)', color: 'white' }}>Logout</button>
      </header>

      <section style={{ maxWidth: 1200, margin: '0 auto', padding: 24 }}>
        {data?.shabbat && <div style={{ background: '#fef3c7', color: '#92400e', padding: 12, borderRadius: 10, marginBottom: 16 }}>Shabbos pause is active. Approval/publishing will be blocked by the API.</div>}
        {err && <div style={{ background: '#fee2e2', color: '#dc2626', padding: 12, borderRadius: 10, marginBottom: 16 }}>⚠️ {err}</div>}

        <div style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: 14, padding: 16, marginBottom: 18, display: 'flex', gap: 12, alignItems: 'end', flexWrap: 'wrap' }}>
          <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>Status
            <select value={status} onChange={e => setStatus(e.target.value as NewsStatus)} style={{ padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }}>
              {statuses.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>Category
            <select value={category} onChange={e => setCategory(e.target.value)} style={{ padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }}>
              <option value="">All categories</option>
              {categories.map(c => <option key={c} value={c}>{NEWS_CATEGORY_LABELS[c]}</option>)}
            </select>
          </label>
          <button onClick={loadNews} style={{ ...button, background: '#2563eb', color: 'white' }}>Refresh</button>
          <div style={{ marginLeft: 'auto', color: '#64748b', fontSize: 14 }}>{loading ? 'Loading…' : `${data?.items?.length ?? 0} item(s)`}</div>
        </div>

        <div style={{ display: 'grid', gap: 14 }}>
          {data?.items?.map(item => (
            <article key={item.id} style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: 14, padding: 18, boxShadow: '0 1px 2px rgba(15,23,42,0.06)' }}>
              <div style={{ display: 'flex', gap: 12, justifyContent: 'space-between', alignItems: 'start', flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 280 }}>
                  <div style={{ color: '#64748b', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                    {NEWS_CATEGORY_LABELS[item.category as NewsCategory] || item.category} · {item.status} · {item.priority} · created {dateText(item.createdAt)}
                  </div>
                  {item.title && <h2 style={{ margin: '8px 0 4px', fontSize: 20 }}>{item.title}</h2>}
                  <p style={{ margin: '8px 0', whiteSpace: 'pre-line', lineHeight: 1.55 }}>{item.summary}</p>
                  <div style={{ color: '#475569', fontSize: 13 }}>
                    Source: {item.sourceUrl ? <a href={item.sourceUrl} target="_blank" rel="noreferrer">{item.publicAttribution || item.sourceLabel}</a> : (item.publicAttribution || item.sourceLabel)}
                    {item.confirmedBy?.length ? ` · Confirmed by: ${item.confirmedBy.join(', ')}` : ''}
                    {item.media?.length ? ` · Media: ${item.media.length}` : ''}
                  </div>
                  {!!item.moderationFlags?.length && <div style={{ marginTop: 8, color: '#b45309', fontSize: 13 }}>Flags: {item.moderationFlags.join(', ')}</div>}
                  {item.rejectionReason && <div style={{ marginTop: 8, color: '#dc2626', fontSize: 13 }}>Reason: {item.rejectionReason}</div>}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  <button onClick={() => newsAction(item.id, 'approve')} style={{ ...button, background: '#059669', color: 'white' }}>Approve</button>
                  <button onClick={() => { const reason = window.prompt('Reject reason (optional):') || undefined; newsAction(item.id, 'reject', { reason }) }} style={{ ...button, background: '#dc2626', color: 'white' }}>Reject</button>
                  <button onClick={() => newsAction(item.id, 'duplicate', { reason: 'duplicate' })} style={{ ...button, background: '#f59e0b', color: 'white' }}>Duplicate</button>
                  <button onClick={() => startEdit(item)} style={{ ...button, background: '#e2e8f0', color: '#0f172a' }}>Edit</button>
                </div>
              </div>

              {editingId === item.id && (
                <div style={{ marginTop: 16, padding: 14, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, display: 'grid', gap: 10 }}>
                  <input value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} placeholder="Title" style={{ padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }} />
                  <textarea value={draft.summary} onChange={e => setDraft({ ...draft, summary: e.target.value })} rows={4} placeholder="Summary (up to 240 chars for approval)" style={{ padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }} />
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <select value={draft.category} onChange={e => setDraft({ ...draft, category: e.target.value })} style={{ padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }}>
                      {categories.map(c => <option key={c} value={c}>{NEWS_CATEGORY_LABELS[c]}</option>)}
                    </select>
                    <input value={draft.publicAttribution} onChange={e => setDraft({ ...draft, publicAttribution: e.target.value })} placeholder="Public attribution" style={{ flex: 1, minWidth: 220, padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }} />
                    <input value={draft.moderationFlags} onChange={e => setDraft({ ...draft, moderationFlags: e.target.value })} placeholder="flags, comma separated" style={{ flex: 1, minWidth: 220, padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }} />
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button onClick={() => newsAction(item.id, 'edit', { ...draft, moderationFlags: draft.moderationFlags.split(',').map(flag => flag.trim()).filter(Boolean) })} style={{ ...button, background: '#2563eb', color: 'white' }}>Save edits</button>
                    <button onClick={() => setEditingId(null)} style={{ ...button, background: '#e2e8f0', color: '#0f172a' }}>Cancel</button>
                  </div>
                </div>
              )}
            </article>
          ))}
          {!loading && data && data.items.length === 0 && <div style={{ background: 'white', padding: 40, borderRadius: 14, textAlign: 'center', color: '#64748b' }}>No news items for this filter.</div>}
        </div>
      </section>
    </main>
  )
}
