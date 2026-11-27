-- Workspace fields, participation rules, storage uploads, meeting visibility.
alter table exhibitions add column if not exists cover_url text, add column if not exists logo_url text, add column if not exists city text,
  add column if not exists requires_approval boolean not null default true,
  add column if not exists max_exhibitors integer check (max_exhibitors is null or max_exhibitors > 0);
alter table booths add column if not exists cover_url text, add column if not exists logo_url text,
  add column if not exists updated_at timestamptz not null default now();
alter table products add column if not exists images text[] not null default '{}', add column if not exists updated_at timestamptz not null default now();

create function touch_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create trigger booths_touch before update on booths for each row execute function touch_updated_at();
create trigger products_touch before update on products for each row execute function touch_updated_at();

-- Applications: the server decides the status (auto-approve if the exhibition allows it) and enforces capacity.
create function apply_participation_rules() returns trigger language plpgsql security definer set search_path = public as $$
declare ex exhibitions%rowtype; taken integer;
begin
  select * into ex from exhibitions where id = new.exhibition_id;
  select count(*) into taken from exhibition_applications where exhibition_id = new.exhibition_id and status = 'approved';
  if ex.max_exhibitors is not null and taken >= ex.max_exhibitors then raise exception 'exhibition_full'; end if;
  new.status := case when ex.requires_approval then 'pending' else 'approved' end;
  return new;
end $$;
create trigger applications_rules before insert on exhibition_applications for each row execute function apply_participation_rules();
drop policy app_insert on exhibition_applications;
create policy app_insert on exhibition_applications for insert with check (is_org_member(exhibitor_org_id) and exhibition_is_public(exhibition_id));

-- Booth managers can read the profile of people who asked them for a meeting.
create policy profiles_meeting_requester on profiles for select using (
  exists (select 1 from meetings m where m.requester_id = profiles.id and can_see_booth_activity(m.booth_id)));

-- Storage: one public-read bucket; writes only inside the folder of an organization the user belongs to.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('public-assets', 'public-assets', true, 10485760, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
create policy assets_read on storage.objects for select using (bucket_id = 'public-assets');
create policy assets_insert on storage.objects for insert to authenticated with check (bucket_id = 'public-assets' and exists (
  select 1 from organization_members m where m.user_id = auth.uid() and m.org_id::text = (storage.foldername(name))[1]));
create policy assets_update on storage.objects for update to authenticated using (bucket_id = 'public-assets' and exists (
  select 1 from organization_members m where m.user_id = auth.uid() and m.org_id::text = (storage.foldername(name))[1]));
create policy assets_delete on storage.objects for delete to authenticated using (bucket_id = 'public-assets' and exists (
  select 1 from organization_members m where m.user_id = auth.uid() and m.org_id::text = (storage.foldername(name))[1]));
