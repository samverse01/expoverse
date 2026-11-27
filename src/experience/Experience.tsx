import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import * as THREE from 'three'
import { HelpCircle, LogOut, Map as MapIcon, Maximize, Minimize, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { must, type Row } from '../lib/ui'
import { safeUrl } from '../lib/util'
import { approachPoint, type Layout, type Slot, type Zone } from './layout'
import { buildScene, type BoothView } from './scene'
import { Walker } from './controls'
import { MapView, type MapSlot } from './MapView'

interface Item { slot: Slot; zone: Zone | null; org: Row | null; booth: Row | null }
type Loaded = { kind: 'notfound' } | { kind: 'setup'; ex: Row; reason: string } | { kind: 'ready'; ex: Row; layout: Layout; zones: Zone[]; items: Item[] }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const num = (v: unknown) => Number(v)
const hue = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h }

export async function loadExperience(param: string): Promise<Loaded> {
  const q = supabase.from('exhibitions').select('id, title, description, sector, city, logo_url, status')
  const ex = must(await (UUID.test(param) ? q.eq('id', param) : q.eq('slug', param)).maybeSingle()) as Row | null
  if (!ex) return { kind: 'notfound' }
  const [l, z, s, b] = await Promise.all([
    supabase.from('exhibition_layouts').select('*').eq('exhibition_id', ex.id).maybeSingle(),
    supabase.from('exhibition_zones').select('id, name, color').eq('exhibition_id', ex.id),
    supabase.from('booth_slots').select('id, number, x, z, rotation, size, zone_id, exhibitor_org_id').eq('exhibition_id', ex.id),
    supabase.from('booths').select('id, exhibitor_org_id, title, about, logo_url, cover_url, video_url, contact, is_published, products(id, name, description, images, catalog_url)').eq('exhibition_id', ex.id),
  ])
  const lr = must(l) as Row | null
  if (!lr) return { kind: 'setup', ex, reason: 'لم يُعدّ منظّم المعرض مخطط القاعة بعد.' }
  const layout: Layout = { exhibition_id: ex.id, hall_width: num(lr.hall_width), hall_depth: num(lr.hall_depth), entrance_x: num(lr.entrance_x), has_stage: lr.has_stage, has_meeting_area: lr.has_meeting_area }
  const zones = must(z) as Zone[]
  const slots = (must(s) as Row[]).map((r) => ({ ...r, x: num(r.x), z: num(r.z), rotation: num(r.rotation) }) as Slot).filter((x) => x.exhibitor_org_id)
  if (slots.length === 0) return { kind: 'setup', ex, reason: 'لم تُعيَّن شركات في مخطط القاعة بعد.' }
  const orgs = must(await supabase.from('organizations').select('id, name, sector, wilaya, logo_url, description').in('id', slots.map((x) => x.exhibitor_org_id!))) as Row[]
  const booths = must(b) as Row[]
  const items = slots.map((slot) => ({ slot, zone: zones.find((q) => q.id === slot.zone_id) ?? null, org: orgs.find((o) => o.id === slot.exhibitor_org_id) ?? null, booth: booths.find((x) => x.exhibitor_org_id === slot.exhibitor_org_id) ?? null }))
  return { kind: 'ready', ex, layout, zones, items }
}
const nameOf = (i: Item) => i.booth?.title ?? i.org?.name ?? 'جناح'
const colorOf = (i: Item) => i.zone?.color ?? `hsl(${hue(nameOf(i))} 55% 40%)`

