import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { Card, ConfirmButton, Empty, ErrorBox, Kpi, Loading, PageHeader, Status, fmtDate, type Row } from '../../lib/ui'
import { modeLabel, useOrganizerData, type OrgData } from './OrgPages'

interface Ctx { ex: Row; d: OrgData; reload: () => void }
export const useCtx = () => useOutletContext<Ctx>()
const TABS: [string, string, boolean?][] = [['', 'نظرة عامة', true], ['exhibitors', 'الشركات والطلبات'], ['booths', 'الأجنحة'], ['layout', 'المخطط والتجربة 3D'], ['inquiries', 'الرسائل'], ['meetings', 'الاجتماعات'], ['analytics', 'التحليلات'], ['settings', 'الإعدادات']]

export function ExhibitionLayout() {
  const { id } = useParams()
  const { data, error, loading, reload } = useOrganizerData()
  if (loading) return <Loading />
  const ex = data?.ex.find((e) => e.id === id)
  if (error || !data || !ex) return <><ErrorBox m={error} /><Empty title="المعرض غير موجود">قد يكون محذوفاً أو تابعاً لمنظّم آخر. <Link to="/organizer/exhibitions">العودة إلى معارضي</Link></Empty></>
  return (
    <>
      <PageHeader title={ex.title} crumbs={[['مساحة المنظّم', '/organizer'], ['معارضي', '/organizer/exhibitions'], [ex.title]]}
        actions={<><Status s={ex.status} />{ex.status === 'published' && <Link className="btn alt" to={`/e/${ex.id}`} target="_blank">الصفحة العامة</Link>}</>} />
      <nav className="tabsbar">{TABS.map(([p, l, end]) => <NavLink key={p} end={end} to={`/organizer/exhibitions/${ex.id}${p ? '/' + p : ''}`} className={({ isActive }) => (isActive ? 'on' : '')}>{l}</NavLink>)}</nav>
      <Outlet context={{ ex, d: data, reload }} />
    </>
  )
}

async function setExStatus(id: string, status: string, reload: () => void, setErr: (m: string) => void) {
  const { error } = await supabase.from('exhibitions').update({ status }).eq('id', id)
  if (error) setErr('تعذّر تغيير الحالة: ' + error.message); else reload()
}

export function ExOverview() {
  const { ex, d, reload } = useCtx()
  const [err, setErr] = useState('')
  const apps = d.apps.filter((a) => a.exhibition_id === ex.id), booths = d.booths.filter((b) => b.exhibition_id === ex.id)
  const bids = new Set(booths.map((b) => b.id))
  return (
    <>
      <div className="kpis">
        <Kpi label="شركات مقبولة" value={apps.filter((a) => a.status === 'approved').length} hint={ex.max_exhibitors ? 'من أصل ' + ex.max_exhibitors : undefined} />
        <Kpi label="طلبات معلّقة" value={apps.filter((a) => a.status === 'pending').length} />
        <Kpi label="الأجنحة المنشورة" value={booths.filter((b) => b.is_published).length} hint={'من ' + booths.length} />
        <Kpi label="رسائل وطلبات" value={d.rfqs.filter((r) => bids.has(r.booth_id)).length} />
        <Kpi label="زيارات الأجنحة" value={d.visits.filter((v) => bids.has(v.booth_id)).length} />
      </div>
      <Card title="تفاصيل المعرض" actions={<Link className="btn alt" to={`/organizer/exhibitions/${ex.id}/edit`}>تعديل</Link>}>
        <p>{ex.description || <span className="meta">لا وصف بعد.</span>}</p>
        <p className="meta">{modeLabel[ex.mode]} · {ex.sector || 'بدون قطاع'}{ex.city ? ' · ' + ex.city : ''} · {fmtDate(ex.starts_at)} إلى {fmtDate(ex.ends_at)}</p>
        <p className="meta">{ex.requires_approval ? 'مراجعة يدوية لطلبات المشاركة' : 'قبول تلقائي لطلبات المشاركة'}</p>
        <ErrorBox m={err} />
        <div className="actions-row">{ex.status === 'published'
          ? <button onClick={() => setExStatus(ex.id, 'draft', reload, setErr)}>أوقف النشر</button>
          : <button className="primary" onClick={() => setExStatus(ex.id, 'published', reload, setErr)}>انشر المعرض</button>}</div>
      </Card>
    </>
  )
}

