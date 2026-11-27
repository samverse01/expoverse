import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { Card, Empty, ErrorBox, Kpi, Loading, PageHeader, Status, fmtDate, must, useAsync, type Row } from '../../lib/ui'
import { useWorkspace } from '../Workspace'

export interface ExData { apps: Row[]; booths: Row[]; products: Row[]; rfqs: Row[]; meetings: Row[]; open: Row[] }

export function useExhibitorData() {
  const { org } = useWorkspace()
  return useAsync<ExData>(async () => {
    const [a, b, o] = await Promise.all([
      supabase.from('exhibition_applications').select('id, exhibition_id, status, created_at, exhibitions(title, starts_at, status)').eq('exhibitor_org_id', org!.id).order('created_at', { ascending: false }),
      supabase.from('booths').select('*, exhibitions(title, status)').eq('exhibitor_org_id', org!.id).order('updated_at', { ascending: false }),
      supabase.from('exhibitions').select('id, title, sector, city, starts_at, ends_at, max_exhibitors, requires_approval').eq('status', 'published').order('starts_at', { ascending: true }),
    ])
    const apps = must(a) as Row[], booths = must(b) as Row[], open = must(o) as Row[]
    const bids = booths.map((x) => x.id)
    if (!bids.length) return { apps, booths, open, products: [], rfqs: [], meetings: [] }
    const [p, r, m] = await Promise.all([
      supabase.from('products').select('*, booths(title)').in('booth_id', bids).order('created_at', { ascending: false }),
      supabase.from('rfq_requests').select('id, booth_id, product_id, kind, name, email, message, status, created_at, booths(title), products(name)').in('booth_id', bids).order('created_at', { ascending: false }).limit(500),
      supabase.from('meetings').select('id, booth_id, proposed_at, status, created_at, profiles(full_name, email, phone), booths(title)').in('booth_id', bids).order('proposed_at', { ascending: false }).limit(500),
    ])
    return { apps, booths, open, products: must(p) as Row[], rfqs: must(r) as Row[], meetings: must(m) as Row[] }
  }, [org?.id])
}

export function ExOverview() {
  const { org } = useWorkspace()
  const { data, error, loading } = useExhibitorData()
  if (loading) return <Loading />
  if (error || !data || !org) return <ErrorBox m={'تعذّر التحميل: ' + error} />
  const fields = [org.sector, org.wilaya, org.description, org.logo_url]
  const pct = Math.round((fields.filter(Boolean).length / fields.length) * 100)
  return (
    <>
      <PageHeader title={org.name} crumbs={[['مساحة الشركة']]} />
      {pct < 100 && <Card><b>اكتمال ملف الشركة: {pct}%</b> <Link to="/exhibitor/settings">أكمل الملف</Link><div className="bar" style={{ width: pct + '%' }} /></Card>}
      <div className="kpis">
        <Kpi label="معارض مشاركة فيها" value={data.apps.filter((a) => a.status === 'approved').length} />
        <Kpi label="أجنحة منشورة" value={data.booths.filter((b) => b.is_published).length} hint={'من ' + data.booths.length} />
        <Kpi label="المنتجات" value={data.products.length} />
        <Kpi label="رسائل جديدة" value={data.rfqs.filter((r) => r.status === 'new').length} />
        <Kpi label="اجتماعات معلّقة" value={data.meetings.filter((m) => m.status === 'pending').length} />
      </div>
      {data.apps.length === 0 ? <Empty title="لم تتقدّم لأي معرض بعد">تصفّح <Link to="/exhibitor/exhibitions">المعارض المفتوحة</Link> وقدّم طلب مشاركة.</Empty> : (
        <Card title="آخر الرسائل">{data.rfqs.length === 0 ? <p className="meta">لا رسائل بعد. تصلك هنا عندما يتواصل معك زائر.</p> : (
          <ul className="feed">{data.rfqs.slice(0, 6).map((r) => <li key={r.id}><b>{r.name}</b> — {r.message.slice(0, 90)} <span className="meta">· {fmtDate(r.created_at)}</span></li>)}</ul>)}</Card>)}
    </>
  )
}

