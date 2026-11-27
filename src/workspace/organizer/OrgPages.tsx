import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Card, Empty, ErrorBox, Kpi, Loading, PageHeader, Status, fmtDate, must, useAsync, type Row } from '../../lib/ui'
import { useWorkspace } from '../Workspace'

export interface OrgData { ex: Row[]; apps: Row[]; booths: Row[]; rfqs: Row[]; meetings: Row[]; visits: Row[] }

// One load of everything the organizer can see; every number in the workspace is computed from these rows.
export function useOrganizerData() {
  const { org } = useWorkspace()
  return useAsync<OrgData>(async () => {
    const ex = must(await supabase.from('exhibitions').select('*').eq('organizer_org_id', org!.id).order('created_at', { ascending: false })) as Row[]
    const ids = ex.map((e) => e.id)
    const empty: OrgData = { ex, apps: [], booths: [], rfqs: [], meetings: [], visits: [] }
    if (!ids.length) return empty
    const [a, b] = await Promise.all([
      supabase.from('exhibition_applications').select('id, exhibition_id, status, created_at, message, exhibitor_org_id, organizations(name, sector, wilaya)').in('exhibition_id', ids).order('created_at', { ascending: false }),
      supabase.from('booths').select('id, exhibition_id, title, is_published, updated_at, exhibitor_org_id, organizations(name)').in('exhibition_id', ids),
    ])
    const apps = must(a) as Row[], booths = must(b) as Row[]
    const bids = booths.map((x) => x.id)
    if (!bids.length) return { ...empty, apps, booths }
    const [r, m, v] = await Promise.all([
      supabase.from('rfq_requests').select('id, booth_id, kind, name, email, message, status, created_at, products(name)').in('booth_id', bids).order('created_at', { ascending: false }).limit(500),
      supabase.from('meetings').select('id, booth_id, proposed_at, status, created_at, profiles(full_name, email)').in('booth_id', bids).order('proposed_at', { ascending: false }).limit(500),
      supabase.from('booth_visits').select('booth_id, created_at').in('booth_id', bids).limit(10000),
    ])
    return { ex, apps, booths, rfqs: must(r) as Row[], meetings: must(m) as Row[], visits: must(v) as Row[] }
  }, [org?.id])
}
export const modeLabel: Record<string, string> = { virtual: 'افتراضي', physical_with_digital: 'حضوري مع امتداد رقمي', hybrid: 'هجين' }

export function OrgOverview() {
  const { data, error, loading } = useOrganizerData()
  if (loading) return <Loading />
  if (error || !data) return <ErrorBox m={'تعذّر التحميل: ' + error} />
  const today = new Date().toISOString().slice(0, 10)
  const approved = data.apps.filter((a) => a.status === 'approved')
  const upcoming = data.ex.filter((e) => e.starts_at && e.starts_at >= today && e.status !== 'archived').sort((a, b) => a.starts_at.localeCompare(b.starts_at)).slice(0, 5)
  const feed = [
    ...data.apps.map((a) => ({ t: a.created_at, text: `طلب مشاركة من ${a.organizations?.name ?? 'شركة'} (${a.status === 'pending' ? 'بانتظار المراجعة' : a.status === 'approved' ? 'مقبول' : 'مرفوض'})` })),
    ...data.rfqs.map((r) => ({ t: r.created_at, text: `${r.kind === 'quote' ? 'طلب عرض سعر' : 'رسالة'} من ${r.name}` })),
  ].sort((a, b) => b.t.localeCompare(a.t)).slice(0, 8)
  return (
    <>
      <PageHeader title="نظرة عامة" crumbs={[['مساحة المنظّم']]} actions={<Link className="btn" to="/organizer/exhibitions/new"><Plus size={16} /> معرض جديد</Link>} />
      <div className="kpis">
        <Kpi label="إجمالي المعارض" value={data.ex.length} />
        <Kpi label="المعارض المنشورة" value={data.ex.filter((e) => e.status === 'published').length} />
        <Kpi label="طلبات مشاركة معلّقة" value={data.apps.filter((a) => a.status === 'pending').length} />
        <Kpi label="الشركات المشاركة" value={new Set(approved.map((a) => a.exhibitor_org_id)).size} />
        <Kpi label="رسائل وطلبات الأجنحة" value={data.rfqs.length} />
      </div>
      {data.ex.length === 0 ? <Empty title="لم تنشئ أي معرض بعد">ابدأ بإنشاء معرضك الأول من زر "معرض جديد".</Empty> : (
        <div className="two-col">
          <Card title="آخر النشاط">{feed.length === 0 ? <p className="meta">لا نشاط بعد.</p> : <ul className="feed">{feed.map((f, i) => <li key={i}>{f.text} <span className="meta">· {fmtDate(f.t)}</span></li>)}</ul>}</Card>
          <Card title="المعارض القادمة">{upcoming.length === 0 ? <p className="meta">لا معارض قادمة بتاريخ بداية محدد.</p> : <ul className="feed">{upcoming.map((e) => <li key={e.id}><Link to={`/organizer/exhibitions/${e.id}`}>{e.title}</Link><br /><span className="meta">{fmtDate(e.starts_at)}</span></li>)}</ul>}</Card>
        </div>)}
    </>
  )
}

