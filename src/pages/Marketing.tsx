import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { billingLabel } from '../lib/util'

const Cta = ({ to, children, alt }: { to: string; children: ReactNode; alt?: boolean }) => <Link to={to} className={'btn' + (alt ? ' alt' : '')}>{children}</Link>
const Badge = ({ s }: { s: 'متاح' | 'تجريبي' | 'قريباً' }) => <span className={'badge ' + (s === 'متاح' ? 'ok' : s === 'تجريبي' ? 'beta' : 'soon')}>{s}</span>

export function Home() {
  return (
    <div className="stack">
      <section className="hero">
        <h1>بنية رقمية للمعارض وبناء العلاقات التجارية</h1>
        <p>أنشئ معرضك، استقبل الشركات العارضة، وأدِر الأجنحة والطلبات التجارية من مكان واحد. نبدأ من الجزائر.</p>
        <p className="ctas"><Cta to="/login?mode=register">أنشئ معرضاً</Cta><Cta to="/request-demo" alt>اطلب عرضاً تجريبياً</Cta><Cta to="/exhibitions" alt>استكشف المعارض</Cta></p>
      </section>
      <section>
        <h2>لمن صُمّمت Goggle</h2>
        <ul className="cards">
          <li><h3>منظّمو المعارض</h3><p>أنشئ المعرض وانشره، راجع طلبات المشاركة، وتابع الرسائل الواردة لكل جناح.</p></li>
          <li><h3>الشركات العارضة</h3><p>ابنِ جناحك الرقمي بقالب جاهز، أضف منتجاتك وكتالوجاتك، واستقبل طلبات عروض الأسعار.</p></li>
          <li><h3>الزوار والمشترون</h3><p>تصفّح المعارض والأجنحة والمنتجات دون حساب، وراسل الشركات مباشرة.</p></li>
        </ul>
      </section>
      <section>
        <h2>كيف تعمل المنصة</h2>
        <ol className="steps">
          <li><b>أنشئ حساباً ومؤسستك.</b> التسجيل بصفة منظّم أو شركة عارضة.</li>
          <li><b>أنشئ المعرض وانشره.</b> حدد القطاع والنوع والتواريخ.</li>
          <li><b>الشركات تقدّم طلباتها.</b> تقبل أو ترفض كل طلب.</li>
          <li><b>الشركات تبني أجنحتها.</b> منتجات وكتالوجات وفيديو ومعلومات اتصال.</li>
          <li><b>الزوار يتواصلون.</b> رسائل وطلبات أسعار تصل إلى صندوق الشركة.</li>
        </ol>
      </section>
      <section className="cta-band"><h2>هل تنظّم معرضاً؟</h2><p>أخبرنا عن معرضك ونرتّب لك عرضاً تجريبياً.</p><Cta to="/request-demo">اطلب عرضاً تجريبياً</Cta></section>
    </div>
  )
}

export function Solutions() {
  const blocks: [string, string][] = [
    ['منظّمو المعارض', 'أنشئ معارض افتراضية أو حضورية بامتداد رقمي أو هجينة، وأدر طلبات الشركات في مكان واحد.'],
    ['الشركات العارضة والمصنّعون', 'جناح رقمي بمنتجات وكتالوجات وفيديو، وصندوق وارد لرسائل الزوار وطلبات الأسعار.'],
    ['الجمعيات والغرف التجارية', 'فعّل معارض قطاعك الرقمية للأعضاء، وأبقِ دليل الشركات المشاركة متاحاً بعد انتهاء الحدث.'],
    ['منظّمو المعارض الصناعية والتجارية', 'امدد معرضك الحضوري برابط رقمي يبقى متاحاً للمشترين قبل الحدث وبعده.'],
  ]
  return <section><h1>الحلول</h1><ul className="cards">{blocks.map(([t, d]) => <li key={t}><h3>{t}</h3><p>{d}</p></li>)}</ul><p className="stack-top"><Cta to="/request-demo">ناقش احتياجك معنا</Cta></p></section>
}

export function Product() {
  const mods: [string, string, 'متاح' | 'تجريبي' | 'قريباً'][] = [
    ['إدارة المعارض: إنشاء، نشر، مراجعة طلبات المشاركة', '', 'متاح'],
    ['الأجنحة الرقمية بقالبين جاهزين', '', 'متاح'],
    ['كتالوج المنتجات (روابط الصور والملفات)', '', 'متاح'],
    ['صندوق الرسائل وطلبات عروض الأسعار', '', 'متاح'],
    ['لوحة مدير النظام: الخطط والاشتراكات اليدوية وطلبات التواصل', '', 'متاح'],
    ['محرر مخطط القاعة للمنظّم (أجنحة، مناطق، مدخل، منصة)', '', 'متاح'],
    ['المعرض ثلاثي الأبعاد المرتبط بمخطط القاعة والأجنحة الفعلية (لم يُجرَّب بعد على أجهزة حقيقية)', '', 'تجريبي'],
    ['رفع الصور وملفات PDF', '', 'قريباً'],
    ['حجز الاجتماعات', '', 'قريباً'],
    ['إحصائيات الأجنحة والزيارات (تُسجَّل الزيارات ولا تُعرض بعد)', '', 'قريباً'],
    ['الفرنسية والإنجليزية', '', 'قريباً'],
  ]
  return <section><h1>المنتج</h1><p className="meta">نذكر هنا ما هو متاح فعلاً وما لا يزال قيد التطوير.</p>
    <ul className="plain">{mods.map(([t, , s]) => <li key={t} className="row"><span>{t}</span><Badge s={s} /></li>)}</ul></section>
}

