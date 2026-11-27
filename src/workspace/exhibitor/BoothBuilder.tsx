import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { Card, Empty, ErrorBox, FileUpload, Loading, PageHeader, Status, Thumb, type Row } from '../../lib/ui'
import { safeUrl } from '../../lib/util'
import { useWorkspace } from '../Workspace'

export default function BoothBuilder() {
  const { id } = useParams()
  const { org } = useWorkspace()
  const [b, setB] = useState<Row | null | undefined>(undefined)
  const [products, setProducts] = useState<Row[]>([])
  const [logo, setLogo] = useState(''); const [cover, setCover] = useState('')
  const [err, setErr] = useState(''); const [ok, setOk] = useState('')

  async function load() {
    const r = await supabase.from('booths').select('*, exhibitions(title, status)').eq('id', id!).eq('exhibitor_org_id', org!.id).maybeSingle()
    if (r.error) setErr(r.error.message)
    const row = (r.data as Row | null) ?? null
    setB(row); setLogo(row?.logo_url ?? ''); setCover(row?.cover_url ?? '')
    if (row) { const p = await supabase.from('products').select('id, name, images').eq('booth_id', id!).order('created_at'); setProducts((p.data as Row[]) ?? []) }
  }
  useEffect(() => { load() }, [id, org]) // eslint-disable-line

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setOk('')
    const f = new FormData(e.currentTarget)
    const video = String(f.get('video') || '').trim(), website = String(f.get('website') || '').trim()
    if ((video && !safeUrl(video)) || (website && !safeUrl(website))) { setErr('الروابط يجب أن تبدأ بـ https://'); return }
    const { error } = await supabase.from('booths').update({
      title: String(f.get('title')), about: String(f.get('about') || '') || null, template: String(f.get('template')), video_url: video || null,
      logo_url: logo || null, cover_url: cover || null,
      contact: { phone: String(f.get('phone') || ''), email: String(f.get('email') || ''), website },
    }).eq('id', id!)
    if (error) setErr('تعذّر الحفظ: ' + error.message); else { setOk('تم حفظ الجناح.'); load() }
  }
  async function togglePublish() {
    setErr(''); setOk('')
    const { error } = await supabase.from('booths').update({ is_published: !b!.is_published }).eq('id', id!)
    if (error) setErr('تعذّر تغيير حالة النشر: ' + error.message); else load()
  }
  if (b === undefined) return <Loading />
  if (!b) return <><ErrorBox m={err} /><Empty title="الجناح غير موجود">قد لا يكون تابعاً لشركتك. <Link to="/exhibitor/booths">العودة إلى أجنحتي</Link></Empty></>
  const c = (b.contact ?? {}) as Record<string, string>
  return (
    <>
      <PageHeader title={b.title} crumbs={[['مساحة الشركة', '/exhibitor'], ['أجنحتي', '/exhibitor/booths'], [b.title]]}
        actions={<><Status s={b.is_published ? 'published' : 'draft'} />
          {b.is_published && b.exhibitions?.status === 'published' && <Link className="btn alt" to={`/b/${b.id}`} target="_blank">معاينة</Link>}
          <button className={b.is_published ? '' : 'primary'} onClick={togglePublish}>{b.is_published ? 'أوقف النشر' : 'انشر الجناح'}</button></>} />
      <p className="meta">المعرض: {b.exhibitions?.title}. لا يراه الزوار إلا إذا كان الجناح والمعرض منشورين.</p>
      <ErrorBox m={err} />{ok && <p className="msg ok" role="status">{ok}</p>}
      <form onSubmit={save}>
        <Card title="معلومات الجناح"><div className="form-grid">
          <div><label htmlFor="title">اسم الجناح</label><input id="title" name="title" defaultValue={b.title} required /></div>
          <div><label htmlFor="template">قالب العرض</label><select id="template" name="template" defaultValue={b.template}><option value="classic">كلاسيكي</option><option value="showcase">واجهة المنتجات</option></select></div>
          <div className="wide"><label htmlFor="about">نبذة تعريفية</label><textarea id="about" name="about" rows={4} defaultValue={b.about ?? ''} /></div>
        </div></Card>
        <Card title="الهوية البصرية"><div className="form-grid">
          <div><label>شعار الجناح</label><Thumb url={logo} size={72} /><FileUpload orgId={org!.id} kind="booth-logo" accept="image" label="ارفع الشعار" onUploaded={setLogo} /></div>
          <div><label>صورة الغلاف</label><Thumb url={cover} size={72} /><FileUpload orgId={org!.id} kind="booth-cover" accept="image" label="ارفع الغلاف" onUploaded={setCover} /></div>
        </div><p className="meta">اضغط "احفظ الجناح" بعد الرفع لتثبيت الصور.</p></Card>
        <Card title="التواصل والفيديو"><div className="form-grid">
          <div><label htmlFor="phone">الهاتف</label><input id="phone" name="phone" defaultValue={c.phone ?? ''} /></div>
          <div><label htmlFor="email">البريد</label><input id="email" name="email" type="email" defaultValue={c.email ?? ''} /></div>
          <div><label htmlFor="website">الموقع الإلكتروني</label><input id="website" name="website" type="url" defaultValue={c.website ?? ''} /></div>
          <div><label htmlFor="video">رابط فيديو تعريفي</label><input id="video" name="video" type="url" defaultValue={b.video_url ?? ''} /></div>
        </div></Card>
        <div className="actions-row"><button className="primary">احفظ الجناح</button></div>
      </form>
      <Card title="منتجات الجناح" actions={<Link className="btn" to={`/exhibitor/products/new?booth=${b.id}`}>منتج جديد</Link>}>
        {products.length === 0 ? <Empty title="لا منتجات بعد">أضف أول منتج ليظهر في جناحك.</Empty> : (
          <ul className="feed">{products.map((p) => <li key={p.id} className="rowflex"><Thumb url={p.images?.[0]} size={40} /><Link to={`/exhibitor/products/${p.id}`}>{p.name}</Link></li>)}</ul>)}
      </Card>
    </>
  )
}