export function ExOpenExhibitions() {
  const { org } = useWorkspace()
  const { data, error, loading, reload } = useExhibitorData()
  const [err, setErr] = useState('')
  async function apply(id: string) {
    setErr('')
    const { error } = await supabase.from('exhibition_applications').insert({ exhibition_id: id, exhibitor_org_id: org!.id })
    if (error) setErr(error.code === '23505' ? 'قدّمت طلباً لهذا المعرض من قبل.' : error.message.includes('exhibition_full') ? 'اكتمل عدد العارضين في هذا المعرض.' : 'تعذّر إرسال الطلب: ' + error.message)
    else reload()
  }
  if (loading) return <Loading />
  const applied = new Map((data?.apps ?? []).map((a) => [a.exhibition_id, a]))
  return (
    <>
      <PageHeader title="المعارض المفتوحة" crumbs={[['مساحة الشركة', '/exhibitor'], ['المعارض المفتوحة']]} />
      <ErrorBox m={error || err} />
      {!data || data.open.length === 0 ? <Empty title="لا معارض منشورة حالياً">ستظهر هنا المعارض التي ينشرها المنظّمون.</Empty> : (
        <Card><div className="tbl-wrap"><table className="dt"><thead><tr><th>المعرض</th><th>القطاع</th><th>التواريخ</th><th>المشاركة</th><th></th></tr></thead><tbody>
          {data.open.map((e) => { const a = applied.get(e.id); return (
            <tr key={e.id}><td><b>{e.title}</b></td><td>{e.sector ?? '—'}</td><td>{fmtDate(e.starts_at)} – {fmtDate(e.ends_at)}</td><td>{e.requires_approval ? 'بمراجعة' : 'قبول تلقائي'}</td>
              <td>{a ? <Status s={a.status} /> : <button className="primary" onClick={() => apply(e.id)}>قدّم طلب مشاركة</button>}</td></tr>) })}
        </tbody></table></div></Card>)}
    </>
  )
}

export function ExBooths() {
  const { org } = useWorkspace()
  const nav = useNavigate()
  const { data, error, loading, reload } = useExhibitorData()
  const [err, setErr] = useState('')
  async function create(exId: string) {
    setErr('')
    const { data: row, error } = await supabase.from('booths').insert({ exhibition_id: exId, exhibitor_org_id: org!.id, title: org!.name }).select('id').single()
    if (error) setErr('تعذّر إنشاء الجناح: ' + error.message); else nav(`/exhibitor/booths/${(row as Row).id}`)
  }
  if (loading) return <Loading />
  const have = new Set((data?.booths ?? []).map((b) => b.exhibition_id))
  const pending = (data?.apps ?? []).filter((a) => a.status === 'approved' && !have.has(a.exhibition_id))
  return (
    <>
      <PageHeader title="أجنحتي" crumbs={[['مساحة الشركة', '/exhibitor'], ['أجنحتي']]} />
      <ErrorBox m={error || err} />
      {pending.length > 0 && <Card title="جاهزة للإنشاء">{pending.map((a) => <p key={a.id} className="rowflex">قُبلتَ في <b>{a.exhibitions?.title}</b> <button className="primary" onClick={() => create(a.exhibition_id)}>أنشئ الجناح</button></p>)}</Card>}
      {!data || data.booths.length === 0 ? <Empty title="لا أجنحة بعد">بعد قبول طلبك في معرض يمكنك إنشاء جناحك هنا. <button onClick={reload}>تحديث</button></Empty> : (
        <Card><div className="tbl-wrap"><table className="dt"><thead><tr><th>الجناح</th><th>المعرض</th><th>النشر</th><th>آخر تحديث</th><th></th></tr></thead><tbody>
          {data.booths.map((b) => <tr key={b.id}><td><b>{b.title}</b></td><td>{b.exhibitions?.title}</td><td><Status s={b.is_published ? 'published' : 'draft'} /></td><td>{fmtDate(b.updated_at)}</td>
            <td><Link to={`/exhibitor/booths/${b.id}`}>تحرير</Link>{b.is_published && b.exhibitions?.status === 'published' && <> · <Link to={`/b/${b.id}`} target="_blank">معاينة</Link></>}</td></tr>)}
        </tbody></table></div></Card>)}
    </>
  )
}
