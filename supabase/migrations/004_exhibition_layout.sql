-- Exhibition floor plan: hall, zones and booth slots (position, rotation, size, assigned exhibitor).
create table exhibition_layouts (
  exhibition_id uuid primary key references exhibitions on delete cascade,
  hall_width numeric not null default 60 check (hall_width between 30 and 200),
  hall_depth numeric not null default 40 check (hall_depth between 24 and 200),
  entrance_x numeric not null default 0,
  has_stage boolean not null default false,
  has_meeting_area boolean not null default false,
  updated_at timestamptz not null default now(),
  check (abs(entrance_x) <= hall_width / 2 - 5)
);
create table exhibition_zones (
  id uuid primary key default gen_random_uuid(),
  exhibition_id uuid not null references exhibitions on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  color text not null default '#4f6bed' check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now()
);
create table booth_slots (
  id uuid primary key default gen_random_uuid(),
  exhibition_id uuid not null references exhibitions on delete cascade,
  zone_id uuid references exhibition_zones on delete set null,
  number text not null check (char_length(number) between 1 and 12),
  x numeric not null, z numeric not null,
  rotation integer not null default 0 check (rotation in (0, 90, 180, 270)),
  size text not null default 'medium' check (size in ('small', 'medium', 'large')),
  exhibitor_org_id uuid references organizations on delete set null,
  created_at timestamptz not null default now(),
  unique (exhibition_id, number),
  unique (exhibition_id, exhibitor_org_id)
);
create trigger layouts_touch before update on exhibition_layouts for each row execute function touch_updated_at();

-- Same footprints as src/experience/layout.ts (small 4x3, medium 6x4, large 8x5; swapped at 90/270).
create function slot_half_extents(size text, rotation integer) returns numeric[] language sql immutable as $$
  select case when rotation in (90, 270) then array[d / 2, w / 2] else array[w / 2, d / 2] end
  from (select case size when 'small' then 4.0 when 'large' then 8.0 else 6.0 end as w,
               case size when 'small' then 3.0 when 'large' then 5.0 else 4.0 end as d) s $$;

create function validate_booth_slot() returns trigger language plpgsql security definer set search_path = public as $$
declare l exhibition_layouts%rowtype; h numeric[]; o record; oh numeric[];
begin
  select * into l from exhibition_layouts where exhibition_id = new.exhibition_id;
  if not found then raise exception 'layout_missing'; end if;
  h := slot_half_extents(new.size, new.rotation);
  if abs(new.x) + h[1] > l.hall_width / 2 - 1 or abs(new.z) + h[2] > l.hall_depth / 2 - 1 then raise exception 'slot_out_of_bounds'; end if;
  for o in select * from booth_slots where exhibition_id = new.exhibition_id and id <> new.id loop
    oh := slot_half_extents(o.size, o.rotation);
    if abs(new.x - o.x) < h[1] + oh[1] + 0.5 and abs(new.z - o.z) < h[2] + oh[2] + 0.5 then raise exception 'slot_overlap'; end if;
  end loop;
  if new.zone_id is not null and not exists (select 1 from exhibition_zones where id = new.zone_id and exhibition_id = new.exhibition_id) then raise exception 'bad_zone'; end if;
  if new.exhibitor_org_id is not null and not application_approved(new.exhibition_id, new.exhibitor_org_id) then raise exception 'not_approved'; end if;
  return new;
end $$;
create trigger booth_slot_rules before insert or update on booth_slots for each row execute function validate_booth_slot();

alter table exhibition_layouts enable row level security;
alter table exhibition_zones enable row level security;
alter table booth_slots enable row level security;
create policy layouts_read on exhibition_layouts for select using (exhibition_is_public(exhibition_id) or exhibition_organizer_member(exhibition_id) or is_super_admin());
create policy layouts_write on exhibition_layouts for all using (exhibition_organizer_member(exhibition_id) or is_super_admin()) with check (exhibition_organizer_member(exhibition_id) or is_super_admin());
create policy zones_read on exhibition_zones for select using (exhibition_is_public(exhibition_id) or exhibition_organizer_member(exhibition_id) or is_super_admin());
create policy zones_write on exhibition_zones for all using (exhibition_organizer_member(exhibition_id) or is_super_admin()) with check (exhibition_organizer_member(exhibition_id) or is_super_admin());
create policy slots_read on booth_slots for select using (exhibition_is_public(exhibition_id) or exhibition_organizer_member(exhibition_id) or is_super_admin());
create policy slots_write on booth_slots for all using (exhibition_organizer_member(exhibition_id) or is_super_admin()) with check (exhibition_organizer_member(exhibition_id) or is_super_admin());
