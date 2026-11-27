import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { safeUrl } from '../lib/util'

interface Product { id: string; name: string; description: string | null; catalog_url: string | null; images: string[] | null }
interface Booth { id: string; exhibition_id: string; title: string; about: string | null; logo_url: string | null; cover_url: string | null; video_url: string | null; template: string; contact: { phone?: string; email?: string; website?: string }; organizations: { name: string } | null; products: Product[] }

export default function BoothPublic() {
  const { id } = useParams()
  const { session } = useAuth()
  const [booth, setBooth] = useState<Booth | null | undefined>(undefined)
  const [error, setError] = useState(''); const [sent, setSent] = useState(false); const [busy, setBusy] = useState(false)
  const logged = useRef(false)

  useEffect(() => {
    if (!id) return
    supabase.from('booths').select('id, exhibition_id, title, about, logo_url, cover_url, video_url, template, contact, organizations(name), products(id, name, description, catalog_url, images)')
      .eq('id', id).eq('is_published', true).maybeSingle()
      .then(({ data, error }) => {
        if (error) { setError('تعذّر تحميل الجناح: ' + error.message); setBooth(null); return }
        setBooth(data as unknown as Booth | null)
        if (data && !logged.current) {
          logged.current = true
          supabase.from('booth_visits').insert({ booth_id: id, visitor_id: session?.user.id ?? null }).then(() => {})
        }
      })
  }, [id, session])

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setBusy(true); setError('')
    const { error } = await supabase.from('rfq_requests').insert({
      booth_id: id, requester_id: session?.user.id ?? null, kind: String(f.get('kind')),
      product_id: String(f.get('product') || '') || null,
      name: String(f.get('name')), email: String(f.get('email')), message: String(f.get('message')),
    })
    setBusy(false)
    if (error) setError('تعذّر إرسال الطلب: ' + error.message); else setSent(true)
  }

  if (booth === undefined) return <p>جارٍ التحميل…</p>
  if (!booth) return <p className="empty">هذا الجناح غير موجود أو غير منشور. {error} <Link to="/exhibitions">عد إلى المعارض</Link></p>
  const video = safeUrl(booth.video_url), site = safeUrl(booth.contact.website)
  return (
    <article className={'booth ' + booth.template}>
      <p><Link to={`/e/${booth.exhibition_id}`}>← العودة إلى المعرض</Link></p>
      {safeUrl(booth.cover_url) && <img src={safeUrl(booth.cover_url)!} alt="" className="cover" />}
      <h2>{booth.title}</h2>
      <p className="meta">{booth.organizations?.name}</p>
      {booth.about && <p>{booth.about}</p>}
      <p className="links">
        {video && <a href={video} target="_blank" rel="noopener noreferrer">شاهد الفيديو التعريفي</a>}
        {site && <a href={site} target="_blank" rel="noopener noreferrer">الموقع الإلكتروني</a>}
        {booth.contact.phone && <span>الهاتف: {booth.contact.phone}</span>}
      </p>

      <h3>المنتجات والخدمات</h3>
      {booth.products.length === 0 ? <p className="empty">لم تضف الشركة منتجات بعد.</p> : (
        <ul className="cards prods">{booth.products.map((p) => {
          const cat = safeUrl(p.catalog_url)
          return <li key={p.id}>{safeUrl(p.images?.[0]) && <img src={safeUrl(p.images?.[0])!} alt="" className="pimg" />}<h4>{p.name}</h4>{p.description && <p>{p.description}</p>}{cat && <a href={cat} target="_blank" rel="noopener noreferrer">تحميل الكتالوج</a>}</li>
        })}</ul>)}

      <h3>تواصل مع الشركة</h3>
      {sent ? <p className="msg ok" role="status">وصلت رسالتك إلى الشركة. سيردّون على بريدك.</p> : (
        <form onSubmit={send} className="rfq">
          <label htmlFor="kind">نوع الطلب</label>
          <select id="kind" name="kind"><option value="quote">طلب عرض سعر</option><option value="message">رسالة</option></select>
          {booth.products.length > 0 && (<>
            <label htmlFor="product">المنتج (اختياري)</label>
            <select id="product" name="product"><option value="">—</option>{booth.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          </>)}
          <label htmlFor="name">اسمك</label><input id="name" name="name" required />
          <label htmlFor="email">بريدك الإلكتروني</label><input id="email" name="email" type="email" defaultValue={session?.user.email ?? ''} required />
          <label htmlFor="message">رسالتك</label><textarea id="message" name="message" rows={4} required />
          {error && <p className="msg err" role="alert">{error}</p>}
          <button className="primary" disabled={busy}>{busy ? 'لحظة…' : 'أرسل الطلب'}</button>
        </form>)}
      <MeetingRequest boothId={booth.id} />
    </article>
  )
}

function MeetingRequest({ boothId }: { boothId: string }) {
  const { session } = useAuth()
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')
  const [error, setError] = useState('')
  if (!session) return <><h3>حجز اجتماع</h3><p className="meta"><Link to="/login">سجّل الدخول</Link> لطلب اجتماع مع الشركة.</p></>
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const when = String(new FormData(e.currentTarget).get('when'))
    if (new Date(when) < new Date()) { setError('اختر موعداً في المستقبل.'); return }
    setState('busy'); setError('')
    const { error } = await supabase.from('meetings').insert({ booth_id: boothId, requester_id: session!.user.id, proposed_at: new Date(when).toISOString() })
    if (error) { setState('idle'); setError('تعذّر إرسال الطلب: ' + error.message) } else setState('done')
  }
  return (
    <>
      <h3>حجز اجتماع</h3>
      {state === 'done' ? <p className="msg ok" role="status">أُرسل طلب الاجتماع. ستردّ الشركة بالقبول أو الرفض.</p> : (
        <form onSubmit={submit} className="rfq">
          <label htmlFor="when">الموعد المقترح</label><input id="when" name="when" type="datetime-local" required />
          {error && <p className="msg err" role="alert">{error}</p>}
          <button className="primary" disabled={state === 'busy'}>اطلب اجتماعاً</button>
        </form>)}
    </>
  )
}
