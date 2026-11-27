import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { Card, ErrorBox, FileUpload, Loading, PageHeader, Thumb, type Row } from '../../lib/ui'
import { useWorkspace } from '../Workspace'

const STEPS = ['المعلومات الأساسية', 'الهوية والوصف', 'التواريخ والنوع', 'إعدادات المشاركة', 'المراجعة والنشر']
const slugify = (t: string) => (t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'expo') + '-' + Math.random().toString(36).slice(2, 7)
const blank = { title: '', sector: '', city: '', description: '', logo_url: '', cover_url: '', mode: 'virtual', starts_at: '', ends_at: '', requires_approval: true, max_exhibitors: '' }

export default function Wizard() {
  const { id } = useParams()
  const { org } = useWorkspace()
  const nav = useNavigate()
  const [f, setF] = useState<Record<string, any>>(blank) // eslint-disable-line
  const [step, setStep] = useState(0)
  const [loading, setLoading] = useState(Boolean(id))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('draft')
  const set = (k: string, v: unknown) => setF((p) => ({ ...p, [k]: v }))

  useEffect(() => {
    if (!id) return
    supabase.from('exhibitions').select('*').eq('id', id).eq('organizer_org_id', org!.id).maybeSingle().then(({ data, error }) => {
      if (error || !data) setError(error?.message ?? 'المعرض غير موجود.')
      else { const r = data as Row; setStatus(r.status); setF({ ...blank, ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v ?? blank[k as keyof typeof blank] ?? ''])), max_exhibitors: r.max_exhibitors ?? '' }) }
      setLoading(false)
    })
  }, [id, org])

  function check(s: number): string {
    if (s === 0 && String(f.title).trim().length < 3) return 'اسم المعرض مطلوب (3 أحرف على الأقل).'
    if (s === 2 && f.starts_at && f.ends_at && f.ends_at < f.starts_at) return 'تاريخ النهاية يجب أن يكون بعد البداية.'
    if (s === 3 && f.max_exhibitors !== '' && Number(f.max_exhibitors) < 1) return 'الحد الأقصى للعارضين يجب أن يكون 1 أو أكثر.'
    return ''
  }
  function next() { const m = check(step); setError(m); if (!m) setStep(step + 1) }
  async function save(publish: boolean | null) {
    for (let s = 0; s < 4; s++) { const m = check(s); if (m) { setError(m); setStep(s); return } }
    setBusy(true); setError('')
    const payload = {
      title: String(f.title).trim(), sector: f.sector || null, city: f.city || null, description: f.description || null, logo_url: f.logo_url || null, cover_url: f.cover_url || null,
      mode: f.mode, starts_at: f.starts_at || null, ends_at: f.ends_at || null, requires_approval: f.requires_approval, max_exhibitors: f.max_exhibitors === '' ? null : Number(f.max_exhibitors),
      status: publish === null ? status : publish ? 'published' : 'draft',
    }
    const res = id
      ? await supabase.from('exhibitions').update(payload).eq('id', id).select('id').single()
      : await supabase.from('exhibitions').insert({ ...payload, organizer_org_id: org!.id, slug: slugify(payload.title) }).select('id').single()
    setBusy(false)
    if (res.error) setError('تعذّر الحفظ: ' + res.error.message); else nav(`/organizer/exhibitions/${(res.data as Row).id}`)
  }
  if (loading) return <Loading />
  return (
    <>
      <PageHeader title={id ? 'تعديل المعرض' : 'معرض جديد'} crumbs={[['مساحة المنظّم', '/organizer'], ['معارضي', '/organizer/exhibitions'], [id ? 'تعديل' : 'جديد']]} />
      <div className="steps-bar">{STEPS.map((s, i) => <span key={s} className={i === step ? 'on' : i < step ? 'done' : ''}>{i + 1}. {s}</span>)}</div>
      <Card>
        {step === 0 && <div className="form-grid">
          <div className="wide"><label htmlFor="title">اسم المعرض</label><input id="title" value={f.title} onChange={(e) => set('title', e.target.value)} /></div>
          <div><label htmlFor="sector">القطاع</label><input id="sector" value={f.sector} onChange={(e) => set('sector', e.target.value)} /></div>
          <div><label htmlFor="city">المدينة</label><input id="city" value={f.city} onChange={(e) => set('city', e.target.value)} /></div>
        </div>}
        {step === 1 && <div className="form-grid">
          <div className="wide"><label htmlFor="desc">الوصف</label><textarea id="desc" rows={5} value={f.description} onChange={(e) => set('description', e.target.value)} /></div>
          <div><label>الشعار</label><Thumb url={f.logo_url} size={72} /><FileUpload orgId={org!.id} kind="exhibition-logo" accept="image" label="ارفع الشعار" onUploaded={(u) => set('logo_url', u)} /></div>
          <div><label>صورة الغلاف</label><Thumb url={f.cover_url} size={72} /><FileUpload orgId={org!.id} kind="exhibition-cover" accept="image" label="ارفع الغلاف" onUploaded={(u) => set('cover_url', u)} /></div>
        </div>}
        {step === 2 && <div className="form-grid">
          <div className="wide"><label htmlFor="mode">نوع المعرض</label><select id="mode" value={f.mode} onChange={(e) => set('mode', e.target.value)}><option value="virtual">افتراضي</option><option value="physical_with_digital">حضوري مع امتداد رقمي</option><option value="hybrid">هجين</option></select></div>
          <div><label htmlFor="s">تاريخ البداية</label><input id="s" type="date" value={f.starts_at} onChange={(e) => set('starts_at', e.target.value)} /></div>
          <div><label htmlFor="e">تاريخ النهاية</label><input id="e" type="date" value={f.ends_at} onChange={(e) => set('ends_at', e.target.value)} /></div>
        </div>}
        {step === 3 && <div className="form-grid">
          <div className="wide"><label htmlFor="ra">قبول طلبات المشاركة</label>
            <select id="ra" value={f.requires_approval ? 'y' : 'n'} onChange={(e) => set('requires_approval', e.target.value === 'y')}><option value="y">أراجع كل طلب يدوياً</option><option value="n">قبول تلقائي لكل من يتقدّم</option></select></div>
          <div><label htmlFor="mx">الحد الأقصى للعارضين (اختياري)</label><input id="mx" type="number" min={1} value={f.max_exhibitors} onChange={(e) => set('max_exhibitors', e.target.value)} /></div>
        </div>}
        {step === 4 && <dl className="review">
          <p><b>{f.title}</b> — {f.sector || 'بدون قطاع'}{f.city ? ' — ' + f.city : ''}</p>
          <p className="meta">{f.mode === 'virtual' ? 'افتراضي' : f.mode === 'hybrid' ? 'هجين' : 'حضوري مع امتداد رقمي'} · {f.starts_at || '—'} إلى {f.ends_at || '—'}</p>
          <p className="meta">{f.requires_approval ? 'مراجعة يدوية للطلبات' : 'قبول تلقائي'}{f.max_exhibitors ? ' · حتى ' + f.max_exhibitors + ' عارضاً' : ''}</p>
          <p className="meta">الحفظ كمسودة لا يظهر المعرض للزوار. النشر يجعله ظاهراً في دليل المعارض.</p>
        </dl>}
        <ErrorBox m={error} />
        <div className="actions-row">
          {step > 0 && <button type="button" onClick={() => { setError(''); setStep(step - 1) }}>السابق</button>}
          {step < 4 && <button type="button" className="primary" onClick={next}>التالي</button>}
          {step === 4 && <>
            <button type="button" disabled={busy} onClick={() => save(id ? null : false)}>{id ? 'احفظ التعديلات' : 'احفظ كمسودة'}</button>
            {status !== 'published' && <button type="button" className="primary" disabled={busy} onClick={() => save(true)}>انشر الآن</button>}
          </>}
        </div>
      </Card>
    </>
  )
}
