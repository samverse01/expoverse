# النشر (حوالي 15 دقيقة، كله مجاني في البداية)

## 1) قاعدة البيانات (Supabase)
1. أنشئ مشروعاً على supabase.com (اختر منطقة أقرب لزبائنك).
2. SQL Editor ← شغّل بالترتيب: `001_core_schema.sql` ثم `002_admin_contact.sql` ثم `003_workspaces_storage.sql` ثم `004_exhibition_layout.sql` (كل ملف في Run منفصل). الملف الثالث ينشئ حاوية التخزين `public-assets` وسياساتها تلقائياً.
3. Project Settings ← API: انسخ `Project URL` و`anon public key` (المفتاحان عامان بطبيعتهما؛ الحماية من سياسات RLS). لا تنسخ `service_role` إلى أي مكان.
4. Authentication ← URL Configuration: ضع رابط موقعك المنشور في Site URL.

## 2) الموقع (Vercel)
1. ارفع المجلد إلى مستودع GitHub خاص.
2. vercel.com ← Add New Project ← اختر المستودع (يتعرّف على Vite تلقائياً).
3. Environment Variables: أضف `VITE_SUPABASE_URL` و`VITE_SUPABASE_ANON_KEY` ← Deploy.
4. الروابط القديمة (`/legacy/*` و`expo3d.html` وغيرها) تُحوَّل تلقائياً إلى صفحات التطبيق.

## 3) مدير النظام
سجّل حساباً ثم نفّذ في SQL Editor:
`update profiles set role = 'super_admin' where id = (select id from auth.users where email = 'بريدك');`