export function ExExhibitors() {
  const { ex, d, reload } = useCtx()
  const [f, setF] = useState(''); const [err, setErr] = useState('')
  const rows = d.apps.filter((a) => a.exhibition_id === ex.id && (!f || a.status === f))
  async function review(id: string, status: string) {
    setErr('')
    const { error } = await supabase.from('exhibition_applications').update({ status }).eq('id', id)
    if (error) setErr('تعذّر تحديث الطلب: ' + error.message); else reload()
  }
  return (
    <Card title="الشركات وطلبات المشاركة" actions={<select aria-label="تصفية" value={f} onChange={(e) => setF(e.target.value)}><option value="">الكل</option><option value="pending">معلّقة</option><option value="approved">مقبولة</option><option value="rejected">مرفوضة</option></select>}>
      <ErrorBox m={err} />
      {rows.length === 0 ? <Empty title="لا طلبات بعد">{ex.status === 'published' ? 'ستظهر هنا عندما تتقدم الشركات.' : 'انشر المعرض ليتمكن العارضون من التقدّم.'}</Empty> : (
        <div className="tbl-wrap"><table className="dt"><thead><tr><th>الشركة</th><th>القطاع</th><th>الولاية</th><th>التاريخ</th><th>الحالة</th><th></th></tr></thead><tbody>
          {rows.map((a) => <tr key={a.id}><td><b>{a.organizations?.name}</b></td><td>{a.organizations?.sector ?? '—'}</td><td>{a.organizations?.wilaya ?? '—'}</td><td>{fmtDate(a.created_at)}</td><td><Status s={a.status} /></td>
            <td>{a.status === 'pending' && <span className="rowflex"><button className="primary" onClick={() => review(a.id, 'approved')}>اقبل</button><button className="btn-danger" onClick={() => review(a.id, 'rejected')}>ارفض</button></span>}</td></tr>)}
        </tbody></table></div>)}
    </Card>
  )
}

export function ExBooths() {
  const { ex, d } = useCtx()
  const booths = d.booths.filter((b) => b.exhibition_id === ex.id)
  return (
    <Card title="الأجنحة">
      {booths.length === 0 ? <Empty title="لا أجنحة بعد">تنشئ الشركات المقبولة أجنحتها من مساحتها الخاصة.</Empty> : (
        <div className="tbl-wrap"><table className="dt"><thead><tr><th>الجناح</th><th>الشركة</th><th>النشر</th><th>الزيارات</th><th>آخر تحديث</th><th></th></tr></thead><tbody>
          {booths.map((b) => <tr key={b.id}><td><b>{b.title}</b></td><td>{b.organizations?.name}</td><td><Status s={b.is_published ? 'published' : 'draft'} /></td>
            <td>{d.visits.filter((v) => v.booth_id === b.id).length}</td><td>{fmtDate(b.updated_at)}</td><td>{b.is_published && ex.status === 'published' && <Link to={`/b/${b.id}`} target="_blank">معاينة</Link>}</td></tr>)}
        </tbody></table></div>)}
    </Card>
  )
}

export function ExInquiries() {
  const { ex, d } = useCtx()
  const [f, setF] = useState('')
  const bmap = new Map(d.booths.filter((b) => b.exhibition_id === ex.id).map((b) => [b.id, b]))
  const rows = d.rfqs.filter((r) => bmap.has(r.booth_id) && (!f || r.status === f))
  return (
    <Card title="رسائل وطلبات الزوار" actions={<select aria-label="تصفية" value={f} onChange={(e) => setF(e.target.value)}><option value="">الكل</option><option value="new">جديدة</option><option value="answered">تم الرد</option><option value="closed">مغلقة</option></select>}>
      <p className="meta">للاطلاع فقط. تردّ الشركة العارضة من صندوقها وتغيّر حالة الطلب.</p>
      {rows.length === 0 ? <Empty title="لا رسائل">تظهر هنا رسائل الزوار الموجّهة إلى أجنحة هذا المعرض.</Empty> : (
        <ul className="feed">{rows.map((r) => <li key={r.id}><b>{r.kind === 'quote' ? 'طلب عرض سعر' : 'رسالة'}</b> من {r.name} إلى {bmap.get(r.booth_id)?.title}{r.products?.name ? ' (' + r.products.name + ')' : ''} <Status s={r.status} /><br /><span className="meta">{r.message.slice(0, 140)} · {fmtDate(r.created_at)}</span></li>)}</ul>)}
    </Card>
  )
}

