import { useCallback, useEffect, useState, type ChangeEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from './supabase'
import { safeUrl, statusLabel } from './util'

export type Row = Record<string, any> // eslint-disable-line

export function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message)
  return r.data as T
}
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(async () => {
    setLoading(true); setError('')
    try { setData(await fn()) } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    setLoading(false)
  }, deps)
  useEffect(() => { run() }, [run])
  return { data, error, loading, reload: run }
}

export function PageHeader({ title, crumbs = [], actions }: { title: string; crumbs?: [string, string?][]; actions?: ReactNode }) {
  return (
    <div className="ph">
      <nav className="crumbs" aria-label="مسار التنقل">{crumbs.map(([l, to], i) => (to ? <Link key={i} to={to}>{l}</Link> : <span key={i}>{l}</span>))}</nav>
      <div className="ph-row"><h1>{title}</h1><div className="ph-actions">{actions}</div></div>
    </div>
  )
}
export const Kpi = ({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) => (
  <div className="kpi"><span className="kpi-l">{label}</span><span className="kpi-v">{value}</span>{hint && <span className="kpi-h">{hint}</span>}</div>
)
const tone: Record<string, string> = { published: 'g', approved: 'g', active: 'g', answered: 'g', pending: 'a', new: 'a', draft: 'a', contacted: 'a', rejected: 'r', closed: 'n', archived: 'n', expired: 'n', cancelled: 'n' }
export const Status = ({ s }: { s: string }) => <span className={'pill ' + (tone[s] ?? 'n')}>{statusLabel[s] ?? s}</span>
export const Loading = () => <p className="state" role="status">جارٍ التحميل…</p>
export const ErrorBox = ({ m }: { m: string }) => (m ? <p className="msg err" role="alert">{m}</p> : null)
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="empty-state"><b>{title}</b>{children && <p>{children}</p>}</div>
export const Card = ({ title, children, actions }: { title?: string; children: ReactNode; actions?: ReactNode }) => (
  <section className="card">{(title || actions) && <div className="card-h"><h2>{title}</h2>{actions}</div>}{children}</section>
)
export const fmtDate = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString('ar') : '—')

export function ConfirmButton({ onConfirm, message, children, danger = true }: { onConfirm: () => Promise<void> | void; message: string; children: ReactNode; danger?: boolean }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <>
      <button type="button" className={danger ? 'btn-danger' : ''} onClick={() => setOpen(true)}>{children}</button>
      {open && (
        <div className="modal-back" role="dialog" aria-modal="true">
          <div className="modal"><p>{message}</p>
            <div className="modal-actions">
              <button type="button" onClick={() => setOpen(false)}>إلغاء</button>
              <button type="button" className="btn-danger solid" disabled={busy} onClick={async () => { setBusy(true); await onConfirm(); setBusy(false); setOpen(false) }}>تأكيد</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export function Thumb({ url, size = 56 }: { url?: string | null; size?: number }) {
  const u = safeUrl(url)
  return u ? <img src={u} alt="" className="thumb" style={{ width: size, height: size }} /> : <div className="thumb none" style={{ width: size, height: size }} aria-hidden="true" />
}

const MAX_BYTES = 10 * 1024 * 1024
// Uploads into the public-assets bucket under <orgId>/<kind>/. Storage policies enforce the folder rule on the server.
export function FileUpload({ orgId, kind, accept, label, onUploaded }: { orgId: string; kind: string; accept: 'image' | 'pdf'; label: string; onUploaded: (url: string) => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; e.target.value = ''
    if (!file) return
    const ok = accept === 'pdf' ? ['application/pdf'] : ['image/jpeg', 'image/png', 'image/webp']
    if (!ok.includes(file.type)) { setErr(accept === 'pdf' ? 'الملف يجب أن يكون PDF.' : 'الصورة يجب أن تكون JPG أو PNG أو WebP.'); return }
    if (file.size > MAX_BYTES) { setErr('الحجم الأقصى 10 ميغابايت.'); return }
    setBusy(true); setErr('')
    const ext = (file.name.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '')
    const path = `${orgId}/${kind}/${crypto.randomUUID()}.${ext}`
    const { error } = await supabase.storage.from('public-assets').upload(path, file, { contentType: file.type })
    setBusy(false)
    if (error) { setErr('تعذّر الرفع: ' + error.message); return }
    onUploaded(supabase.storage.from('public-assets').getPublicUrl(path).data.publicUrl)
  }
  return (
    <div className="upload">
      <label className="upload-btn">{busy ? 'جارٍ الرفع…' : label}
        <input type="file" hidden disabled={busy} onChange={pick} accept={accept === 'pdf' ? 'application/pdf' : 'image/jpeg,image/png,image/webp'} /></label>
      <ErrorBox m={err} />
    </div>
  )
}
