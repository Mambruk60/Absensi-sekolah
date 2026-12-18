-- ============================================================
-- 0005 - Semester, jadwal pelajaran, dan sesi otomatis
-- Admin tidak perlu membuka sesi manual: sesi harian (gerbang)
-- dan sesi mapel dibuat otomatis dari jadwal semester aktif.
-- ============================================================

-- Jam tutup gerbang pulang
alter table public.schools add column checkout_end time not null default '17:00';

-- ---------- Semester ----------
create table public.semesters (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references public.schools (id) on delete cascade,
  name       text not null, -- contoh: "2026/2027 - Ganjil"
  start_date date not null,
  end_date   date not null,
  is_active  boolean not null default false,
  created_at timestamptz not null default now(),
  unique (school_id, name),
  check (end_date >= start_date)
);
create unique index semesters_one_active on public.semesters (school_id) where is_active;

-- ---------- Jadwal pelajaran per semester ----------
create table public.schedules (
  id          uuid primary key default gen_random_uuid(),
  semester_id uuid not null references public.semesters (id) on delete cascade,
  class_id    uuid not null references public.classes (id) on delete cascade,
  subject_id  uuid not null references public.subjects (id) on delete cascade,
  teacher_id  uuid references public.profiles (id) on delete set null,
  day_of_week integer not null check (day_of_week between 1 and 7), -- ISO: 1=Senin
  start_time  time not null,
  end_time    time not null,
  created_at  timestamptz not null default now(),
  check (end_time > start_time)
);
create index schedules_semester_day on public.schedules (semester_id, day_of_week);

-- ---------- Kolom tambahan pada sesi ----------
alter table public.attendance_sessions
  add column semester_id uuid references public.semesters (id) on delete set null,
  add column schedule_id uuid references public.schedules (id) on delete set null,
  add column direction text check (direction in ('masuk', 'pulang'));

create unique index sessions_gerbang_unique
  on public.attendance_sessions (school_id, session_date, direction)
  where type = 'gerbang' and direction is not null;

create unique index sessions_schedule_unique
  on public.attendance_sessions (schedule_id, session_date)
  where schedule_id is not null;

-- Token QR: simpan token sebelumnya agar siswa yang scan tepat
-- saat rotasi tidak ditolak keliru.
alter table public.session_tokens add column prev_token text;

-- ---------- RPC: rotasi token (staf) ----------
create or replace function public.rotate_session_token(p_session_id uuid, p_token text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_old text;
begin
  if not public.is_staff() then
    raise exception 'Hanya staf yang bisa menampilkan QR';
  end if;
  select token into v_old from public.session_tokens where session_id = p_session_id;
  if v_old is null then
    insert into public.session_tokens (session_id, token)
    values (p_session_id, p_token);
  else
    update public.session_tokens
       set prev_token = v_old, token = p_token, updated_at = now()
     where session_id = p_session_id;
  end if;
end $$;

-- ---------- RPC: aktivasi semester (admin) ----------
-- Semester lama otomatis diarsipkan, fokus pindah ke semester baru.
create or replace function public.activate_semester(p_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_school uuid;
begin
  if not public.is_admin() then
    raise exception 'Hanya admin';
  end if;
  select school_id into v_school from public.semesters where id = p_id;
  if v_school is null or v_school <> public.my_school_id() then
    raise exception 'Semester tidak ditemukan';
  end if;
  update public.semesters set is_active = false where school_id = v_school and id <> p_id;
  update public.semesters set is_active = true where id = p_id;
end $$;

-- ---------- RPC: siapkan sesi untuk satu tanggal ----------
-- Idempotent: aman dipanggil berkali-kali. Melewati hari libur.
create or replace function public.ensure_sessions_for_date(p_date date default current_date)
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  v_school public.schools%rowtype;
  v_sem    uuid;
  v_dow    int := extract(isodow from p_date);
  v_total  int := 0;
  v_n      int;
begin
  if not public.is_staff() then
    raise exception 'Hanya staf yang bisa menyiapkan sesi';
  end if;

  select s.* into v_school
  from public.schools s
  join public.profiles p on p.school_id = s.id
  where p.id = auth.uid();

  if v_school.id is null then
    return 0;
  end if;

  -- Hari libur: tidak ada sesi sama sekali
  if exists (
    select 1 from public.holidays h
    where h.school_id = v_school.id and h.date = p_date
  ) then
    return 0;
  end if;

  -- Gerbang masuk
  insert into public.attendance_sessions
    (school_id, type, label, direction, session_date, starts_at, ends_at)
  values
    (v_school.id, 'gerbang', 'Masuk', 'masuk', p_date,
     (p_date + v_school.checkin_start) at time zone v_school.timezone,
     (p_date + v_school.checkin_close) at time zone v_school.timezone)
  on conflict do nothing;
  get diagnostics v_n = row_count; v_total := v_total + v_n;

  -- Gerbang pulang
  insert into public.attendance_sessions
    (school_id, type, label, direction, session_date, starts_at, ends_at)
  values
    (v_school.id, 'gerbang', 'Pulang', 'pulang', p_date,
     (p_date + v_school.checkout_start) at time zone v_school.timezone,
     (p_date + v_school.checkout_end) at time zone v_school.timezone)
  on conflict do nothing;
  get diagnostics v_n = row_count; v_total := v_total + v_n;

  -- Sesi mapel dari jadwal semester aktif
  select id into v_sem from public.semesters
  where school_id = v_school.id and is_active
  limit 1;

  if v_sem is not null then
    insert into public.attendance_sessions
      (school_id, type, label, class_id, subject_id, teacher_id,
       semester_id, schedule_id, session_date, starts_at, ends_at)
    select
      v_school.id, 'mapel',
      sub.name || ' - ' || c.name,
      sch.class_id, sch.subject_id, sch.teacher_id,
      sch.semester_id, sch.id, p_date,
      (p_date + sch.start_time) at time zone v_school.timezone,
      (p_date + sch.end_time) at time zone v_school.timezone
    from public.schedules sch
    join public.subjects sub on sub.id = sch.subject_id
    join public.classes c on c.id = sch.class_id
    where sch.semester_id = v_sem and sch.day_of_week = v_dow
    on conflict do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end if;

  return v_total;
end $$;

grant execute on function public.rotate_session_token(uuid, text) to authenticated;
grant execute on function public.activate_semester(uuid) to authenticated;
grant execute on function public.ensure_sessions_for_date(date) to authenticated;

-- ---------- RLS tabel baru ----------
alter table public.semesters enable row level security;
alter table public.schedules enable row level security;

create policy "semesters_select_same_school" on public.semesters
  for select to authenticated
  using (school_id = public.my_school_id());

create policy "semesters_admin_all" on public.semesters
  for all to authenticated
  using (public.is_admin() and school_id = public.my_school_id())
  with check (school_id = public.my_school_id());

create policy "schedules_select_same_school" on public.schedules
  for select to authenticated
  using (exists (
    select 1 from public.classes c
    where c.id = class_id and c.school_id = public.my_school_id()
  ));

create policy "schedules_admin_all" on public.schedules
  for all to authenticated
  using (public.is_admin() and exists (
    select 1 from public.classes c
    where c.id = class_id and c.school_id = public.my_school_id()
  ))
  with check (exists (
    select 1 from public.classes c
    where c.id = class_id and c.school_id = public.my_school_id()
  ));