export default function Experience() {
  const { id: param = '' } = useParams()
  const nav = useNavigate()
  const { profile } = useAuth()
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState('')
  const [started, setStarted] = useState(false)
  const [panel, setPanel] = useState<string | null>(null)
  const [mapOpen, setMapOpen] = useState(false); const [help, setHelp] = useState(false)
  const [aimed, setAimed] = useState<string | null>(null)
  const [full, setFull] = useState(false)
  const [player, setPlayer] = useState<{ x: number; z: number; yaw: number } | null>(null)
  const root = useRef<HTMLDivElement>(null), mount = useRef<HTMLDivElement>(null)
  const walker = useRef<Walker | null>(null), aimRef = useRef<string | null>(null)
  const touch = useMemo(() => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches, [])

  useEffect(() => { loadExperience(param).then(setData).catch((e) => setError('تعذّر تحميل المعرض: ' + (e instanceof Error ? e.message : String(e)))) }, [param])
  const items = data?.kind === 'ready' ? data.items : []
  const open = (slotId: string | null) => { if (slotId) { document.exitPointerLock?.(); setPanel(slotId) } }

  useEffect(() => {
    if (data?.kind !== 'ready' || !mount.current) return
    const host = mount.current
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: !touch, powerPreference: 'high-performance' }) } catch { setError('جهازك أو متصفحك لا يدعم WebGL، لذلك لا يمكن عرض التجربة ثلاثية الأبعاد.'); return }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, touch ? 1.5 : 2)); renderer.outputColorSpace = THREE.SRGBColorSpace
    host.appendChild(renderer.domElement)
    const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 200)
    const views: BoothView[] = data.items.map((i) => ({
      slot: i.slot, zone: i.zone, name: nameOf(i), sector: i.org?.sector ?? null, logo: i.booth?.logo_url ?? i.org?.logo_url ?? null, published: Boolean(i.booth?.is_published),
      productImages: ((i.booth?.products ?? []) as Row[]).map((p) => p.images?.[0]).filter(Boolean), productCount: (i.booth?.products ?? []).length,
    }))
    const built = buildScene({ title: data.ex.title, layout: data.layout, booths: views })
    const ray = new THREE.Raycaster(); ray.far = 40
    const aim = (nx: number, ny: number) => { ray.setFromCamera(new THREE.Vector2(nx, ny), camera); const h = ray.intersectObjects(built.hits, false)[0]; return h ? String(h.object.userData.slotId) : null }
    const el = renderer.domElement
    const w = new Walker(el, camera, data.layout, built.obstacles, built.spawn, (cx, cy) => { const r = el.getBoundingClientRect(); open(aim(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1)) })
    walker.current = w
    const onClick = (e: MouseEvent) => {
      if (touch) return
      if (document.pointerLockElement === el) { open(aim(0, 0)); return }
      const r = el.getBoundingClientRect(); const hit = aim(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      if (hit) open(hit); else el.requestPointerLock?.()
    }
    const onKey = (e: KeyboardEvent) => { if (e.code === 'KeyE' && !(e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))) open(aimRef.current) }
    el.addEventListener('click', onClick); window.addEventListener('keydown', onKey)
    const ro = new ResizeObserver(() => { const { clientWidth: cw, clientHeight: ch } = host; renderer.setSize(cw, ch); camera.aspect = cw / Math.max(1, ch); camera.updateProjectionMatrix() })
    ro.observe(host)
    let raf = 0, last = performance.now(), frame = 0
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick); const dt = Math.min(0.05, (t - last) / 1000); last = t
      w.update(dt); renderer.render(built.scene, camera)
      if (++frame % 6 === 0) { const id = aim(0, 0); if (id !== aimRef.current) { aimRef.current = id; setAimed(id) } }
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); w.detach(); walker.current = null
      el.removeEventListener('click', onClick); window.removeEventListener('keydown', onKey)
      document.exitPointerLock?.(); built.dispose(); renderer.dispose(); host.removeChild(el)
    }
  }, [data, touch]) // eslint-disable-line

  useEffect(() => { const f = () => setFull(Boolean(document.fullscreenElement)); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f) }, [])
  useEffect(() => { if (!mapOpen) return; const t = setInterval(() => { const w = walker.current; if (w) setPlayer({ x: w.x, z: w.z, yaw: w.yaw }) }, 250); return () => clearInterval(t) }, [mapOpen])

  const exit = () => { document.exitPointerLock?.(); if (document.fullscreenElement) document.exitFullscreen?.(); nav(data && 'ex' in data ? `/e/${data.ex.id}` : '/exhibitions') }
  const start = () => { setStarted(true); if (!touch) mount.current?.querySelector('canvas')?.requestPointerLock?.() }

  const shell = (body: React.ReactNode) => <div className="xp"><div className="xp-center">{body}</div></div>
  if (error) return shell(<><p className="msg err" role="alert">{error}</p><button onClick={() => nav('/exhibitions')}>العودة إلى المعارض</button></>)
  if (!data) return shell(<p>جارٍ تحميل المعرض…</p>)
  if (data.kind === 'notfound') return shell(<><h2>المعرض غير متاح</h2><p>قد يكون غير منشور أو غير موجود.</p><Link className="btn" to="/exhibitions">دليل المعارض</Link></>)
  if (data.kind === 'setup') return shell(<><h2>{data.ex.title}</h2><p>{data.reason}</p><p className="meta">ستكون الجولة ثلاثية الأبعاد متاحة فور أن يعدّ المنظّم المخطط ويعيّن الشركات.</p>
    {profile?.role === 'organizer' && <Link className="btn" to={`/organizer/exhibitions/${data.ex.id}/layout`}>إعداد المخطط</Link>} <Link className="btn alt" to={`/e/${data.ex.id}`}>صفحة المعرض</Link></>)

  const cur = items.find((i) => i.slot.id === panel) ?? null
  const aimedItem = items.find((i) => i.slot.id === aimed) ?? null
  const mapSlots: MapSlot[] = items.map((i) => ({ ...i.slot, name: nameOf(i), color: colorOf(i) }))
  return (
    <div className="xp" ref={root}>
      <div className="xp-canvas" ref={mount} />
      <div className="xp-id">{safeUrl(data.ex.logo_url) && <img src={safeUrl(data.ex.logo_url)!} alt="" />}<div><b>{data.ex.title}</b>{data.ex.city && <small>{data.ex.city}</small>}</div></div>
      <div className="xp-bar">
        <button onClick={() => { document.exitPointerLock?.(); setMapOpen(true) }}><MapIcon size={18} /> الخريطة</button>
        <button onClick={() => { document.exitPointerLock?.(); setHelp(true) }}><HelpCircle size={18} /> التحكم</button>
        {document.fullscreenEnabled && <button onClick={() => (full ? document.exitFullscreen() : root.current?.requestFullscreen())}>{full ? <Minimize size={18} /> : <Maximize size={18} />} {full ? 'تصغير' : 'ملء الشاشة'}</button>}
        <button onClick={exit}><LogOut size={18} /> خروج</button>
      </div>
      {started && !touch && !aimedItem && <i className="xp-dot" />}
      {started && aimedItem && !panel && <button className="xp-prompt" onClick={() => open(aimed)}>{touch ? 'المس لفتح' : 'اضغط E أو انقر لفتح'}: {nameOf(aimedItem)} · جناح {aimedItem.slot.number}</button>}
      {started && touch && <Joystick onChange={(x, y) => { if (walker.current) walker.current.joy = { x, y } }} />}
      {!started && (
        <div className="xp-start"><div className="xp-card">
          <h2>{data.ex.title}</h2>{data.ex.description && <p>{data.ex.description}</p>}
          <p className="meta">{items.length} جناحاً · {touch ? 'اسحب على الشاشة للنظر وحرّك العصا للمشي' : 'WASD للمشي والفأرة للنظر، وE لفتح الجناح'}</p>
          <button className="primary" onClick={start}>ادخل المعرض</button>
        </div></div>)}
      {started && !touch && !panel && !mapOpen && !help && <p className="xp-hint">انقر على المشهد للتحكم بالكاميرا. Esc لتحرير المؤشر.</p>}
      {help && <Modal title="التحكم والمساعدة" onClose={() => setHelp(false)}><ul className="plain"><li>المشي: W A S D أو الأسهم (Shift للإسراع)</li><li>النظر: الفأرة بعد النقر على المشهد، أو السحب باللمس</li><li>فتح الجناح: E أو النقر على الجناح أو لمسه</li><li>الخريطة: اضغط جناحاً للانتقال إليه</li><li>Esc: تحرير المؤشر</li></ul></Modal>}
      {mapOpen && <Modal title="خريطة المعرض" wide onClose={() => setMapOpen(false)}>
        <MapView layout={data.layout} zones={data.zones} slots={mapSlots} selectedId={panel} player={player} onSelect={(s) => { const ap = approachPoint(s); walker.current?.goTo(ap.x, ap.z, ap.yaw); setMapOpen(false) }} />
        <p className="meta">اضغط جناحاً للتوجّه إليه. النقطة الحمراء موقعك.</p></Modal>}
      {cur && <BoothPanel item={cur} exhibition={data.ex} onClose={() => setPanel(null)} />}
    </div>
  )
}

