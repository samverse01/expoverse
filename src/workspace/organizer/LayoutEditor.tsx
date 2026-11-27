import { useRef, useState, type FormEvent, type PointerEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { Card, ConfirmButton, Empty, ErrorBox, Loading, must, useAsync, type Row } from '../../lib/ui'
import { HallBase } from '../../experience/MapView'
import { autoPlace, halfExtents, nextNumber, slotProblem, type Layout, type Slot, type Zone } from '../../experience/layout'
import { useCtx } from './ExhibitionPages'

const snap = (v: number) => Math.round(v * 2) / 2
const hue = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h }
const toSlot = (r: Row): Slot => ({ ...r, x: Number(r.x), z: Number(r.z), rotation: Number(r.rotation) }) as Slot

export function ExLayout() {
  const { ex, d } = useCtx()
  const { data, error, loading, reload } = useAsync(async () => {
    const l = must(await supabase.from('exhibition_layouts').select('*').eq('exhibition_id', ex.id).maybeSingle()) as Row | null
    const z = must(await supabase.from('exhibition_zones').select('id, name, color').eq('exhibition_id', ex.id).order('created_at')) as Zone[]
    const s = (must(await supabase.from('booth_slots').select('*').eq('exhibition_id', ex.id).order('created_at')) as Row[]).map(toSlot)
    const layout: Layout | null = l ? { exhibition_id: ex.id, hall_width: Number(l.hall_width), hall_depth: Number(l.hall_depth), entrance_x: Number(l.entrance_x), has_stage: l.has_stage, has_meeting_area: l.has_meeting_area } : null
    return { layout, zones: z, slots: s }
  }, [ex.id])
  const [err, setErr] = useState(''); const [ok, setOk] = useState('')
  const [sel, setSel] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ id: string; x: number; z: number } | null>(null)
  const off = useRef<{ dx: number; dz: number } | null>(null)
  const svg = useRef<SVGSVGElement>(null)

  const approved = d.apps.filter((a) => a.exhibition_id === ex.id && a.status === 'approved')
  const orgName = (id: string | null) => approved.find((a) => a.exhibitor_org_id === id)?.organizations?.name ?? null
  const fail = (m: string) => { setOk(''); setErr(m) }
  const fine = (m: string) => { setErr(''); setOk(m) }
  const dbMsg = (m: string) => m.includes('slot_overlap') ? 'الجناح يتداخل مع جناح آخر.' : m.includes('slot_out_of_bounds') ? 'الجناح خارج حدود القاعة.' : m.includes('not_approved') ? 'هذه الشركة غير مقبولة في المعرض.' : m.includes('23505') || m.includes('duplicate') ? 'الرقم أو الشركة مستخدمان في جناح آخر.' : m

  if (loading) return <Loading />
  if (error || !data) return <ErrorBox m={'تعذّر التحميل: ' + error} />
  const { layout, zones, slots } = data
  if (!layout) return (
    <Empty title="لا يوجد مخطط للقاعة بعد">أنشئ مخطط القاعة لتحدد مواضع الأجنحة ويصبح المعرض متاحاً في التجربة ثلاثية الأبعاد.<br />
      <button className="primary" onClick={async () => { const { error } = await supabase.from('exhibition_layouts').insert({ exhibition_id: ex.id }); if (error) fail('تعذّر الإنشاء: ' + error.message); else reload() }}>أنشئ مخطط القاعة</button><ErrorBox m={err} /></Empty>)

  const shown = slots.map((s) => (drag && drag.id === s.id ? { ...s, x: drag.x, z: drag.z } : s))
  const cur = slots.find((s) => s.id === sel) ?? null
  const to = (e: PointerEvent) => { const p = svg.current!.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(svg.current!.getScreenCTM()!.inverse()) }

  async function saveHall(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget)
    const next: Layout = { ...layout!, hall_width: Number(f.get('w')), hall_depth: Number(f.get('d')), entrance_x: Number(f.get('ex')), has_stage: f.get('stage') === 'on', has_meeting_area: f.get('meeting') === 'on' }
    for (const s of slots) { const p = slotProblem(next, s, slots); if (p) { fail(`لا يمكن تغيير القاعة: الجناح ${s.number}: ${p}`); return } }
    const { error } = await supabase.from('exhibition_layouts').update({ hall_width: next.hall_width, hall_depth: next.hall_depth, entrance_x: next.entrance_x, has_stage: next.has_stage, has_meeting_area: next.has_meeting_area }).eq('exhibition_id', ex.id)
    if (error) fail('تعذّر الحفظ: ' + dbMsg(error.message)); else { fine('تم حفظ إعدادات القاعة.'); reload() }
  }
  async function addSlot() {
    const pos = autoPlace(layout!, slots, 1)[0]
    if (!pos) { fail('لا توجد مساحة حرة لجناح جديد. وسّع القاعة.'); return }
    const { error } = await supabase.from('booth_slots').insert({ exhibition_id: ex.id, number: nextNumber(slots), x: pos.x, z: pos.z })
    if (error) fail('تعذّرت الإضافة: ' + dbMsg(error.message)); else { fine('أُضيف جناح جديد.'); reload() }
  }
  async function autoAssign() {
    const free = approved.filter((a) => !slots.some((s) => s.exhibitor_org_id === a.exhibitor_org_id))
    if (free.length === 0) { fail('كل الشركات المقبولة معيَّنة بالفعل (أو لا توجد شركات مقبولة).'); return }
    const pos = autoPlace(layout!, slots, free.length); let cur2 = [...slots], made = 0
    for (let i = 0; i < pos.length; i++) {
      const row = { exhibition_id: ex.id, number: nextNumber(cur2), x: pos[i].x, z: pos[i].z, exhibitor_org_id: free[i].exhibitor_org_id }
      const { error } = await supabase.from('booth_slots').insert(row)
      if (error) { fail(`توقف التوزيع بعد ${made}: ${dbMsg(error.message)}`); reload(); return }
      cur2 = [...cur2, { ...row, rotation: 0, size: 'medium', zone_id: null, id: row.number } as Slot]; made++
    }
    (made < free.length ? fail : fine)(`وُزّعت ${made} من ${free.length} شركة${made < free.length ? '. لا مساحة كافية للبقية، وسّع القاعة.' : '.'}`); reload()
  }
  async function saveSlot(id: string, patch: Partial<Slot>) {
    const base = slots.find((s) => s.id === id)!; const cand = { ...base, ...patch }
    const p = slotProblem(layout!, cand, slots); if (p) { fail(p); return false }
    const { error } = await supabase.from('booth_slots').update(patch).eq('id', id)
    if (error) { fail('تعذّر الحفظ: ' + dbMsg(error.message)); return false }
    fine('تم الحفظ.'); reload(); return true
  }
  function down(e: PointerEvent, s: Slot) { e.stopPropagation(); svg.current!.setPointerCapture(e.pointerId); const p = to(e); off.current = { dx: p.x - s.x, dz: p.y - s.z }; setSel(s.id); setDrag({ id: s.id, x: s.x, z: s.z }) }
  function move(e: PointerEvent) { if (!drag || !off.current) return; const p = to(e); setDrag({ id: drag.id, x: snap(p.x - off.current.dx), z: snap(p.y - off.current.dz) }) }
  async function up() { if (!drag) return; const d0 = drag, s = slots.find((q) => q.id === d0.id)!; setDrag(null); off.current = null; if (d0.x !== s.x || d0.z !== s.z) await saveSlot(d0.id, { x: d0.x, z: d0.z }) }
  async function addZone(e: FormEvent<HTMLFormElement>) { e.preventDefault(); const f = new FormData(e.currentTarget); const form = e.currentTarget
    const { error } = await supabase.from('exhibition_zones').insert({ exhibition_id: ex.id, name: String(f.get('zname')), color: String(f.get('zcolor')) }); if (error) fail(error.message); else { form.reset(); reload() } }
  const bad = drag ? slotProblem(layout, { ...slots.find((s) => s.id === drag.id)!, x: drag.x, z: drag.z }, slots) : ''

  return (
    <div className="stack">
      <ErrorBox m={err} />{ok && <p className="msg ok" role="status">{ok}</p>}
      <div className="actions-row" style={{ marginTop: 0 }}>
        <button className="primary" onClick={addSlot}>أضف جناحاً</button>
        <button onClick={autoAssign}>وزّع الشركات المقبولة تلقائياً ({approved.filter((a) => !slots.some((s) => s.exhibitor_org_id === a.exhibitor_org_id)).length})</button>
        <Link className="btn alt" to={`/e/${ex.id}/experience`} target="_blank">معاينة التجربة ثلاثية الأبعاد</Link>
      </div>
      <div className="two-col">
        <Card title="مخطط القاعة"><p className="meta">اسحب الجناح لتحريكه (يُحفظ عند الإفلات). المدخل في الأسفل.</p>
          <HallBase layout={layout} svgRef={svg} onPointerMove={move} onPointerUp={up} onPointerDown={() => setSel(null)}>
            {shown.map((s) => { const [hx, hz] = halfExtents(s); const z = zones.find((q) => q.id === s.zone_id); const dragging = drag?.id === s.id
              return <g key={s.id} onPointerDown={(e) => down(e, s)} style={{ cursor: 'grab' }} role="button" aria-label={`جناح ${s.number}`}>
                <rect x={s.x - hx} y={s.z - hz} width={hx * 2} height={hz * 2} fill={dragging && bad ? '#d92d20' : s.exhibitor_org_id ? (z?.color ?? `hsl(${hue(orgName(s.exhibitor_org_id) ?? '')} 50% 42%)`) : '#98a2b3'} fillOpacity={0.88} stroke={sel === s.id ? '#000' : '#fff'} strokeWidth={sel === s.id ? 0.35 : 0.15} />
                <text x={s.x} y={s.z + 0.4} textAnchor="middle" fontSize={1.2} fill="#fff" fontWeight={700} pointerEvents="none">{s.number}</text></g> })}
          </HallBase>
          {drag && bad && <p className="msg err" role="alert">{bad}</p>}
        </Card>
        <div>
          {cur ? <SlotPanel key={cur.id + cur.x + cur.z} slot={cur} zones={zones} approved={approved} slots={slots} onSave={(p) => saveSlot(cur.id, p)} onDelete={async () => { const { error } = await supabase.from('booth_slots').delete().eq('id', cur.id); if (error) fail(error.message); else { setSel(null); reload() } }} /> : <Card title="الجناح"><p className="meta">اختر جناحاً من المخطط لتعديل رقمه وشركته ومنطقته واتجاهه.</p></Card>}
          <Card title="القاعة"><form onSubmit={saveHall}>
            <div className="form-grid"><div><label htmlFor="w">العرض (م)</label><input id="w" name="w" type="number" min={30} max={200} defaultValue={layout.hall_width} /></div>
              <div><label htmlFor="d">العمق (م)</label><input id="d" name="d" type="number" min={24} max={200} defaultValue={layout.hall_depth} /></div>
              <div className="wide"><label htmlFor="ex">موضع المدخل على الجدار الجنوبي (م من المنتصف)</label><input id="ex" name="ex" type="number" step={0.5} defaultValue={layout.entrance_x} /></div></div>
            <label><input type="checkbox" name="stage" defaultChecked={layout.has_stage} style={{ width: 'auto' }} /> منصة رئيسية</label>
            <label><input type="checkbox" name="meeting" defaultChecked={layout.has_meeting_area} style={{ width: 'auto' }} /> منطقة اجتماعات</label>
            <div className="actions-row"><button className="primary">احفظ القاعة</button></div></form></Card>
          <Card title="المناطق"><ul className="feed">{zones.map((z) => <li key={z.id} className="rowflex"><i style={{ background: z.color, width: 14, height: 14, borderRadius: 3 }} />{z.name}
            <ConfirmButton message={`حذف المنطقة "${z.name}"؟ تبقى أجنحتها بلا منطقة.`} onConfirm={async () => { const { error } = await supabase.from('exhibition_zones').delete().eq('id', z.id); if (error) fail(error.message); else reload() }}>حذف</ConfirmButton></li>)}</ul>
            <form onSubmit={addZone} className="toolbar"><input name="zname" placeholder="اسم المنطقة" aria-label="اسم المنطقة" required /><input name="zcolor" type="color" defaultValue="#4f6bed" aria-label="لون المنطقة" style={{ width: 52, padding: 2 }} /><button className="primary">أضف</button></form></Card>
        </div>
      </div>
    </div>
  )
}

