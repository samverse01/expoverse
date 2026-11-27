import { PGlite } from '@electric-sql/pglite'
import fs from 'fs'
const db = new PGlite()
const M = (f) => fs.readFileSync(''+new URL('../migrations/', import.meta.url).pathname+'' + f, 'utf8')
await db.exec(`
create role anon nologin; create role authenticated nologin;
create schema auth; create table auth.users(id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
create schema storage;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql as $$ select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;
grant usage on schema public, storage, auth to anon, authenticated;`)
for (const f of ['001_core_schema.sql', '002_admin_contact.sql', '003_workspaces_storage.sql', '004_exhibition_layout.sql']) await db.exec(M(f))
await db.exec(`grant all on all tables in schema public to anon, authenticated; grant all on all tables in schema storage to anon, authenticated; grant execute on all functions in schema public, auth, storage to anon, authenticated;`)

let pass = 0, fail = 0
const ok = (n, c) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n) }
const as = async (uid, sql, params = []) => {
  await db.exec(uid ? `set role authenticated` : `set role anon`)
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? ''])
  try { return { r: await db.query(sql, params) } } catch (e) { return { e: String(e.message) } } finally { await db.exec('reset role') }
}
const mk = async (email, meta) => (await db.query(`insert into auth.users(email, raw_user_meta_data) values ($1,$2) returning id`, [email, JSON.stringify(meta)])).rows[0].id
const alice = await mk('alice@x', { role: 'organizer', full_name: 'Alice', org_name: 'OrgA' })
const bob = await mk('bob@x', { role: 'organizer', full_name: 'Bob', org_name: 'OrgB' })
const carol = await mk('carol@x', { role: 'exhibitor', full_name: 'Carol', org_name: 'CoC' })
const dave = await mk('dave@x', { role: 'exhibitor', full_name: 'Dave', org_name: 'CoD' })
const vis = await mk('vis@x', { role: 'visitor', full_name: 'Vis' })
const admin = await mk('admin@x', { role: 'super_admin', full_name: 'Evil' })
const org = async (u) => (await db.query(`select org_id from organization_members where user_id=$1`, [u])).rows[0]?.org_id

ok('signup trigger: profiles + orgs created', (await db.query(`select count(*)::int c from organizations`)).rows[0].c === 4)
ok('signup cannot self-assign super_admin', (await db.query(`select role from profiles where id=$1`, [admin])).rows[0].role === 'visitor')
await db.query(`update profiles set role='super_admin' where id=$1`, [admin]); await db.query(`update profiles set email='admin@x' where id=$1`,[admin])
const [oa, ob, oc, od] = [await org(alice), await org(bob), await org(carol), await org(dave)]

// escalation
await as(carol, `update profiles set role='super_admin' where id=$1`, [carol])
ok('user cannot escalate own role', (await db.query(`select role from profiles where id=$1`, [carol])).rows[0].role === 'exhibitor')

// exhibitions
let r = await as(alice, `insert into exhibitions(organizer_org_id,title,slug,status,max_exhibitors) values ($1,'Expo A','expo-a','published',1) returning id`, [oa])
const exA = r.r?.rows[0]?.id; ok('organizer creates exhibition in own org', !!exA)
r = await as(bob, `insert into exhibitions(organizer_org_id,title,slug) values ($1,'Hijack','h1')`, [oa]); ok('organizer cannot create exhibition in another org', !!r.e)
r = await as(bob, `update exhibitions set title='pwned' where id=$1 returning id`, [exA]); ok("organizer cannot edit another organizer's exhibition", r.r?.rows.length === 0)
await db.query(`insert into exhibitions(organizer_org_id,title,slug,status) values ($1,'Draft A','draft-a','draft')`, [oa])
r = await as(bob, `select count(*)::int c from exhibitions`); ok("other organizer sees only published (not A's draft)", r.r.rows[0].c === 1)
r = await as(null, `select count(*)::int c from exhibitions`); ok('anonymous sees published exhibitions only', r.r.rows[0].c === 1)

