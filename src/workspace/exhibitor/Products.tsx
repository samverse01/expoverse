import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { Card, ConfirmButton, Empty, ErrorBox, FileUpload, Loading, PageHeader, Thumb, type Row } from '../../lib/ui'
import { safeUrl } from '../../lib/util'
import { useWorkspace } from '../Workspace'
import { useExhibitorData } from './ExPages'

export function ProductList() {
  const { data, error, loading, reload } = useExhibitorData()
  const [booth, setBooth] = useState(''); const [err, setErr] = useState('')
  async function remove(id: string) {
    const { error } = await supabase.from('products').delete().eq('id', id)
    if (error) setErr('تعذّر الحذف: ' + error.message); else reload()
  }
  const rows = (data?.products ?? []).filter((p) => !booth || p.booth_id === booth)
  return (
    <>
      <PageHeader title="المنتجات" crumbs={[['مساحة الشركة', '/exhibitor'], ['المنتجات']]} actions={<Link className="btn" to="/exhibitor/products/new">منتج جديد</Link>} />
      <ErrorBox m={error || err} />
      {loading ? <Loading /> : !data || data.products.length === 0 ? <Empty title="لا منتجات بعد">{data && data.booths.length === 0 ? 'أنشئ جناحاً أولاً، ثم أضف منتجاتك.' : 'أضف منتجك الأول.'}</Empty> : (
        <Card>
          <div className="toolbar"><select aria-label="الجناح" value={booth} onChange={(e) => setBooth(e.target.value)}><option value="">كل الأجنحة</option>{data.booths.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select></div>
          <div className="tbl-wrap"><table className="dt"><thead><tr><th></th><th>المنتج</th><th>الجناح</th><th>صور</th><th>كتالوج</th><th></th></tr></thead><tbody>
            {rows.map((p) => <tr key={p.id}><td><Thumb url={p.images?.[0]} size={40} /></td><td><b>{p.name}</b></td><td>{p.booths?.title}</td><td>{p.images?.length ?? 0}</td><td>{p.catalog_url ? 'PDF' : '—'}</td>
              <td><Link to={`/exhibitor/products/${p.id}`}>تحرير</Link> <ConfirmButton message={`حذف "${p.name}" نهائياً؟`} onConfirm={() => remove(p.id)}>حذف</ConfirmButton></td></tr>)}
          </tbody></table></div>
        </Card>)}
    </>
  )
}

export function ProductForm() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const { org } = useWorkspace()
  const nav = useNavigate()
  const { data } = useExhibitorData()
  const [f, setF] = useState<Row>({ booth_id: params.get('booth') ?? '', name: '', description: '', images: [] as string[], catalog_url: '' })
  const [loading, setLoading] = useState(Boolean(id)); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const set = (k: string, v: unknown) => setF((p) => ({ ...p, [k]: v }))

  useEffect(() => {
    if (!id) return
    supabase.from('products').select('*').eq('id', id).maybeSingle().then(({ data, error }) => {
      if (error || !data) setErr(error?.message ?? 'المنتج غير موجود.'); else setF({ ...data, description: data.description ?? '', catalog_url: data.catalog_url ?? '' })
      setLoading(false)
    })
  }, [id])
  useEffect(() => { if (!f.booth_id && data?.booths.length) set('booth_id', data.booths[0].id) }, [data]) // eslint-disable-line

  async function save(e: FormEvent) {
    e.preventDefault(); setErr('')
    if (!f.booth_id) { setErr('اختر الجناح.'); return }
    if (f.catalog_url && !safeUrl(f.catalog_url)) { setErr('رابط الكتالوج غير صالح.'); return }
    setBusy(true)
    const payload = { booth_id: f.booth_id, name: String(f.name).trim(), description: f.description || null, images: f.images, catalog_url: f.catalog_url || null }
    const { error } = id ? await supabase.from('products').update(payload).eq('id', id) : await supabase.from('products').insert(payload)
    setBusy(false)
    if (error) setErr('تعذّر الحفظ: ' + error.message); else nav('/exhibitor/products')
  }
  if (loading) return <Loading />
  const imgs = (f.images as string[]) ?? []
  return (
    <>
      <PageHeader title={id ? 'تعديل المنتج' : 'منتج جديد'} crumbs={[['مساحة الشركة', '/exhibitor'], ['المنتجات', '/exhibitor/products'], [id ? 'تعديل' : 'جديد']]} />
      <div className="two-col">
        <form onSubmit={save}><Card>
          <label htmlFor="booth">الجناح</label>
          <select id="booth" value={f.booth_id} onChange={(e) => set('booth_id', e.target.value)} required>{data?.booths.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select>
          <label htmlFor="name">اسم المنتج</label><input id="name" value={f.name} onChange={(e) => set('name', e.target.value)} required />
          <label htmlFor="desc">الوصف</label><textarea id="desc" rows={5} value={f.description} onChange={(e) => set('description', e.target.value)} />
          <label>معرض الصور (حتى 5، الأولى هي الرئيسية)</label>
          <div className="rowflex" style={{ flexWrap: 'wrap' }}>{imgs.map((u, i) => <span key={u}><Thumb url={u} size={64} /><br /><button type="button" onClick={() => set('images', imgs.filter((_, j) => j !== i))}>إزالة</button></span>)}</div>
          {imgs.length < 5 && <FileUpload orgId={org!.id} kind="products" accept="image" label="ارفع صورة" onUploaded={(u) => set('images', [...imgs, u])} />}
          <label>كتالوج PDF</label>
          {f.catalog_url && <p><a href={safeUrl(f.catalog_url) ?? '#'} target="_blank" rel="noopener noreferrer">الكتالوج الحالي</a> <button type="button" onClick={() => set('catalog_url', '')}>إزالة</button></p>}
          <FileUpload orgId={org!.id} kind="catalogs" accept="pdf" label={f.catalog_url ? 'استبدل الكتالوج' : 'ارفع كتالوج PDF'} onUploaded={(u) => set('catalog_url', u)} />
          <ErrorBox m={err} />
          <div className="actions-row"><button className="primary" disabled={busy}>{busy ? 'لحظة…' : 'احفظ المنتج'}</button><Link className="btn alt" to="/exhibitor/products">إلغاء</Link></div>
        </Card></form>
        <Card title="معاينة">
          <Thumb url={imgs[0]} size={160} /><h3>{f.name || 'اسم المنتج'}</h3><p>{f.description || <span className="meta">الوصف يظهر هنا.</span>}</p>
          {f.catalog_url && <p className="meta">يتوفر كتالوج PDF للتحميل.</p>}
        </Card>
      </div>
    </>
  )
}