export function About() {
  return <section className="prose"><h1>عن Goggle</h1>
    <p>Goggle منصة معارض رقمية وتواصل تجاري بين الشركات، تبدأ من الجزائر وتُبنى لتتسع لأسواق أخرى.</p>
    <p>نحن في مرحلة الإطلاق الأولى، ولذلك لا نعرض أرقاماً أو عملاء أو شراكات لم تحدث. ما نعرضه هو ما يعمل فعلاً، وما لم يكتمل نعلّمه صراحةً بأنه قادم.</p>
    <p><Cta to="/contact">تواصل معنا</Cta></p></section>
}

interface Plan { id: string; name: string; price_dzd: number | null; billing: string; features: string[]; code: string }
export function Pricing() {
  const [plans, setPlans] = useState<Plan[] | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    supabase.from('plans').select('id, code, name, price_dzd, billing, features').eq('is_active', true).order('price_dzd', { ascending: true, nullsFirst: false })
      .then(({ data, error }) => { if (error) { setErr('تعذّر تحميل الخطط: ' + error.message); setPlans([]) } else setPlans(data as Plan[]) })
  }, [])
  return (
    <section>
      <h1>الأسعار</h1>
      <p className="meta">الأسعار تُحدَّد من لوحة الإدارة. الاشتراك يُفعَّل بعد تأكيد الدفع من فريقنا.</p>
      {err && <p className="msg err" role="alert">{err}</p>}
      {!plans ? <p>جارٍ التحميل…</p> : plans.length === 0 ? <p className="empty">الخطط قيد الإعداد. اطلب عرضاً مخصصاً وسنعود إليك بتسعير يناسب معرضك.</p> : (
        <ul className="cards">{plans.map((p) => (
          <li key={p.id}>
            <h3>{p.name}</h3>
            <p className="big">{p.price_dzd != null ? p.price_dzd.toLocaleString('ar-DZ') + ' دج' : 'حسب الطلب'}</p>
            {p.price_dzd != null && <p className="meta">{billingLabel[p.billing]}</p>}
            <ul className="plain">{p.features.map((f) => <li key={f}>{f}</li>)}</ul>
            <Cta to={'/request-demo?plan=' + encodeURIComponent(p.code)}>اطلب هذه الخطة</Cta>
          </li>))}</ul>)}
      <p className="stack-top">تحتاج تسعيراً مخصصاً لمعرض كبير؟ <Link to="/request-demo">اطلب عرض سعر</Link></p>
    </section>
  )
}

export function Contact() {
  const [params] = useSearchParams()
  const plan = params.get('plan')
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')
  const [error, setError] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    if (f.get('website')) { setError('تعذّر إرسال الطلب.'); return } // honeypot field, hidden from people
    setState('busy'); setError('')
    const n = String(f.get('expected') || '')
    const { error } = await supabase.from('contact_requests').insert({
      name: String(f.get('name')), company: String(f.get('company') || '') || null, email: String(f.get('email')), phone: String(f.get('phone') || '') || null,
      customer_type: String(f.get('type')), expected_exhibitors: n ? Number(n) : null,
      exhibition_details: String(f.get('details') || '') || null, message: String(f.get('message') || '') || null,
    })
    if (error) { setState('idle'); setError(error.message.includes('rate_limited') ? 'أرسلت عدة طلبات خلال الساعة الأخيرة. حاول لاحقاً.' : 'تعذّر إرسال الطلب: ' + error.message) } else setState('done')
  }
  if (state === 'done') return <p className="msg ok" role="status">وصل طلبك. سنتواصل معك على بريدك.</p>
  return (
    <section className="prose">
      <h1>اطلب عرضاً تجريبياً</h1>
      <form onSubmit={submit}>
        <label htmlFor="name">الاسم</label><input id="name" name="name" required minLength={2} />
        <label htmlFor="company">المؤسسة</label><input id="company" name="company" />
        <label htmlFor="email">البريد الإلكتروني</label><input id="email" name="email" type="email" required />
        <label htmlFor="phone">الهاتف</label><input id="phone" name="phone" type="tel" />
        <label htmlFor="type">أنت</label>
        <select id="type" name="type"><option value="organizer">منظّم معارض</option><option value="exhibitor">شركة عارضة</option><option value="chamber">جمعية أو غرفة تجارية</option><option value="other">غير ذلك</option></select>
        <label htmlFor="expected">عدد العارضين المتوقع</label><input id="expected" name="expected" type="number" min="0" />
        <label htmlFor="details">تفاصيل المعرض</label><textarea id="details" name="details" rows={3} defaultValue={plan ? 'الخطة المطلوبة: ' + plan : ''} />
        <label htmlFor="message">رسالتك</label><textarea id="message" name="message" rows={3} />
        <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hp" />
        {error && <p className="msg err" role="alert">{error}</p>}
        <button className="primary" disabled={state === 'busy'}>{state === 'busy' ? 'لحظة…' : 'أرسل الطلب'}</button>
      </form>
    </section>
  )
}