// applications + capacity
r = await as(carol, `insert into exhibition_applications(exhibition_id,exhibitor_org_id,status) values ($1,$2,'approved') returning status`, [exA, oc])
ok('exhibitor cannot self-approve (server forces pending)', r.r?.rows[0]?.status === 'pending')
r = await as(carol, `insert into exhibition_applications(exhibition_id,exhibitor_org_id) values ($1,$2)`, [exA, od]); ok("exhibitor cannot apply on behalf of another company", !!r.e)
r = await as(dave, `update exhibition_applications set status='approved' where exhibitor_org_id=$1 returning id`, [oc]); ok('exhibitor cannot approve applications', r.r?.rows.length === 0)
r = await as(bob, `update exhibition_applications set status='approved' where exhibition_id=$1 returning id`, [exA]); ok("other organizer cannot approve", r.r?.rows.length === 0)
r = await as(alice, `update exhibition_applications set status='approved' where exhibition_id=$1 returning id`, [exA]); ok('owning organizer approves', r.r?.rows.length === 1)
r = await as(dave, `insert into exhibition_applications(exhibition_id,exhibitor_org_id) values ($1,$2)`, [exA, od]); ok('capacity enforced (exhibition_full)', /exhibition_full/.test(r.e ?? ''))

// booths/products
r = await as(dave, `insert into booths(exhibition_id,exhibitor_org_id,title) values ($1,$2,'D booth')`, [exA, od]); ok('no booth without approved application', !!r.e)
r = await as(carol, `insert into booths(exhibition_id,exhibitor_org_id,title,is_published) values ($1,$2,'C booth',true) returning id`, [exA, oc]); const booth = r.r?.rows[0]?.id; ok('approved exhibitor creates booth', !!booth)
r = await as(dave, `insert into products(booth_id,name) values ($1,'x')`, [booth]); ok("exhibitor cannot add product to another's booth", !!r.e)
r = await as(carol, `insert into products(booth_id,name,images) values ($1,'Widget','{a,b}') returning id`, [booth]); ok('exhibitor adds product with images', !!r.r?.rows[0]?.id)
r = await as(null, `select count(*)::int c from products where booth_id=$1`, [booth]); ok('anonymous sees products of published booth', r.r.rows[0].c === 1)
await as(carol, `update booths set about='x' where id=$1`, [booth]); ok('updated_at trigger exists', (await db.query(`select updated_at >= created_at as t from booths where id=$1`, [booth])).rows[0].t)

// RFQ
for (let i = 1; i <= 3; i++) { r = await as(null, `insert into rfq_requests(booth_id,name,email,message) values ($1,'V','v@x','hello there')`, [booth]); if (i === 3) ok('anonymous visitor can send inquiries', !r.e) }
r = await as(null, `insert into rfq_requests(booth_id,name,email,message) values ($1,'V','v@x','hello there')`, [booth]); ok('rate limit: 4th inquiry/hour blocked', /rate_limited/.test(r.e ?? ''))
r = await as(null, `select count(*)::int c from rfq_requests`); ok('anonymous cannot read inquiries', r.r.rows[0].c === 0)
r = await as(dave, `select count(*)::int c from rfq_requests`); ok("other exhibitor cannot read inquiries", r.r.rows[0].c === 0)
r = await as(carol, `select count(*)::int c from rfq_requests`); ok('booth owner reads inquiries', r.r.rows[0].c === 3)
r = await as(alice, `select count(*)::int c from rfq_requests`); ok('exhibition organizer reads inquiries', r.r.rows[0].c === 3)
r = await as(bob, `select count(*)::int c from rfq_requests`); ok('unrelated organizer cannot', r.r.rows[0].c === 0)
r = await as(carol, `update rfq_requests set status='answered' where booth_id=$1 returning id`, [booth]); ok('owner changes inquiry status', r.r.rows.length === 3)

