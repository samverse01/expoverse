-- Goggle core schema. Run in Supabase SQL editor (or `supabase db push`).
create type app_role as enum ('super_admin','organizer','exhibitor','visitor');
create type org_type as enum ('organizer','exhibitor');
create type exhibition_mode as enum ('virtual','physical_with_digital','hybrid');
create type publish_status as enum ('draft','published','archived');
create type request_status as enum ('pending','approved','rejected');

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null default '',
  phone text,
  role app_role not null default 'visitor',
  locale text not null default 'ar',
  created_at timestamptz not null default now()
);
create table organizations (
  id uuid primary key default gen_random_uuid(),
  type org_type not null,
  name text not null,
  sector text, wilaya text, description text, logo_url text,
  created_at timestamptz not null default now()
);
create table organization_members (
  org_id uuid references organizations on delete cascade,
  user_id uuid references profiles on delete cascade,
  primary key (org_id, user_id)
);
create table exhibitions (
  id uuid primary key default gen_random_uuid(),
  organizer_org_id uuid not null references organizations on delete cascade,
  title text not null, slug text not null unique, description text, sector text,
  mode exhibition_mode not null default 'virtual',
  starts_at date, ends_at date,
  status publish_status not null default 'draft',
  created_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at >= starts_at)
);
create table exhibition_applications (
  id uuid primary key default gen_random_uuid(),
  exhibition_id uuid not null references exhibitions on delete cascade,
  exhibitor_org_id uuid not null references organizations on delete cascade,
  status request_status not null default 'pending',
  message text,
  created_at timestamptz not null default now(),
  unique (exhibition_id, exhibitor_org_id)
);
create table booths (
  id uuid primary key default gen_random_uuid(),
  exhibition_id uuid not null references exhibitions on delete cascade,
  exhibitor_org_id uuid not null references organizations on delete cascade,
  template text not null default 'classic',
  title text not null, about text, video_url text, contact jsonb not null default '{}',
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  unique (exhibition_id, exhibitor_org_id)
);
create table products (
  id uuid primary key default gen_random_uuid(),
  booth_id uuid not null references booths on delete cascade,
  name text not null, description text, image_url text, catalog_url text,
  created_at timestamptz not null default now()
);
-- Visitor messages and quote requests (RFQ) share one inbox.
create table rfq_requests (
  id uuid primary key default gen_random_uuid(),
  booth_id uuid not null references booths on delete cascade,
  product_id uuid references products on delete set null,
  requester_id uuid references profiles on delete set null,
  kind text not null default 'quote' check (kind in ('quote','message')),
  name text not null, email text not null, message text not null,
  status text not null default 'new' check (status in ('new','answered','closed')),
  created_at timestamptz not null default now()
);
create table meetings (
  id uuid primary key default gen_random_uuid(),
  booth_id uuid not null references booths on delete cascade,
  requester_id uuid not null references profiles on delete cascade,
  proposed_at timestamptz not null,
  status request_status not null default 'pending',
  created_at timestamptz not null default now()
);
create table booth_visits (
  id uuid primary key default gen_random_uuid(),
  booth_id uuid not null references booths on delete cascade,
  visitor_id uuid references profiles on delete set null,
  created_at timestamptz not null default now()
);
-- Prices are data, edited by the super admin; nothing is hard-coded in the UI.
create table plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique, name text not null,
  price_dzd integer check (price_dzd >= 0),
  billing text not null check (billing in ('monthly','yearly','per_event')),
  features jsonb not null default '[]', is_active boolean not null default true
);
create table subscriptions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations on delete cascade,
  plan_id uuid not null references plans,
  status text not null default 'pending' check (status in ('pending','active','expired','cancelled')),
  starts_at date, ends_at date, payment_note text,
  created_at timestamptz not null default now()
);

-- Helpers (security definer so policies never recurse)
create function is_super_admin() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from profiles where id = auth.uid() and role = 'super_admin') $$;
create function is_org_member(o uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from organization_members where org_id = o and user_id = auth.uid()) $$;
create function exhibition_is_public(e uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from exhibitions where id = e and status = 'published') $$;
create function booth_is_public(b uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from booths bo join exhibitions ex on ex.id = bo.exhibition_id
   where bo.id = b and bo.is_published and ex.status = 'published') $$;
create function can_manage_booth(b uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from booths bo join organization_members m on m.org_id = bo.exhibitor_org_id
   where bo.id = b and m.user_id = auth.uid()) $$;
create function can_see_booth_activity(b uuid) returns boolean language sql stable security definer set search_path = public as
$$ select is_super_admin() or can_manage_booth(b) or exists (
   select 1 from booths bo join exhibitions ex on ex.id = bo.exhibition_id
   join organization_members m on m.org_id = ex.organizer_org_id
   where bo.id = b and m.user_id = auth.uid()) $$;
create function exhibition_organizer_member(e uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from exhibitions ex join organization_members m on m.org_id = ex.organizer_org_id
   where ex.id = e and m.user_id = auth.uid()) $$;
