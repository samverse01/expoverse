import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { billingLabel, statusLabel } from '../lib/util'

type Row = Record<string, any> // eslint-disable-line
const tabs: [string, string][] = [['overview', 'نظرة عامة'], ['requests', 'طلبات التواصل'], ['plans', 'الخطط'], ['subs', 'الاشتراكات'], ['orgs', 'المؤسسات'], ['users', 'المستخدمون']]

function useRows(table: string, select: string, order = 'created_at') {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    const { data, error } = await supabase.from(table).select(select).order(order, { ascending: false })
    if (error) setErr('تعذّر التحميل: ' + error.message); else setRows(data as unknown as Row[])
  }, [table, select, order])
  useEffect(() => { load() }, [load])
  return { rows, err, load, setErr }
}
const Err = ({ m }: { m: string }) => (m ? <p className="msg err" role="alert">{m}</p> : null)
const date = (s: string) => new Date(s).toLocaleDateString('ar')

export default function Admin() {
  const [tab, setTab] = useState('overview')
  return (
    <div className="stack">
      <h2>إدارة المنصة</h2>
      <div className="tabs wrap">{tabs.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'overview' && <Overview />}{tab === 'requests' && <Requests />}{tab === 'plans' && <Plans />}
      {tab === 'subs' && <Subs />}{tab === 'orgs' && <Orgs />}{tab === 'users' && <Users />}
    </div>
  )
}

const items: [string, string][] = [['profiles', 'المستخدمون'], ['organizations', 'المؤسسات'], ['exhibitions', 'المعارض'], ['booths', 'الأجنحة'], ['rfq_requests', 'رسائل وطلبات أسعار'], ['contact_requests', 'طلبات التواصل']]
function Overview() {
  const [c, setC] = useState<Record<string, string> | null>(null)
  useEffect(() => {
    Promise.all(items.map(([t]) => supabase.from(t).select('*', { count: 'exact', head: true })))
      .then((rs) => setC(Object.fromEntries(rs.map((r, i) => [items[i][0], r.error ? '—' : String(r.count ?? 0)]))))
  }, [])
  if (!c) return <p>جارٍ التحميل…</p>
  return <ul className="cards stats">{items.map(([t, l]) => <li key={t}><p className="meta">{l}</p><p className="big">{c[t]}</p></li>)}</ul>
}

function Requests() {
  const { rows, err, load, setErr } = useRows('contact_requests', '*')
  async function setStatus(id: string, status: string) {
    const { error } = await supabase.from('contact_requests').update({ status }).eq('id', id)
    if (error) setErr('تعذّر التحديث: ' + error.message); else load()
  }
  if (!rows) return <><Err m={err} /><p>جارٍ التحميل…</p></>
  if (rows.length === 0) return <p className="empty">لا توجد طلبات تواصل بعد. تظهر هنا طلبات صفحة "اطلب عرضاً تجريبياً".</p>
  return (<><Err m={err} /><ul className="plain">{rows.map((r) => (
    <li key={r.id} className="inbox-item">
      <div className="row"><b>{r.name}{r.company ? ' — ' + r.company : ''}</b><select aria-label="الحالة" value={r.status} onChange={(e) => setStatus(r.id, e.target.value)}>{['new', 'contacted', 'qualified', 'closed'].map((s) => <option key={s} value={s}>{s === 'new' ? 'جديد' : statusLabel[s]}</option>)}</select></div>
      <p className="meta"><a href={'mailto:' + encodeURIComponent(r.email)}>{r.email}</a>{r.phone ? ' · ' + r.phone : ''} · {r.customer_type}{r.expected_exhibitors != null ? ' · عارضون متوقعون: ' + r.expected_exhibitors : ''} · {date(r.created_at)}</p>
      {r.exhibition_details && <p>{r.exhibition_details}</p>}{r.message && <p>{r.message}</p>}
    </li>))}</ul></>)
}