// meetings
r = await as(vis, `insert into meetings(booth_id,requester_id,proposed_at) values ($1,$2, now()+interval '2 day') returning id`, [booth, vis]); ok('registered visitor requests meeting', !!r.r?.rows[0]?.id)
r = await as(null, `insert into meetings(booth_id,requester_id,proposed_at) values ($1,$2, now()+interval '2 day')`, [booth, vis]); ok('anonymous cannot request meeting', !!r.e)
r = await as(carol, `select p.full_name from meetings m join profiles p on p.id=m.requester_id`); ok('booth owner sees requester name', r.r?.rows[0]?.full_name === 'Vis')
r = await as(dave, `select count(*)::int c from meetings`); ok('other exhibitor cannot see meetings', r.r.rows[0].c === 0)
r = await as(carol, `update meetings set status='approved' returning id`); ok('owner approves meeting', r.r.rows.length === 1)
r = await as(vis, `update meetings set status='approved' returning id`); ok('visitor cannot approve own meeting', r.r.rows.length === 0)

// auto approve
r = await as(alice, `insert into exhibitions(organizer_org_id,title,slug,status,requires_approval) values ($1,'Open','open-a','published',false) returning id`, [oa]); const exO = r.r.rows[0].id
r = await as(dave, `insert into exhibition_applications(exhibition_id,exhibitor_org_id) values ($1,$2) returning status`, [exO, od]); ok('auto-approve when exhibition allows', r.r?.rows[0]?.status === 'approved')

// contact + admin
r = await as(null, `insert into contact_requests(name,email,message) values ('Lead','l@x','hi')`); ok('anonymous submits demo request', !r.e)
r = await as(null, `select count(*)::int c from contact_requests`); ok('anonymous cannot read demo requests', r.r.rows[0].c === 0)
r = await as(carol, `select count(*)::int c from contact_requests`); ok('regular user cannot read demo requests', r.r.rows[0].c === 0)
r = await as(admin, `select count(*)::int c from contact_requests`); ok('super admin reads demo requests', r.r.rows[0].c === 1)
r = await as(admin, `insert into plans(code,name,billing) values ('custom','Custom','per_event') returning id`); ok('super admin creates plan', !!r.r?.rows[0]?.id)
r = await as(carol, `insert into plans(code,name,billing) values ('x','X','monthly')`); ok('regular user cannot create plans', !!r.e)
r = await as(null, `select count(*)::int c from plans`); ok('anonymous reads active plans', r.r.rows[0].c === 1)
r = await as(carol, `select count(*)::int c from subscriptions`); ok('exhibitor cannot read others subscriptions', r.r.rows[0].c === 0)

// storage
await db.exec(`reset role`)
r = await as(carol, `insert into storage.objects(bucket_id,name) values ('public-assets', $1)`, [`${oc}/products/a.png`]); ok('upload into own org folder', !r.e)
r = await as(carol, `insert into storage.objects(bucket_id,name) values ('public-assets', $1)`, [`${od}/products/a.png`]); ok("upload into another org's folder blocked", !!r.e)
r = await as(null, `insert into storage.objects(bucket_id,name) values ('public-assets', $1)`, [`${oc}/products/b.png`]); ok('anonymous upload blocked', !!r.e)