create function application_approved(e uuid, o uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from exhibition_applications where exhibition_id = e and exhibitor_org_id = o and status = 'approved') $$;

-- Sign-up: profile (+ organization for organizer/exhibitor). super_admin can never be self-assigned.
create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare r app_role := 'visitor'; new_org uuid; meta jsonb := coalesce(new.raw_user_meta_data, '{}');
begin
  if meta->>'role' in ('organizer','exhibitor') then r := (meta->>'role')::app_role; end if;
  insert into profiles (id, full_name, role) values (new.id, coalesce(meta->>'full_name',''), r);
  if r in ('organizer','exhibitor') and coalesce(meta->>'org_name','') <> '' then
    insert into organizations (type, name, sector, wilaya)
      values (r::text::org_type, meta->>'org_name', meta->>'sector', meta->>'wilaya') returning id into new_org;
    insert into organization_members (org_id, user_id) values (new_org, new.id);
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

alter table profiles enable row level security;
alter table organizations enable row level security;
alter table organization_members enable row level security;
alter table exhibitions enable row level security;
alter table exhibition_applications enable row level security;
alter table booths enable row level security;
alter table products enable row level security;
alter table rfq_requests enable row level security;
alter table meetings enable row level security;
alter table booth_visits enable row level security;
alter table plans enable row level security;
alter table subscriptions enable row level security;

create policy profiles_read on profiles for select using (id = auth.uid() or is_super_admin());
create policy profiles_update on profiles for update using (id = auth.uid())
  with check (id = auth.uid() and role = (select p.role from profiles p where p.id = auth.uid()));
create policy profiles_admin on profiles for all using (is_super_admin()) with check (is_super_admin());

create policy orgs_read on organizations for select using (true);
create policy orgs_update on organizations for update using (is_org_member(id)) with check (is_org_member(id));
create policy orgs_admin on organizations for all using (is_super_admin()) with check (is_super_admin());
create policy members_read on organization_members for select using (user_id = auth.uid() or is_super_admin());

create policy exh_read on exhibitions for select using (status = 'published' or is_org_member(organizer_org_id) or is_super_admin());
create policy exh_write on exhibitions for all using (is_org_member(organizer_org_id) or is_super_admin())
  with check (is_org_member(organizer_org_id) or is_super_admin());

create policy app_read on exhibition_applications for select using (
  is_org_member(exhibitor_org_id) or exhibition_organizer_member(exhibition_id) or is_super_admin());
create policy app_insert on exhibition_applications for insert with check (
  is_org_member(exhibitor_org_id) and exhibition_is_public(exhibition_id) and status = 'pending');
create policy app_review on exhibition_applications for update using (exhibition_organizer_member(exhibition_id) or is_super_admin())
  with check (exhibition_organizer_member(exhibition_id) or is_super_admin());

create policy booth_read on booths for select using (
  (is_published and exhibition_is_public(exhibition_id)) or is_org_member(exhibitor_org_id)
  or exhibition_organizer_member(exhibition_id) or is_super_admin());
create policy booth_write on booths for all using (is_org_member(exhibitor_org_id) or is_super_admin())
  with check ((is_org_member(exhibitor_org_id) and application_approved(exhibition_id, exhibitor_org_id)) or is_super_admin());

create policy prod_read on products for select using (booth_is_public(booth_id) or can_see_booth_activity(booth_id));
create policy prod_write on products for all using (can_manage_booth(booth_id) or is_super_admin())
  with check (can_manage_booth(booth_id) or is_super_admin());

create policy rfq_insert on rfq_requests for insert with check (
  booth_is_public(booth_id) and (requester_id is null or requester_id = auth.uid()));
create policy rfq_read on rfq_requests for select using (requester_id = auth.uid() or can_see_booth_activity(booth_id));
create policy rfq_update on rfq_requests for update using (can_manage_booth(booth_id) or is_super_admin())
  with check (can_manage_booth(booth_id) or is_super_admin());

create policy meet_insert on meetings for insert to authenticated with check (requester_id = auth.uid() and booth_is_public(booth_id));
create policy meet_read on meetings for select using (requester_id = auth.uid() or can_see_booth_activity(booth_id));
create policy meet_update on meetings for update using (can_manage_booth(booth_id) or is_super_admin())
  with check (can_manage_booth(booth_id) or is_super_admin());

create policy visit_insert on booth_visits for insert with check (booth_is_public(booth_id) and (visitor_id is null or visitor_id = auth.uid()));
create policy visit_read on booth_visits for select using (can_see_booth_activity(booth_id));

create policy plans_read on plans for select using (is_active or is_super_admin());
create policy plans_admin on plans for all using (is_super_admin()) with check (is_super_admin());
create policy subs_read on subscriptions for select using (is_org_member(org_id) or is_super_admin());
create policy subs_admin on subscriptions for all using (is_super_admin()) with check (is_super_admin());