export function ExMeetings() {
  const { ex, d } = useCtx()
  const bmap = new Map(d.booths.filter((b) => b.exhibition_id === ex.id).map((b) => [b.id, b]))
  const rows = d.meetings.filter((m) => bmap.has(m.booth_id))
  return (
    <Card title="طلبات الاجتماعات">
      {rows.length === 0 ? <Empty title="لا طلبات اجتماعات">يطلب الزوار المسجّلون الاجتماعات من صفحة الجناح، وتديرها الشركة العارضة.</Empty> : (
        <div className="tbl-wrap"><table className="dt"><thead><tr><th>الجناح</th><th>الطالب</th><th>الموعد المقترح</th><th>الحالة</th></tr></thead><tbody>
          {rows.map((m) => <tr key={m.id}><td>{bmap.get(m.booth_id)?.title}</td><td>{m.profiles?.full_name || m.profiles?.email || '—'}</td><td>{new Date(m.proposed_at).toLocaleString('ar')}</td><td><Status s={m.status} /></td></tr>)}
        </tbody></table></div>)}
    </Card>
  )
}

export function ExAnalytics() {
  const { ex, d } = useCtx()
  const booths = d.booths.filter((b) => b.exhibition_id === ex.id)
  const ids = new Set(booths.map((b) => b.id))
  const visits = d.visits.filter((v) => ids.has(v.booth_id))
  const days = new Map<string, number>()
  visits.forEach((v) => { const k = String(v.created_at).slice(0, 10); days.set(k, (days.get(k) ?? 0) + 1) })
  const series = [...days.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 14)
  const max = Math.max(1, ...series.map(([, n]) => n))
  return (
    <>
      <div className="kpis"><Kpi label="إجمالي الزيارات" value={visits.length} /><Kpi label="الرسائل والطلبات" value={d.rfqs.filter((r) => ids.has(r.booth_id)).length} /><Kpi label="طلبات الاجتماعات" value={d.meetings.filter((m) => ids.has(m.booth_id)).length} /></div>
      <div className="two-col">
        <Card title="الأجنحة">{booths.length === 0 ? <p className="meta">لا أجنحة بعد.</p> : (
          <div className="tbl-wrap"><table className="dt"><thead><tr><th>الجناح</th><th>زيارات</th><th>رسائل</th></tr></thead><tbody>
            {booths.map((b) => <tr key={b.id}><td>{b.title}</td><td>{visits.filter((v) => v.booth_id === b.id).length}</td><td>{d.rfqs.filter((r) => r.booth_id === b.id).length}</td></tr>)}</tbody></table></div>)}</Card>
        <Card title="الزيارات اليومية (آخر 14 يوماً بها زيارات)">{series.length === 0 ? <p className="meta">لا زيارات مسجّلة بعد.</p> : (
          <ul className="feed">{series.map(([day, n]) => <li key={day}><span className="meta">{day}</span> <b>{n}</b><div className="bar" style={{ width: (n / max) * 100 + '%' }} /></li>)}</ul>)}</Card>
      </div>
      <p className="meta">الأرقام محسوبة من سجلات الزيارات الفعلية (حتى 10,000 سجل).</p>
    </>
  )
}

export function ExSettings() {
  const { ex, reload } = useCtx()
  const nav = useNavigate(); const [err, setErr] = useState('')
  async function remove() {
    const { error } = await supabase.from('exhibitions').delete().eq('id', ex.id)
    if (error) setErr('تعذّر الحذف: ' + error.message); else nav('/organizer/exhibitions')
  }
  return (
    <Card title="إعدادات المعرض">
      <ErrorBox m={err} />
      <div className="actions-row">
        <Link className="btn alt" to={`/organizer/exhibitions/${ex.id}/edit`}>تعديل البيانات</Link>
        {ex.status === 'published' ? <button onClick={() => setExStatus(ex.id, 'draft', reload, setErr)}>أوقف النشر</button> : <button className="primary" onClick={() => setExStatus(ex.id, 'published', reload, setErr)}>انشر</button>}
        {ex.status !== 'archived' && <ConfirmButton danger={false} message="أرشفة المعرض تخفيه عن الزوار. يمكنك إعادته لاحقاً." onConfirm={() => setExStatus(ex.id, 'archived', reload, setErr)}>أرشِف</ConfirmButton>}
        <ConfirmButton message="حذف المعرض يحذف أجنحته ومنتجاته ورسائله نهائياً. هل أنت متأكد؟" onConfirm={remove}>احذف المعرض</ConfirmButton>
      </div>
    </Card>
  )
}
