import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Card, Empty, ErrorBox, Loading, PageHeader, Status, fmtDate } from '../../lib/ui'
import { useExhibitorData } from './ExPages'

export function Inbox() {
  const { data, error, loading, reload } = useExhibitorData()
  const [st, setSt] = useState(''); const [kind, setKind] = useState(''); const [err, setErr] = useState('')
  async function setStatus(id: string, status: string) {
    setErr('')
    const { error } = await supabase.from('rfq_requests').update({ status }).eq('id', id)
    if (error) setErr('تعذّر التحديث: ' + error.message); else reload()
  }
  const rows = (data?.rfqs ?? []).filter((r) => (!st || r.status === st) && (!kind || r.kind === kind))
  return (
    <>
      <PageHeader title="صندوق الأعمال" crumbs={[['مساحة الشركة', '/exhibitor'], ['صندوق الأعمال']]} />
      <ErrorBox m={error || err} />
      {loading ? <Loading /> : !data || data.rfqs.length === 0 ? <Empty title="لا رسائل بعد">تصلك هنا رسائل الزوار وطلبات عروض الأسعار من صفحات أجنحتك.</Empty> : (
        <Card>
          <div className="toolbar">
            <select aria-label="الحالة" value={st} onChange={(e) => setSt(e.target.value)}><option value="">كل الحالات</option><option value="new">جديدة</option><option value="answered">تم الرد</option><option value="closed">مغلقة</option></select>
            <select aria-label="النوع" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">كل الأنواع</option><option value="quote">طلبات أسعار</option><option value="message">رسائل</option></select>
          </div>
          {rows.length === 0 ? <p className="meta">لا نتائج مطابقة.</p> : <ul className="feed">{rows.map((r) => (
            <li key={r.id}>
              <div className="rowflex" style={{ justifyContent: 'space-between' }}>
                <b>{r.kind === 'quote' ? 'طلب عرض سعر' : 'رسالة'} من {r.name}</b>
                <select aria-label="حالة الطلب" value={r.status} onChange={(e) => setStatus(r.id, e.target.value)}><option value="new">جديد</option><option value="answered">تم الرد</option><option value="closed">مغلق</option></select>
              </div>
              <p>{r.message}</p>
              <p className="meta"><a href={'mailto:' + encodeURIComponent(r.email)}>{r.email}</a> · الجناح: {r.booths?.title}{r.products?.name ? ' · المنتج: ' + r.products.name : ''} · {fmtDate(r.created_at)} · <Status s={r.status} /></p>
            </li>))}</ul>}
        </Card>)}
    </>
  )
}

export function Meetings() {
  const { data, error, loading, reload } = useExhibitorData()
  const [err, setErr] = useState('')
  async function setStatus(id: string, status: string) {
    setErr('')
    const { error } = await supabase.from('meetings').update({ status }).eq('id', id)
    if (error) setErr('تعذّر التحديث: ' + error.message); else reload()
  }
  return (
    <>
      <PageHeader title="الاجتماعات" crumbs={[['مساحة الشركة', '/exhibitor'], ['الاجتماعات']]} />
      <ErrorBox m={error || err} />
      {loading ? <Loading /> : !data || data.meetings.length === 0 ? <Empty title="لا طلبات اجتماعات">يطلب الزوار المسجّلون الاجتماعات من صفحة جناحك، فتظهر هنا لتقبلها أو ترفضها.</Empty> : (
        <Card><div className="tbl-wrap"><table className="dt"><thead><tr><th>الطالب</th><th>الجناح</th><th>الموعد المقترح</th><th>الحالة</th><th></th></tr></thead><tbody>
          {data.meetings.map((m) => <tr key={m.id}>
            <td><b>{m.profiles?.full_name || '—'}</b><br /><span className="meta">{m.profiles?.email}{m.profiles?.phone ? ' · ' + m.profiles.phone : ''}</span></td>
            <td>{m.booths?.title}</td><td>{new Date(m.proposed_at).toLocaleString('ar')}</td><td><Status s={m.status} /></td>
            <td>{m.status === 'pending' && <span className="rowflex"><button className="primary" onClick={() => setStatus(m.id, 'approved')}>اقبل</button><button className="btn-danger" onClick={() => setStatus(m.id, 'rejected')}>ارفض</button></span>}</td></tr>)}
        </tbody></table></div></Card>)}
    </>
  )
}