function Modal({ title, children, onClose, wide }: { title: string; children: React.ReactNode; onClose: () => void; wide?: boolean }) {
  return <div className="xp-modal" role="dialog" aria-modal="true"><div className={'xp-sheet' + (wide ? ' wide' : '')}><div className="xp-sheet-h"><b>{title}</b><button aria-label="إغلاق" onClick={onClose}><X size={18} /></button></div>{children}</div></div>
}

function Joystick({ onChange }: { onChange: (x: number, y: number) => void }) {
  const [k, setK] = useState({ x: 0, y: 0 }); const base = useRef<HTMLDivElement>(null)
  const move = (e: React.PointerEvent) => { const r = base.current!.getBoundingClientRect(); const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2); const m = Math.min(1, Math.hypot(dx, dy) / (r.width / 2)); const a = Math.atan2(dy, dx); const x = Math.cos(a) * m, y = Math.sin(a) * m; setK({ x, y }); onChange(x, y) }
  const end = () => { setK({ x: 0, y: 0 }); onChange(0, 0) }
  return <div className="joy" ref={base} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e) }} onPointerMove={(e) => { if (e.buttons || e.pointerType === 'touch') move(e) }} onPointerUp={end} onPointerCancel={end} aria-label="عصا الحركة"><i style={{ transform: `translate(${k.x * 36}px, ${k.y * 36}px)` }} /></div>
}

