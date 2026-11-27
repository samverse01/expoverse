import { lazy, Suspense } from 'react'
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import type { ReactNode } from 'react'
import { AuthProvider, useAuth, type Role } from './lib/auth'
import { configured } from './lib/supabase'
import AuthPage from './pages/Auth'
import Admin from './pages/Admin'
import Exhibitions from './pages/Exhibitions'
import ExhibitionPublic from './pages/ExhibitionPublic'
import BoothPublic from './pages/BoothPublic'
import { Home, Solutions, Product, About, Pricing, Contact } from './pages/Marketing'
import Workspace from './workspace/Workspace'
import OrgSettings from './workspace/OrgSettings'
import Wizard from './workspace/organizer/Wizard'
import { OrgOverview, OrgExhibitions } from './workspace/organizer/OrgPages'
import { ExLayout } from './workspace/organizer/LayoutEditor'
import * as OP from './workspace/organizer/ExhibitionPages'
import * as XP from './workspace/exhibitor/ExPages'
import BoothBuilder from './workspace/exhibitor/BoothBuilder'
import { ProductList, ProductForm } from './workspace/exhibitor/Products'
import { Inbox, Meetings } from './workspace/exhibitor/Inbox'

// Three.js is loaded only when a visitor enters the immersive experience.
const Experience = lazy(() => import('./experience/Experience'))

// UI guard only. The real enforcement is Row Level Security in the database.
function Guard({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { session, profile, loading } = useAuth()
  if (!configured) return <main className="page"><p className="msg err" role="alert">لم يُضبط الاتصال بقاعدة البيانات. انسخ <code>.env.example</code> إلى <code>.env</code> وضع قيمتي VITE_SUPABASE_URL وVITE_SUPABASE_ANON_KEY ثم أعد التشغيل.</p></main>
  if (loading) return <main className="page"><p>جارٍ التحميل…</p></main>
  if (!session) return <Navigate to="/login" replace />
  if (!profile || !roles.includes(profile.role)) return <main className="page"><p className="msg err" role="alert">ليس لديك صلاحية لهذه الصفحة. <Link to="/">الرئيسية</Link></p></main>
  return <>{children}</>
}

function PublicShell() {
  const { session, profile, signOut } = useAuth()
  const home = profile?.role === 'organizer' ? '/organizer' : profile?.role === 'exhibitor' ? '/exhibitor' : profile?.role === 'super_admin' ? '/admin' : null
  return (
    <>
      <header className="top">
        <Link to="/" className="brand">Goggle</Link>
        <nav><Link to="/solutions">الحلول</Link><Link to="/product">المنتج</Link><Link to="/pricing">الأسعار</Link><Link to="/exhibitions">المعارض</Link><Link to="/about">عن Goggle</Link></nav>
        <nav>
          {home && <Link to={home} className="btn">مساحة العمل</Link>}
          {session ? <button onClick={signOut}>خروج</button> : <><Link to="/login">دخول</Link><Link to="/request-demo" className="btn">اطلب عرضاً</Link></>}
        </nav>
      </header>
      <main className="page"><Outlet /></main>
      <footer className="foot"><span>© Goggle</span><Link to="/contact">تواصل معنا</Link><Link to="/product">ما هو متاح اليوم</Link></footer>
    </>
  )
}

export default function App() {
  return (
    <BrowserRouter><AuthProvider>
      <Routes>
        <Route element={<PublicShell />}>
          <Route path="/" element={<Home />} /><Route path="/solutions" element={<Solutions />} /><Route path="/product" element={<Product />} />
          <Route path="/pricing" element={<Pricing />} /><Route path="/about" element={<About />} />
          <Route path="/contact" element={<Contact />} /><Route path="/request-demo" element={<Contact />} />
          <Route path="/exhibitions" element={<Exhibitions />} />
          <Route path="/exhibitions/:id" element={<ExhibitionPublic />} /><Route path="/e/:id" element={<ExhibitionPublic />} />
          <Route path="/booths/:id" element={<BoothPublic />} /><Route path="/b/:id" element={<BoothPublic />} />
          <Route path="/login" element={<AuthPage />} />
        </Route>

        <Route path="/exhibitions/:id/experience" element={<Suspense fallback={<div className="xp"><p className="xp-center">جارٍ التحميل…</p></div>}><Experience /></Suspense>} />
        <Route path="/e/:id/experience" element={<Suspense fallback={<div className="xp"><p className="xp-center">جارٍ التحميل…</p></div>}><Experience /></Suspense>} />
        <Route path="/legacy/*" element={<Navigate to="/exhibitions" replace />} /><Route path="/expo3d.html" element={<Navigate to="/exhibitions" replace />} />
        <Route path="/visitor.html" element={<Navigate to="/exhibitions" replace />} /><Route path="/app.html" element={<Navigate to="/login" replace />} /><Route path="/features.html" element={<Navigate to="/product" replace />} />
        <Route path="/organizer" element={<Guard roles={['organizer']}><Workspace kind="organizer" /></Guard>}>
          <Route index element={<OrgOverview />} />
          <Route path="exhibitions" element={<OrgExhibitions />} />
          <Route path="exhibitions/new" element={<Wizard />} />
          <Route path="exhibitions/:id/edit" element={<Wizard />} />
          <Route path="exhibitions/:id" element={<OP.ExhibitionLayout />}>
            <Route index element={<OP.ExOverview />} /><Route path="exhibitors" element={<OP.ExExhibitors />} /><Route path="booths" element={<OP.ExBooths />} /><Route path="layout" element={<ExLayout />} />
            <Route path="inquiries" element={<OP.ExInquiries />} /><Route path="meetings" element={<OP.ExMeetings />} />
            <Route path="analytics" element={<OP.ExAnalytics />} /><Route path="settings" element={<OP.ExSettings />} />
          </Route>
          <Route path="settings" element={<OrgSettings root="مساحة المنظّم" rootTo="/organizer" />} />
        </Route>

        <Route path="/exhibitor" element={<Guard roles={['exhibitor']}><Workspace kind="exhibitor" /></Guard>}>
          <Route index element={<XP.ExOverview />} /><Route path="exhibitions" element={<XP.ExOpenExhibitions />} />
          <Route path="booths" element={<XP.ExBooths />} /><Route path="booths/:id" element={<BoothBuilder />} />
          <Route path="products" element={<ProductList />} /><Route path="products/new" element={<ProductForm />} /><Route path="products/:id" element={<ProductForm />} />
          <Route path="inbox" element={<Inbox />} /><Route path="meetings" element={<Meetings />} />
          <Route path="settings" element={<OrgSettings root="مساحة الشركة" rootTo="/exhibitor" />} />
        </Route>

        <Route path="/admin" element={<Guard roles={['super_admin']}><Workspace kind="admin" /></Guard>}><Route index element={<Admin />} /></Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider></BrowserRouter>
  )
}
