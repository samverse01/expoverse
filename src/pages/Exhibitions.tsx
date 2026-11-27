import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'

interface Exhibition { id: string; title: string; description: string | null; sector: string | null; starts_at: string | null; ends_at: string | null }

export default function Exhibitions() {
  const [items, setItems] = useState<Exhibition[] | null>(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState(''); const [sector, setSector] = useState('')

  useEffect(() => {
    supabase.from('exhibitions').select('id, title, description, sector, starts_at, ends_at')
      .eq('status', 'published').order('starts_at', { ascending: true })
      .then(({ data, error }) => { if (error) setError('تعذّر تحميل المعارض: ' + error.message); else setItems(data as Exhibition[]) })
  }, [])
  const sectors = useMemo(() => [...new Set((items ?? []).map((x) => x.sector).filter(Boolean) as string[])], [items])
  const shown = (items ?? []).filter((x) => (!sector || x.sector === sector) && (!q || (x.title + ' ' + (x.description ?? '')).toLowerCase().includes(q.toLowerCase())))

  if (error) return <p className="msg err" role="alert">{error}</p>
  if (!items) return <p>جارٍ التحميل…</p>
  return (
    <section>
      <h1>المعارض المتاحة</h1>
      {items.length === 0 ? <p className="empty">لا توجد معارض منشورة بعد. عندما ينشر منظّم معرضاً سيظهر هنا.</p> : (<>
        <div className="filters">
          <input type="search" placeholder="ابحث عن معرض" aria-label="بحث" value={q} onChange={(e) => setQ(e.target.value)} />
          <select aria-label="القطاع" value={sector} onChange={(e) => setSector(e.target.value)}><option value="">كل القطاعات</option>{sectors.map((s) => <option key={s}>{s}</option>)}</select>
        </div>
        {shown.length === 0 ? <p className="empty">لا نتائج مطابقة.</p> : (
          <ul className="cards">{shown.map((x) => (
            <li key={x.id}>
              <h3><Link to={`/e/${x.id}`}>{x.title}</Link></h3>
              {x.sector && <p className="meta">{x.sector}</p>}
              {x.description && <p>{x.description}</p>}
              {(x.starts_at || x.ends_at) && <p className="meta">{x.starts_at ?? '…'} إلى {x.ends_at ?? '…'}</p>}
            </li>))}</ul>)}
      </>)}
    </section>
  )
}