function SlotPanel({ slot, zones, approved, slots, onSave, onDelete }: { slot: Slot; zones: Zone[]; approved: Row[]; slots: Slot[]; onSave: (p: Partial<Slot>) => Promise<boolean>; onDelete: () => void }) {
  const [f, setF] = useState({ number: slot.number, size: slot.size, rotation: String(slot.rotation), zone_id: slot.zone_id ?? '', org: slot.exhibitor_org_id ?? '' })
  const free = approved.filter((a) => a.exhibitor_org_id === slot.exhibitor_org_id || !slots.some((s) => s.exhibitor_org_id === a.exhibitor_org_id))
  return (
    <Card title={`الجناح ${slot.number}`}>
      <label htmlFor="n">الرقم</label><input id="n" value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} maxLength={12} />
      <label htmlFor="c">الشركة</label><select id="c" value={f.org} onChange={(e) => setF({ ...f, org: e.target.value })}><option value="">— غير معيَّن —</option>{free.map((a) => <option key={a.exhibitor_org_id} value={a.exhibitor_org_id}>{a.organizations?.name}</option>)}</select>
      <label htmlFor="z">المنطقة</label><select id="z" value={f.zone_id} onChange={(e) => setF({ ...f, zone_id: e.target.value })}><option value="">— بدون —</option>{zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select>
      <div className="form-grid"><div><label htmlFor="s">الحجم</label><select id="s" value={f.size} onChange={(e) => setF({ ...f, size: e.target.value as Slot['size'] })}><option value="small">صغير 4×3</option><option value="medium">متوسط 6×4</option><option value="large">كبير 8×5</option></select></div>
        <div><label htmlFor="r">الاتجاه (الواجهة)</label><select id="r" value={f.rotation} onChange={(e) => setF({ ...f, rotation: e.target.value })}><option value="0">جنوب (نحو المدخل)</option><option value="90">شرق</option><option value="180">شمال</option><option value="270">غرب</option></select></div></div>
      <div className="actions-row"><button className="primary" onClick={() => onSave({ number: f.number.trim(), size: f.size, rotation: Number(f.rotation), zone_id: f.zone_id || null, exhibitor_org_id: f.org || null })}>احفظ</button>
        <ConfirmButton message={`حذف الجناح ${slot.number} من المخطط؟`} onConfirm={onDelete}>حذف</ConfirmButton></div>
    </Card>
  )
}