// ---- 004: floor plan ----
const draftId = (await db.query(`select id from exhibitions where slug='draft-a'`)).rows[0].id
r = await as(alice, `insert into booth_slots(exhibition_id,number,x,z) values ($1,'1',0,0)`, [exO]); ok('slot without a layout is rejected', /layout_missing/.test(r.e ?? ''))
r = await as(alice, `insert into exhibition_layouts(exhibition_id) values ($1)`, [exA]); ok('organizer creates layout for own exhibition', !r.e)
r = await as(bob, `insert into exhibition_layouts(exhibition_id) values ($1)`, [exO]); ok("other organizer cannot create a layout for someone else's exhibition", !!r.e)
r = await as(alice, `insert into exhibition_layouts(exhibition_id) values ($1)`, [draftId]); ok('layout for draft exhibition', !r.e)
r = await as(alice, `insert into booth_slots(exhibition_id,number,x,z,exhibitor_org_id) values ($1,'1',0,0,$2) returning id`, [exA, oc]); const slotA = r.r?.rows[0]?.id
ok('organizer assigns an approved exhibitor to a slot', !!slotA)
r = await as(alice, `insert into booth_slots(exhibition_id,number,x,z) values ($1,'2',6.4,0)`, [exA]); ok('overlapping slot rejected (6.4 m apart, needs 6.5)', /slot_overlap/.test(r.e ?? ''))
r = await as(alice, `insert into booth_slots(exhibition_id,number,x,z) values ($1,'2',6.6,0) returning id`, [exA]); ok('slot 6.6 m apart accepted', !!r.r?.rows[0]?.id)
r = await as(alice, `insert into booth_slots(exhibition_id,number,x,z) values ($1,'3',28,0)`, [exA]); ok('slot outside the hall rejected', /slot_out_of_bounds/.test(r.e ?? ''))
r = await as(alice, `insert into booth_slots(exhibition_id,number,x,z,exhibitor_org_id) values ($1,'3',-20,0,$2)`, [exA, od]); ok('unapproved company cannot be assigned', /not_approved/.test(r.e ?? ''))
r = await as(alice, `insert into booth_slots(exhibition_id,number,x,z) values ($1,'1',-20,0)`, [exA]); ok('duplicate booth number rejected', !!r.e)
r = await as(alice, `update booth_slots set rotation=90 where id=$1 returning id`, [slotA]); ok('rotation change accepted', r.r?.rows.length === 1)
r = await as(alice, `update booth_slots set rotation=45 where id=$1`, [slotA]); ok('invalid rotation rejected', !!r.e)
r = await as(alice, `insert into exhibition_zones(exhibition_id,name,color) values ($1,'Zone A','#112233') returning id`, [exA]); const zA = r.r?.rows[0]?.id
r = await as(alice, `insert into exhibition_zones(exhibition_id,name,color) values ($1,'Z','red')`, [exA]); ok('invalid zone colour rejected', !!r.e)
r = await as(alice, `update booth_slots set zone_id=$1 where id=$2 returning id`, [zA, slotA]); ok('slot assigned to zone of the same exhibition', r.r?.rows.length === 1)
r = await as(alice, `insert into exhibition_zones(exhibition_id,name) values ($1,'Other') returning id`, [exO]); const zO = r.r?.rows[0]?.id
r = await as(alice, `update booth_slots set zone_id=$1 where id=$2`, [zO, slotA]); ok("zone from another exhibition rejected", /bad_zone/.test(r.e ?? ''))
r = await as(bob, `update booth_slots set x=5 where id=$1 returning id`, [slotA]); ok("other organizer cannot move someone else's booth", r.r?.rows.length === 0)
r = await as(carol, `update booth_slots set x=5 where id=$1 returning id`, [slotA]); ok('exhibitor cannot move their own booth slot', r.r?.rows.length === 0)
r = await as(bob, `delete from booth_slots where id=$1 returning id`, [slotA]); ok("other organizer cannot delete someone else's slot", r.r?.rows.length === 0)
r = await as(null, `select count(*)::int c from booth_slots where exhibition_id=$1`, [exA]); ok('visitor can read slots of a published exhibition', r.r.rows[0].c === 2)
r = await as(null, `select count(*)::int c from exhibition_layouts where exhibition_id=$1`, [exA]); ok('visitor can read layout of a published exhibition', r.r.rows[0].c === 1)
r = await as(null, `select count(*)::int c from exhibition_layouts where exhibition_id=$1`, [draftId]); ok('visitor cannot read layout of a draft exhibition', r.r.rows[0].c === 0)
r = await as(alice, `update exhibition_layouts set entrance_x=40 where exhibition_id=$1`, [exA]); ok('entrance outside the allowed range rejected', !!r.e)
r = await as(alice, `delete from booth_slots where id=$1 returning id`, [slotA]); ok('organizer deletes own slot', r.r?.rows.length === 1)

console.log(`\n${pass} passed, ${fail} failed`)
