-- Contact / demo requests, spam limits, admin-visible emails.
alter table profiles add column if not exists email text;
update profiles p set email = u.email from auth.users u where u.id = p.id and p.email is null;

create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare r app_role := 'visitor'; new_org uuid; meta jsonb := coalesce(new.raw_user_meta_data, '{}');
begin
  if meta->>'role' in ('organizer','exhibitor') then r := (meta->>'role')::app_role; end if;
  insert into profiles (id, full_name, role, email) values (new.id, coalesce(meta->>'full_name',''), r, new.email);
  if r in ('organizer','exhibitor') and coalesce(meta->>'org_name','') <> '' then
    insert into organizations (type, name, sector, wilaya)
      values (r::text::org_type, meta->>'org_name', meta->>'sector', meta->>'wilaya') returning id into new_org;
    insert into organization_members (org_id, user_id) values (new_org, new.id);
  end if;
  return new;
end $$;

create table contact_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  company text check (char_length(company) <= 160),
  email text not null check (email like '%@%' and char_length(email) <= 200),
  phone text check (char_length(phone) <= 40),
  customer_type text not null default 'organizer' check (customer_type in ('organizer','exhibitor','chamber','other')),
  expected_exhibitors integer check (expected_exhibitors is null or expected_exhibitors between 0 and 100000),
  exhibition_details text check (char_length(exhibition_details) <= 2000),
  message text check (char_length(message) <= 4000),
  status text not null default 'new' check (status in ('new','contacted','qualified','closed')),
  created_at timestamptz not null default now()
);
alter table contact_requests enable row level security;
create policy contact_insert on contact_requests for insert with check (status = 'new');
create policy contact_admin on contact_requests for all using (is_super_admin()) with check (is_super_admin());

-- Public forms are open to anonymous visitors, so cap them per email per hour inside the database.
create function limit_contact_spam() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from contact_requests where lower(email) = lower(new.email) and created_at > now() - interval '1 hour') >= 3
  then raise exception 'rate_limited'; end if;
  return new;
end $$;
create trigger contact_spam before insert on contact_requests for each row execute function limit_contact_spam();

alter table rfq_requests add constraint rfq_len check (char_length(message) between 3 and 4000 and email like '%@%' and char_length(name) between 1 and 120);
create function limit_rfq_spam() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from rfq_requests where booth_id = new.booth_id and lower(email) = lower(new.email) and created_at > now() - interval '1 hour') >= 3
  then raise exception 'rate_limited'; end if;
  return new;
end $$;
create trigger rfq_spam before insert on rfq_requests for each row execute function limit_rfq_spam();