export function OrgExhibitions() {
  const { data, error, loading } = useOrganizerData()
  const [q, setQ] = useState(''); const [st, setSt] = useState('')
  const rows = useMemo(() => (data?.ex ?? []).filter((e) => (!st || e.status === st) && (!q || e.title.toLowerCase().includes(q.toLowerCase()))), [data, q, st])
  return (
    <>
      <PageHeader title="معارضي" crumbs={[['مساحة المنظّم', '/organizer'], ['معارضي']]} actions={<Link className="btn" to="/organizer/exhibitions/new"><Plus size={16} /> معرض جديد</Link>} />
      <ErrorBox m={error} />
      {loading ? <Loading /> : !data || data.ex.length === 0 ? <Empty title="لا توجد معارض">أنشئ معرضك الأول لتبدأ باستقبال الشركات.</Empty> : (
        <Card>
          <div className="toolbar">
            <input type="search" placeholder="ابحث باسم المعرض" aria-label="بحث" value={q} onChange={(e) => setQ(e.target.value)} />
            <select aria-label="الحالة" value={st} onChange={(e) => setSt(e.target.value)}><option value="">كل الحالات</option><option value="draft">مسودة</option><option value="published">منشور</option><option value="archived">مؤرشف</option></select>
          </div>
          {rows.length === 0 ? <p className="meta">لا نتائج مطابقة.</p> : (
            <div className="tbl-wrap"><table className="dt"><thead><tr><th>المعرض</th><th>الحالة</th><th>البداية</th><th>النهاية</th><th>العارضون</th><th>الأجنحة</th><th></th></tr></thead><tbody>
              {rows.map((e) => (
                <tr key={e.id}>
                  <td><Link to={`/organizer/exhibitions/${e.id}`}><b>{e.title}</b></Link><br /><span className="meta">{modeLabel[e.mode]}</span></td>
                  <td><Status s={e.status} /></td><td>{fmtDate(e.starts_at)}</td><td>{fmtDate(e.ends_at)}</td>
                  <td>{data.apps.filter((a) => a.exhibition_id === e.id && a.status === 'approved').length}</td>
                  <td>{data.booths.filter((b) => b.exhibition_id === e.id).length}</td>
                  <td><Link to={`/organizer/exhibitions/${e.id}`}>فتح</Link> · <Link to={`/organizer/exhibitions/${e.id}/edit`}>تعديل</Link></td>
                </tr>))}
            </tbody></table></div>)}
        </Card>)}
    </>
  )
}
