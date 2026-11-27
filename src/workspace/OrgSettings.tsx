import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { Card, ErrorBox, FileUpload, PageHeader, Thumb } from '../lib/ui'
import { useWorkspace } from './Workspace'

export default function OrgSettings({ root, rootTo }: { root: string; rootTo: string }) {
  const { org, reloadOrg } = useWorkspace()
  const [logo, setLogo] = useState(org?.logo_url ?? '')
  const [err, setErr] = useState(''); const [ok, setOk] = useState('')
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setOk('')
    const f = new FormData(e.currentTarget)
    const { error } = await supabase.from('organizations').update({ name: String(f.get('name')), sector: String(f.get('sector') || '') || null, wilaya: String(f.get('wilaya') || '') || null, description: String(f.get('description') || '') || null, logo_url: logo || null }).eq('id', org!.id)
    if (error) setErr('تعذّر الحفظ: ' + error.message); else { setOk('تم حفظ الملف.'); reloadOrg() }
  }
  return (
    <>
      <PageHeader title="ملف المؤسسة" crumbs={[[root, rootTo], ['الإعدادات']]} />
      <form onSubmit={save}><Card><div className="form-grid">
        <div><label htmlFor="name">اسم المؤسسة</label><input id="name" name="name" defaultValue={org!.name} required /></div>
        <div><label htmlFor="sector">القطاع</label><input id="sector" name="sector" defaultValue={org!.sector ?? ''} /></div>
        <div><label htmlFor="wilaya">الولاية</label><input id="wilaya" name="wilaya" defaultValue={org!.wilaya ?? ''} /></div>
        <div><label>الشعار</label><Thumb url={logo} size={72} /><FileUpload orgId={org!.id} kind="org-logo" accept="image" label="ارفع الشعار" onUploaded={setLogo} /></div>
        <div className="wide"><label htmlFor="description">نبذة عن المؤسسة</label><textarea id="description" name="description" rows={4} defaultValue={org!.description ?? ''} /></div>
      </div>
      <ErrorBox m={err} />{ok && <p className="msg ok" role="status">{ok}</p>}
      <div className="actions-row"><button className="primary">احفظ</button></div></Card></form>
    </>
  )
}
