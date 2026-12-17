-- 01_tables.sql - Ubakyt database for Supabase (PostgreSQL).
-- Run in Supabase: SQL Editor -> New query -> paste -> Run. Then run 02_example_data.sql.

-- needed for the "no double booking" rule (lets one constraint use = and && together)
create extension if not exists btree_gist;

-- What the salon sells
create table services (
  id bigint generated always as identity primary key,
  name text not null unique check (char_length(trim(name)) between 2 and 60),
  category text not null check (category in ('Hair', 'Nails', 'Face', 'Massage')),
  duration_min integer not null check (duration_min between 15 and 240 and duration_min % 15 = 0),
  price_som integer not null check (price_som between 50 and 100000),
  active boolean not null default true
);

-- Who works in the salon
create table masters (
  id bigint generated always as identity primary key,
  name text not null check (char_length(trim(name)) between 2 and 40),
  skill text not null check (skill in ('Hair', 'Nails', 'Face', 'Massage')),
  active boolean not null default true
);

-- Bookings: connects a client time with a service and a master
create table appointments (
  id bigint generated always as identity primary key,
  client_name text not null check (char_length(trim(client_name)) between 2 and 60),
  client_phone text not null check (client_phone ~ '^\+996[0-9]{9}$'),
  service_id bigint not null references services(id),
  master_id bigint not null references masters(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  price_som integer not null check (price_som >= 0),
  status text not null default 'Booked' check (status in ('Booked', 'Done', 'No-show', 'Cancelled')),
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  -- NO DOUBLE BOOKING: the same master cannot have two visits at the same time
  -- (cancelled visits do not count)
  constraint no_double_booking exclude using gist (
    master_id with =,
    tstzrange(starts_at, ends_at) with &&
  ) where (status <> 'Cancelled')
);

create index appointments_starts_at on appointments (starts_at);

-- ---------------- security ----------------
-- Row Level Security on: the website uses only the public publishable key (role "anon").
alter table services enable row level security;
alter table masters enable row level security;
alter table appointments enable row level security;

create policy "anyone can see services" on services for select to anon using (true);
create policy "salon adds services" on services for insert to anon with check (true);
create policy "salon edits services" on services for update to anon using (true) with check (true);

create policy "anyone can see masters" on masters for select to anon using (true);
create policy "salon adds masters" on masters for insert to anon with check (true);
create policy "salon edits masters" on masters for update to anon using (true) with check (true);

create policy "anyone can see the schedule" on appointments for select to anon using (true);
create policy "new bookings start as Booked" on appointments for insert to anon with check (status = 'Booked');
create policy "only a Booked visit can change status" on appointments for update to anon
  using (status = 'Booked') with check (status in ('Done', 'No-show', 'Cancelled'));

-- Supabase gives "anon" all rights on new tables by default: take them back,
-- then give only what the website needs. Nothing can be deleted from the website.
revoke all on services, masters, appointments from anon;
grant select, insert, update on services to anon;
grant select, insert, update on masters to anon;
grant select, insert on appointments to anon;
grant update (status) on appointments to anon;
