import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { Bell, Building2, CalendarDays, Handshake, Inbox, LayoutDashboard, LogOut, Menu, Package, Settings, Shield, Store } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { Loading, Thumb, type Row } from '../lib/ui'

export type Kind = 'organizer' | 'exhibitor' | 'admin'
export interface Org { id: string; name: string; type: string; sector: string | null; wilaya: string | null; description: string | null; logo_url: string | null }
const Ctx = createContext<{ org: Org | null; reloadOrg: () => void }>({ org: null, reloadOrg: () => {} })
export const useWorkspace = () => useContext(Ctx)

type Item = [string, string, ReactNode, boolean?]
const NAV: Record<Kind, Item[]> = {
  organizer: [['/organizer', 'نظرة عامة', <LayoutDashboard size={18} />, true], ['/organizer/exhibitions', 'معارضي', <CalendarDays size={18} />], ['/organizer/settings', 'إعدادات المؤسسة', <Settings size={18} />]],
  exhibitor: [['/exhibitor', 'نظرة عامة', <LayoutDashboard size={18} />, true], ['/exhibitor/exhibitions', 'المعارض المفتوحة', <CalendarDays size={18} />], ['/exhibitor/booths', 'أجنحتي', <Store size={18} />],
    ['/exhibitor/products', 'المنتجات', <Package size={18} />], ['/exhibitor/inbox', 'صندوق الأعمال', <Inbox size={18} />], ['/exhibitor/meetings', 'الاجتماعات', <Handshake size={18} />], ['/exhibitor/settings', 'ملف الشركة', <Settings size={18} />]],
  admin: [['/admin', 'إدارة المنصة', <Shield size={18} />, true]],
}
const KIND_LABEL: Record<Kind, string> = { organizer: 'مساحة المنظّم', exhibitor: 'مساحة الشركة', admin: 'مدير النظام' }

export default function Workspace({ kind }: { kind: Kind }) {
  const { session, profile, signOut } = useAuth()
  const [org, setOrg] = useState<Org | null | undefined>(kind === 'admin' ? null : undefined)
  const [open, setOpen] = useState(false)
  const [bell, setBell] = useState(false)
  const [alerts, setAlerts] = useState<{ label: string; to: string; n: number }[]>([])

  const loadOrg = useCallback(async () => {
    if (!session || kind === 'admin') return
    const { data } = await supabase.from('organization_members').select('organizations(*)').eq('user_id', session.user.id).limit(1)
    const o = (data?.[0] as unknown as { organizations: Org } | undefined)?.organizations ?? null
    setOrg(o && o.type === kind ? o : null)
  }, [session, kind])
  useEffect(() => { loadOrg() }, [loadOrg])

  useEffect(() => {
    if (!org) return
    const count = (q: PromiseLike<{ count: number | null }>) => q.then((r) => r.count ?? 0)
    const newRfq = count(supabase.from('rfq_requests').select('id', { count: 'exact', head: true }).eq('status', 'new'))
    if (kind === 'exhibitor') {
      Promise.all([newRfq, count(supabase.from('meetings').select('id', { count: 'exact', head: true }).eq('status', 'pending'))])
        .then(([a, b]) => setAlerts([{ label: 'رسائل وطلبات جديدة', to: '/exhibitor/inbox', n: a }, { label: 'اجتماعات بانتظار ردّك', to: '/exhibitor/meetings', n: b }]))
    } else {
      Promise.all([newRfq, count(supabase.from('exhibition_applications').select('id', { count: 'exact', head: true }).eq('status', 'pending'))])
        .then(([a, b]) => setAlerts([{ label: 'طلبات مشاركة معلّقة', to: '/organizer/exhibitions', n: b }, { label: 'رسائل جديدة على الأجنحة', to: '/organizer/exhibitions', n: a }]))
    }
  }, [org, kind])
  const total = alerts.reduce((s, a) => s + a.n, 0)

  if (org === undefined) return <div className="ws-boot"><Loading /></div>
  if (kind !== 'admin' && !org) return (
    <div className="ws-boot"><p className="msg err" role="alert">حسابك غير مرتبط بمؤسسة من نوع {kind === 'organizer' ? 'منظِّم' : 'شركة عارضة'}. <Link to="/">الرئيسية</Link></p></div>
  )
  return (
    <Ctx.Provider value={{ org, reloadOrg: loadOrg }}>
      <div className="ws">
        <aside className={'side' + (open ? ' open' : '')}>
          <Link to="/" className="side-brand">Goggle</Link>
          <div className="side-org"><Thumb url={org?.logo_url} size={36} /><div><b>{org?.name ?? profile?.full_name}</b><small>{KIND_LABEL[kind]}</small></div></div>
          <nav onClick={() => setOpen(false)}>
            {NAV[kind].map(([to, label, icon, end]) => <NavLink key={to} to={to} end={end} className={({ isActive }) => 'nav' + (isActive ? ' on' : '')}>{icon}<span>{label}</span></NavLink>)}
          </nav>
          <div className="side-foot">
            <Link to="/exhibitions" className="nav"><Building2 size={18} /><span>المعارض العامة</span></Link>
            <button className="nav" onClick={signOut}><LogOut size={18} /><span>خروج</span></button>
          </div>
        </aside>
        {open && <div className="scrim" onClick={() => setOpen(false)} />}
        <div className="main">
          <header className="wsbar">
            <button className="icon menu" aria-label="القائمة" onClick={() => setOpen(!open)}><Menu size={20} /></button>
            <span className="spacer" />
            {kind !== 'admin' && (
              <div className="bell-wrap">
                <button className="icon" aria-label="الإشعارات" aria-expanded={bell} onClick={() => setBell(!bell)}><Bell size={20} />{total > 0 && <i className="dot">{total}</i>}</button>
                {bell && <div className="pop" onClick={() => setBell(false)}>
                  {total === 0 ? <p className="meta">لا إشعارات جديدة.</p> : alerts.filter((a) => a.n > 0).map((a) => <Link key={a.label} to={a.to}>{a.label}: <b>{a.n}</b></Link>)}
                </div>}
              </div>)}
            <span className="who">{profile?.full_name}</span>
          </header>
          <main className="content"><Outlet /></main>
        </div>
      </div>
    </Ctx.Provider>
  )
}
export type { Row }