function Plans() {
  const { rows, err, load, setErr } = useRows('plans', '*', 'code')
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr('')
    const form = e.currentTarget, f = new FormData(form), price = String(f.get('price') || '').trim()
    const { error } = await supabase.from('plans').insert({
      code: String(f.get('code')).trim(), name: String(f.get('name')), price_dzd: price ? Number(price) : null, billing: String(f.get('billing')),
      features: String(f.get('features') || '').split('\n').map((s) => s.trim()).filter(Boolean),
    })
    if (error) setErr('تعذّرت الإضافة: ' + error.message); else { form.reset(); load() }
  }
  async function toggle(r: Row) { const { error } = await supabase.from('plans').update({ is_active: !r.is_active }).eq('id', r.id); if (error) setErr(error.message); else load() }
  async function remove(r: Row) {
    if (!window.confirm('حذف الخطة؟ لا يمكن حذف خطة مرتبطة باشتراكات.')) return
    const { error } = await supabase.from('plans').delete().eq('id', r.id); if (error) setErr('تعذّر الحذف: ' + error.message); else load()
  }
  return (
    <section className="two">
      <form onSubmit={add}>
        <h3>خطة جديدة</h3>
        <label htmlFor="code">الرمز (إنجليزي، فريد)</label><input id="code" name="code" required pattern="[a-z0-9_-]+" />
        <label htmlFor="pname">الاسم</label><input id="pname" name="name" required />
        <label htmlFor="price">السعر بالدينار (اتركه فارغاً لخطة "حسب الطلب")</label><input id="price" name="price" type="number" min="0" />
        <label htmlFor="billing">دورة الفوترة</label>
        <select id="billing" name="billing">{Object.entries(billingLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <label htmlFor="features">المزايا (ميزة في كل سطر)</label><textarea id="features" name="features" rows={4} />
        <Err m={err} /><button className="primary">أضف الخطة</button>
      </form>
      <div>
        <h3>الخطط الحالية</h3>
        {!rows ? <p>جارٍ التحميل…</p> : rows.length === 0 ? <p className="empty">لا توجد خطط. صفحة الأسعار العامة تعرض "اطلب عرضاً مخصصاً" حتى تضيف أول خطة.</p> : (
          <ul className="plain">{rows.map((r) => (
            <li key={r.id} className="row"><span>{r.name} — {r.price_dzd != null ? r.price_dzd.toLocaleString('ar-DZ') + ' دج ' + billingLabel[r.billing] : 'حسب الطلب'}{r.is_active ? '' : ' (معطّلة)'}</span>
              <span><button onClick={() => toggle(r)}>{r.is_active ? 'عطّل' : 'فعّل'}</button> <button onClick={() => remove(r)}>احذف</button></span></li>))}</ul>)}
      </div>
    </section>
  )
}

function Subs() {
  const subs = useRows('subscriptions', '*, organizations(name), plans(name)')
  const orgs = useRows('organizations', 'id, name')
  const plans = useRows('plans', 'id, name', 'code')
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); subs.setErr('')
    const form = e.currentTarget, f = new FormData(form)
    const { error } = await supabase.from('subscriptions').insert({
      org_id: String(f.get('org')), plan_id: String(f.get('plan')), status: String(f.get('status')),
      starts_at: String(f.get('starts') || '') || null, ends_at: String(f.get('ends') || '') || null, payment_note: String(f.get('note') || '') || null,
    })
    if (error) subs.setErr('تعذّر الحفظ: ' + error.message); else { form.reset(); subs.load() }
  }
  async function setStatus(id: string, status: string) {
    const { error } = await supabase.from('subscriptions').update({ status }).eq('id', id)
    if (error) subs.setErr(error.message); else subs.load()
  }
  const sl = ['pending', 'active', 'expired', 'cancelled']
  return (
    <section className="two">
      <form onSubmit={add}>
        <h3>اشتراك جديد</h3>
        <label htmlFor="org">المؤسسة</label><select id="org" name="org" required>{orgs.rows?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
        <label htmlFor="plan">الخطة</label><select id="plan" name="plan" required>{plans.rows?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <label htmlFor="status">الحالة</label><select id="status" name="status">{sl.map((s) => <option key={s} value={s}>{s === 'pending' ? 'بانتظار الدفع' : statusLabel[s]}</option>)}</select>
        <label htmlFor="starts">البداية</label><input id="starts" name="starts" type="date" />
        <label htmlFor="ends">النهاية</label><input id="ends" name="ends" type="date" />
        <label htmlFor="note">ملاحظة الدفع (مرجع التحويل مثلاً)</label><input id="note" name="note" />
        <p className="meta">اجعل الحالة "نشط" فقط بعد تأكيد استلام الدفع فعلياً.</p>
        <Err m={subs.err} /><button className="primary">احفظ الاشتراك</button>
      </form>
      <div>
        <h3>الاشتراكات</h3>
        {!subs.rows ? <p>جارٍ التحميل…</p> : subs.rows.length === 0 ? <p className="empty">لا توجد اشتراكات بعد.</p> : (
          <ul className="plain">{subs.rows.map((r) => (
            <li key={r.id} className="row"><span>{r.organizations?.name} — {r.plans?.name}{r.payment_note ? ' · ' + r.payment_note : ''}</span>
              <select aria-label="الحالة" value={r.status} onChange={(e) => setStatus(r.id, e.target.value)}>{sl.map((s) => <option key={s} value={s}>{s === 'pending' ? 'بانتظار الدفع' : statusLabel[s]}</option>)}</select></li>))}</ul>)}
      </div>
    </section>
  )
}

function Table({ q, cols }: { q: ReturnType<typeof useRows>; cols: [string, string][] }) {
  if (!q.rows) return <><Err m={q.err} /><p>جارٍ التحميل…</p></>
  if (q.rows.length === 0) return <p className="empty">لا توجد سجلات بعد.</p>
  return <><Err m={q.err} /><table><thead><tr>{cols.map(([, l]) => <th key={l}>{l}</th>)}</tr></thead><tbody>
    {q.rows.map((r) => <tr key={r.id}>{cols.map(([k]) => <td key={k}>{k === 'created_at' ? date(r[k]) : String(r[k] ?? '')}</td>)}</tr>)}</tbody></table></>
}
const Orgs = () => <Table q={useRows('organizations', '*')} cols={[['name', 'الاسم'], ['type', 'النوع'], ['sector', 'القطاع'], ['wilaya', 'الولاية'], ['created_at', 'التاريخ']]} />
const Users = () => <Table q={useRows('profiles', '*')} cols={[['full_name', 'الاسم'], ['email', 'البريد'], ['role', 'الدور'], ['created_at', 'التاريخ']]} />
