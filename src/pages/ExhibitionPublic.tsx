import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'

interface Exh { id: string; title: string; description: string | null; sector: string | null; starts_at: string | null; ends_at: string | null }
interface Booth { id: string; title: string; about: string | null; organizations: { name: string; sector: string | null; wilaya: string | null } | null }

export default function ExhibitionPublic() {
  const { id } = useParams()
  const [exh, setExh] = useState<Exh | null | undefined>(undefined)
  const [booths, setBooths] = useState<Booth[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    if (!id) return
    ;(async () => {
      const e = await supabase.from('exhibitions').select('id, title, description, sector, starts_at, ends_at').eq('id', id).eq('status', 'published').maybeSingle()
      if (e.error) { setError('تعذّر تحميل المعرض: ' + e.error.message); setExh(null); return }
      setExh(e.data as Exh | null)
      if (!e.data) return
      const b = await supabase.from('booths').select('id, title, about, organizations(name, sector, wilaya)').eq('exhibition_id', id).eq('is_published', true)
      if (b.error) setError('تعذّر تحميل الأجنحة: ' + b.error.message); else setBooths(b.data as unknown as Booth[])
    })()
  }, [id])
  if (exh === undefined) return <p>جارٍ التحميل…</p>
  if (!exh) return <p className="empty">هذا المعرض غير موجود أو لم يُنشر بعد. <Link to="/exhibitions">عد إلى المعارض</Link></p>
  return (
    <section>
      <h2>{exh.title}</h2>
      {exh.description && <p>{exh.description}</p>}
      <p><Link className="btn" to={`/e/${exh.id}/experience`}>ادخل المعرض ثلاثي الأبعاد</Link></p>
      {(exh.starts_at || exh.ends_at) && <p className="meta">{exh.starts_at ?? '…'} إلى {exh.ends_at ?? '…'}</p>}
      {error && <p className="msg err" role="alert">{error}</p>}
      <h3 className="stack-top">الأجنحة المشاركة</h3>
      {booths.length === 0 ? <p className="empty">لا توجد أجنحة منشورة في هذا المعرض بعد.</p> : (
        <ul className="cards">{booths.map((b) => (
          <li key={b.id}>
            <h3><Link to={`/b/${b.id}`}>{b.title}</Link></h3>
            <p className="meta">{[b.organizations?.sector, b.organizations?.wilaya].filter(Boolean).join(' · ')}</p>
            {b.about && <p>{b.about}</p>}
          </li>))}</ul>)}
    </section>
  )
}