function BoothPanel({ item, exhibition, onClose }: { item: Item; exhibition: Row; onClose: () => void }) {
  const { session } = useAuth()
  const b = item.booth, org = item.org
  const [mode, setMode] = useState<'quote' | 'message' | 'meeting' | null>(null)
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(''); const [err, setErr] = useState('')
  const products = ((b?.products ?? []) as Row[])
  const contact = (b?.contact ?? {}) as Record<string, string>
  const logo = safeUrl(b?.logo_url ?? org?.logo_url), video = safeUrl(b?.video_url), site = safeUrl(contact.website)

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget); setBusy(true); setErr(''); setMsg('')
    const r = mode === 'meeting'
      ? await supabase.from('meetings').insert({ booth_id: b!.id, requester_id: session!.user.id, proposed_at: new Date(String(f.get('when'))).toISOString() })
      : await supabase.from('rfq_requests').insert({ booth_id: b!.id, requester_id: session?.user.id ?? null, kind: mode, product_id: String(f.get('product') || '') || null, name: String(f.get('name')), email: String(f.get('email')), message: String(f.get('message')) })
    setBusy(false)
    if (r.error) setErr(r.error.message.includes('rate_limited') ? 'أرسلت عدة طلبات خلال الساعة الأخيرة. حاول لاحقاً.' : 'تعذّر الإرسال: ' + r.error.message)
    else { setMsg(mode === 'meeting' ? 'أُرسل طلب الاجتماع، وستردّ الشركة بالقبول أو الرفض.' : 'وصلت رسالتك إلى الشركة.'); setMode(null) }
  }
  return (
    <aside className="xp-panel" aria-label="معلومات الجناح">
      <div className="xp-sheet-h"><b>جناح {item.slot.number}{item.zone ? ' · ' + item.zone.name : ''}</b><button aria-label="إغلاق" onClick={onClose}><X size={18} /></button></div>
      <div className="xp-panel-body">
        <div className="rowflex">{logo && <img src={logo} alt="" className="xp-logo" />}<div><h2>{nameOf(item)}</h2><p className="meta">{[org?.sector, org?.wilaya].filter(Boolean).join(' · ')}</p></div></div>
        {!b?.is_published ? <p className="msg">هذا الجناح قيد الإعداد ولم تنشره الشركة بعد.</p> : (<>
          {(b.about || org?.description) && <p>{b.about || org?.description}</p>}
          <p className="links">{video && <a href={video} target="_blank" rel="noopener noreferrer">الفيديو التعريفي</a>}{site && <a href={site} target="_blank" rel="noopener noreferrer">الموقع الإلكتروني</a>}{contact.phone && <span>الهاتف: {contact.phone}</span>}{contact.email && <span>{contact.email}</span>}</p>
          <h3>المنتجات والخدمات</h3>
          {products.length === 0 ? <p className="meta">لم تضف الشركة منتجات بعد.</p> : <ul className="xp-prods">{products.map((p) => { const im = safeUrl(p.images?.[0]), cat = safeUrl(p.catalog_url); return <li key={p.id}>{im && <img src={im} alt="" />}<div><b>{p.name}</b>{p.description && <p>{p.description}</p>}{cat && <a href={cat} target="_blank" rel="noopener noreferrer">تحميل الكتالوج</a>}</div></li> })}</ul>}
          {msg && <p className="msg ok" role="status">{msg}</p>}
          <div className="actions-row"><button className="primary" onClick={() => setMode('quote')}>اطلب عرض سعر</button><button onClick={() => setMode('message')}>راسل الشركة</button><button onClick={() => setMode('meeting')}>احجز اجتماعاً</button>
            <Link className="btn alt" to={`/b/${b.id}`} target="_blank">صفحة الجناح</Link></div>
          {mode === 'meeting' && !session && <p className="msg">لطلب اجتماع يلزم حساب. <Link to={`/login?next=${encodeURIComponent(`/e/${exhibition.id}/experience`)}`}>سجّل الدخول</Link> ثم عد إلى المعرض.</p>}
          {mode && (mode !== 'meeting' || session) && (
            <form onSubmit={send} className="rfq">
              {mode === 'meeting' ? <><label htmlFor="when">الموعد المقترح</label><input id="when" name="when" type="datetime-local" required min={new Date().toISOString().slice(0, 16)} /></> : <>
                {products.length > 0 && <><label htmlFor="product">المنتج (اختياري)</label><select id="product" name="product"><option value="">—</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></>}
                <label htmlFor="name">اسمك</label><input id="name" name="name" required />
                <label htmlFor="email">بريدك الإلكتروني</label><input id="email" name="email" type="email" defaultValue={session?.user.email ?? ''} required />
                <label htmlFor="message">{mode === 'quote' ? 'تفاصيل طلبك' : 'رسالتك'}</label><textarea id="message" name="message" rows={3} required minLength={3} /></>}
              {err && <p className="msg err" role="alert">{err}</p>}
              <button className="primary" disabled={busy}>{busy ? 'لحظة…' : 'أرسل'}</button>
            </form>)}
        </>)}
      </div>
    </aside>
  )
}
