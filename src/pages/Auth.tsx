import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'

export default function AuthPage() {
  const { session, profile } = useAuth()
  const [mode, setMode] = useState<'login' | 'register'>(new URLSearchParams(window.location.search).get('mode') === 'register' ? 'register' : 'login')
  const [role, setRole] = useState<'organizer' | 'exhibitor' | 'visitor'>('organizer')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const nextRaw = new URLSearchParams(window.location.search).get('next')
  const next = nextRaw && nextRaw.startsWith('/') && !nextRaw.startsWith('//') ? nextRaw : null
  if (session && profile) return <Navigate to={next ?? (profile.role === 'super_admin' ? '/admin' : profile.role === 'organizer' ? '/organizer' : profile.role === 'exhibitor' ? '/exhibitor' : '/')} replace />

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const email = String(f.get('email')), password = String(f.get('password'))
    setBusy(true); setError(''); setNotice('')
    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) setError('تعذّر تسجيل الدخول: ' + error.message)
    } else {
      const { data, error } = await supabase.auth.signUp({
        email, password,
        options: { data: { full_name: f.get('name'), role, org_name: f.get('org') || '', sector: f.get('sector') || '', wilaya: f.get('wilaya') || '' } },
      })
      if (error) setError('تعذّر إنشاء الحساب: ' + error.message)
      else if (!data.session) setNotice('أرسلنا رابط التأكيد إلى بريدك. افتحه ثم سجّل الدخول.')
    }
    setBusy(false)
  }

  return (
    <main className="auth">
      <h1>Goggle</h1>
      <div className="tabs">
        <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>دخول</button>
        <button type="button" className={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')}>حساب جديد</button>
      </div>
      <form onSubmit={submit}>
        {mode === 'register' && (<>
          <label htmlFor="name">الاسم الكامل</label>
          <input id="name" name="name" required />
          <label htmlFor="role">أسجّل بصفتي</label>
          <select id="role" value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
            <option value="organizer">منظّم معارض</option>
            <option value="exhibitor">شركة عارضة</option>
            <option value="visitor">زائر</option>
          </select>
          {role !== 'visitor' && (<>
            <label htmlFor="org">اسم المؤسسة</label>
            <input id="org" name="org" required />
            <label htmlFor="sector">القطاع</label>
            <input id="sector" name="sector" />
            <label htmlFor="wilaya">الولاية</label>
            <input id="wilaya" name="wilaya" />
          </>)}
        </>)}
        <label htmlFor="email">البريد الإلكتروني</label>
        <input id="email" name="email" type="email" required autoComplete="email" />
        <label htmlFor="password">كلمة المرور</label>
        <input id="password" name="password" type="password" minLength={8} required autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        {error && <p className="msg err" role="alert">{error}</p>}
        {notice && <p className="msg ok" role="status">{notice}</p>}
        <button className="primary" disabled={busy}>{busy ? 'لحظة…' : mode === 'login' ? 'ادخل' : 'أنشئ الحساب'}</button>
      </form>
    </main>
  )
}
