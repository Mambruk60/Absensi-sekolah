-- ============================================================
-- SETUP LENGKAP SUPABASE - jalankan SEKALI di SQL Editor
-- (di-generate dari supabase/migrations/*.sql + seed.sql)
-- ============================================================


-- ======================== 20261218000001_init.sql ========================
-- ============================================================
-- 0001 - Skema inti sistem absensi sekolah
-- Prinsip: setiap tabel operasional membawa school_id agar
-- siap dipakai multi-sekolah walau tahap awal 1 sekolah.
-- ============================================================

-- ---------- Tipe enum ----------
create type public.user_role         as enum ('admin', 'guru', 'siswa');
create type public.session_type      as enum ('gerbang', 'mapel');
create type public.attendance_status as enum ('hadir', 'terlambat', 'izin', 'sakit', 'alfa');
create type public.attendance_method as enum ('qr', 'manual');
create type public.leave_type        as enum ('izin', 'sakit');
create type public.request_status    as enum ('pending', 'approved', 'rejected');

-- ---------- Sekolah ----------
create table public.schools (
  id             uuid primary key default gen_random_uuid(),
  name           text not null,
  address        text,
  latitude       double precision,
  longitude      double precision,
  radius_m       integer not null default 150,
  timezone       text not null default 'Asia/Jakarta',
  checkin_start  time not null default '06:30',
  checkin_late   time not null default '07:15',
  checkin_close  time not null default '09:00',
  checkout_start time not null default '13:00',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- ---------- Profil pengguna (1:1 dengan auth.users) ----------
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  school_id  uuid references public.schools (id) on delete set null,
  role       public.user_role not null default 'siswa',
  full_name  text not null,
  nis        text, -- nomor induk siswa
  nip        text, -- nomor induk guru/pegawai
  phone      text,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index profiles_nis_unique on public.profiles (school_id, nis) where nis is not null;
create unique index profiles_nip_unique on public.profiles (school_id, nip) where nip is not null;
create index profiles_school_role on public.profiles (school_id, role);

-- ---------- Kelas ----------
create table public.classes (
  id                  uuid primary key default gen_random_uuid(),
  school_id           uuid not null references public.schools (id) on delete cascade,
  name                text not null, -- contoh: "X IPA 1"
  grade               integer,       -- 10, 11, 12
  homeroom_teacher_id uuid references public.profiles (id) on delete set null,
  academic_year       text not null default '2026/2027',
  created_at          timestamptz not null default now(),
  unique (school_id, name, academic_year)
);

create table public.class_members (
  id         uuid primary key default gen_random_uuid(),
  class_id   uuid not null references public.classes (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (class_id, student_id)
);
create index class_members_student on public.class_members (student_id);

-- ---------- Mata pelajaran & penugasan guru ----------
create table public.subjects (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references public.schools (id) on delete cascade,
  name       text not null,
  code       text,
  created_at timestamptz not null default now(),
  unique (school_id, name)
);

create table public.teaching_assignments (
  id         uuid primary key default gen_random_uuid(),
  class_id   uuid not null references public.classes (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (class_id, subject_id, teacher_id)
);

-- ---------- Sesi absensi ----------
-- Satu baris = satu jendela absensi.
--  * type 'gerbang' : QR di gerbang, dibuka pagi (masuk) & siang (pulang)
--  * type 'mapel'   : dibuka guru untuk satu pertemuan
create table public.attendance_sessions (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null references public.schools (id) on delete cascade,
  type         public.session_type not null,
  label        text not null, -- "Masuk", "Pulang", "Matematika X IPA 1"
  class_id     uuid references public.classes (id) on delete set null,
  subject_id   uuid references public.subjects (id) on delete set null,
  teacher_id   uuid references public.profiles (id) on delete set null,
  session_date date not null default current_date,
  starts_at    timestamptz not null default now(),
  ends_at      timestamptz not null,
  is_active    boolean not null default true,
  created_by   uuid references public.profiles (id),
  created_at   timestamptz not null default now()
);
create index attendance_sessions_lookup on public.attendance_sessions (school_id, session_date, type);

-- Token QR dipisah dari tabel sesi supaya siswa TIDAK bisa
-- membaca token lewat API; token hanya divalidasi di server.
create table public.session_tokens (
  session_id uuid primary key references public.attendance_sessions (id) on delete cascade,
  token      text not null unique,
  updated_at timestamptz not null default now()
);

-- ---------- Catatan kehadiran ----------
create table public.attendance_records (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references public.attendance_sessions (id) on delete cascade,
  student_id  uuid not null references public.profiles (id) on delete cascade,
  status      public.attendance_status not null,
  method      public.attendance_method not null default 'qr',
  checked_at  timestamptz not null default now(),
  latitude    double precision,
  longitude   double precision,
  distance_m  double precision,
  selfie_path text,
  marked_by   uuid references public.profiles (id),
  notes       text,
  created_at  timestamptz not null default now(),
  unique (session_id, student_id)
);
create index attendance_records_student on public.attendance_records (student_id, checked_at);
create index attendance_records_session on public.attendance_records (session_id);

-- ---------- Perangkat (1 akun = 1 HP) ----------
create table public.devices (
  id           uuid primary key default gen_random_uuid(),
  profile_id   uuid not null references public.profiles (id) on delete cascade,
  device_id    text not null,
  label        text,
  last_seen_at timestamptz,
  created_at   timestamptz not null default now(),
  unique (profile_id, device_id),
  unique (device_id)
);

-- ---------- Izin / sakit ----------
create table public.leave_requests (
  id              uuid primary key default gen_random_uuid(),
  student_id      uuid not null references public.profiles (id) on delete cascade,
  type            public.leave_type not null,
  start_date      date not null,
  end_date        date not null,
  reason          text,
  attachment_path text,
  status          public.request_status not null default 'pending',
  reviewed_by     uuid references public.profiles (id),
  reviewed_at     timestamptz,
  created_at      timestamptz not null default now(),
  check (end_date >= start_date)
);
create index leave_requests_student on public.leave_requests (student_id, status);

-- ---------- Hari libur ----------
create table public.holidays (
  id        uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  date      date not null,
  name      text not null,
  unique (school_id, date)
);

-- ---------- Audit log ----------
create table public.audit_logs (
  id         bigint generated always as identity primary key,
  actor_id   uuid references public.profiles (id),
  action     text not null, -- insert | update | delete
  table_name text not null,
  record_id  uuid,
  old_data   jsonb,
  new_data   jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_record on public.audit_logs (table_name, record_id);

-- ---------- Trigger updated_at ----------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger schools_touch
  before update on public.schools
  for each row execute function public.touch_updated_at();

create trigger profiles_touch
  before update on public.profiles
  for each row execute function public.touch_updated_at();


-- ======================== 20261218000002_functions_rls.sql ========================
-- ============================================================
-- 0002 - Fungsi bantu, trigger profil, dan Row Level Security
-- ============================================================

-- ---------- Fungsi bantu (security definer agar tidak rekursi RLS) ----------
create or replace function public.my_school_id()
returns uuid
language sql stable security definer set search_path = public
as $$ select school_id from public.profiles where id = auth.uid() $$;

create or replace function public.my_role()
returns public.user_role
language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid() $$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$ select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false) $$;

create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = public
as $$ select coalesce((select role in ('admin', 'guru') from public.profiles where id = auth.uid()), false) $$;

-- ---------- Profil otomatis saat user baru dibuat ----------
-- Role SELALU 'siswa' sebagai default aman; admin menaikkan role
-- lewat webapp. Ini mencegah eskalasi hak akses lewat metadata.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    'siswa'
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Proteksi kolom sensitif profil ----------
-- Pengguna biasa hanya boleh mengubah nama/HP miliknya; role,
-- sekolah, NIS, dan status aktif hanya bisa diubah admin.
create or replace function public.protect_profile_columns()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if coalesce(auth.role(), '') = 'service_role' or public.is_admin() then
    return new;
  end if;
  new.role      := old.role;
  new.school_id := old.school_id;
  new.is_active := old.is_active;
  new.nis       := old.nis;
  new.nip       := old.nip;
  return new;
end $$;

create trigger profiles_protect
  before update on public.profiles
  for each row execute function public.protect_profile_columns();

-- ---------- Audit log untuk koreksi kehadiran ----------
create or replace function public.log_attendance_change()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    insert into public.audit_logs (actor_id, action, table_name, record_id, old_data, new_data)
    values (auth.uid(), 'update', tg_table_name, new.id, to_jsonb(old), to_jsonb(new));
    return new;
  elsif tg_op = 'DELETE' then
    insert into public.audit_logs (actor_id, action, table_name, record_id, old_data, new_data)
    values (auth.uid(), 'delete', tg_table_name, old.id, to_jsonb(old), null);
    return old;
  end if;
  return null;
end $$;

create trigger attendance_records_audit
  after update or delete on public.attendance_records
  for each row execute function public.log_attendance_change();

-- ============================================================
-- RLS
-- ============================================================

alter table public.schools              enable row level security;
alter table public.profiles             enable row level security;
alter table public.classes              enable row level security;
alter table public.class_members        enable row level security;
alter table public.subjects             enable row level security;
alter table public.teaching_assignments enable row level security;
alter table public.attendance_sessions  enable row level security;
alter table public.session_tokens       enable row level security;
alter table public.attendance_records   enable row level security;
alter table public.devices              enable row level security;
alter table public.leave_requests       enable row level security;
alter table public.holidays             enable row level security;
alter table public.audit_logs           enable row level security;

-- ---------- schools ----------
create policy "schools_select_own" on public.schools
  for select to authenticated
  using (id = public.my_school_id());

create policy "schools_update_admin" on public.schools
  for update to authenticated
  using (public.is_admin() and id = public.my_school_id())
  with check (id = public.my_school_id());

-- ---------- profiles ----------
create policy "profiles_select_same_school" on public.profiles
  for select to authenticated
  using (id = auth.uid() or school_id = public.my_school_id());

create policy "profiles_update_self" on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

create policy "profiles_update_admin" on public.profiles
  for update to authenticated
  using (public.is_admin() and school_id = public.my_school_id())
  with check (school_id = public.my_school_id());

-- ---------- classes ----------
create policy "classes_select_same_school" on public.classes
  for select to authenticated
  using (school_id = public.my_school_id());

create policy "classes_admin_all" on public.classes
  for all to authenticated
  using (public.is_admin() and school_id = public.my_school_id())
  with check (school_id = public.my_school_id());

-- ---------- class_members ----------
create policy "class_members_select_same_school" on public.class_members
  for select to authenticated
  using (exists (
    select 1 from public.classes c
    where c.id = class_id and c.school_id = public.my_school_id()
  ));

create policy "class_members_admin_all" on public.class_members
  for all to authenticated
  using (public.is_admin() and exists (
    select 1 from public.classes c
    where c.id = class_id and c.school_id = public.my_school_id()
  ))
  with check (exists (
    select 1 from public.classes c
    where c.id = class_id and c.school_id = public.my_school_id()
  ));

-- ---------- subjects ----------
create policy "subjects_select_same_school" on public.subjects
  for select to authenticated
  using (school_id = public.my_school_id());

create policy "subjects_admin_all" on public.subjects
  for all to authenticated
  using (public.is_admin() and school_id = public.my_school_id())
  with check (school_id = public.my_school_id());

-- ---------- teaching_assignments ----------
create policy "teaching_assignments_select_same_school" on public.teaching_assignments
  for select to authenticated
  using (exists (
    select 1 from public.classes c
    where c.id = class_id and c.school_id = public.my_school_id()
  ));

create policy "teaching_assignments_admin_all" on public.teaching_assignments
  for all to authenticated
  using (public.is_admin() and exists (
    select 1 from public.classes c
    where c.id = class_id and c.school_id = public.my_school_id()
  ))
  with check (exists (
    select 1 from public.classes c
    where c.id = class_id and c.school_id = public.my_school_id()
  ));

-- ---------- attendance_sessions ----------
create policy "sessions_select_same_school" on public.attendance_sessions
  for select to authenticated
  using (school_id = public.my_school_id());

create policy "sessions_staff_insert" on public.attendance_sessions
  for insert to authenticated
  with check (public.is_staff() and school_id = public.my_school_id());

create policy "sessions_owner_or_admin_update" on public.attendance_sessions
  for update to authenticated
  using (school_id = public.my_school_id() and (public.is_admin() or teacher_id = auth.uid()))
  with check (school_id = public.my_school_id());

create policy "sessions_admin_delete" on public.attendance_sessions
  for delete to authenticated
  using (public.is_admin() and school_id = public.my_school_id());

-- ---------- session_tokens ----------
-- Hanya staf yang boleh membaca/menulis token (untuk menampilkan QR).
-- Siswa tidak pernah bisa membaca token.
create policy "session_tokens_staff_all" on public.session_tokens
  for all to authenticated
  using (public.is_staff() and exists (
    select 1 from public.attendance_sessions s
    where s.id = session_id and s.school_id = public.my_school_id()
  ))
  with check (public.is_staff() and exists (
    select 1 from public.attendance_sessions s
    where s.id = session_id and s.school_id = public.my_school_id()
  ));

-- ---------- attendance_records ----------
create policy "records_select_own_or_staff" on public.attendance_records
  for select to authenticated
  using (
    student_id = auth.uid()
    or (public.is_staff() and exists (
      select 1 from public.attendance_sessions s
      where s.id = session_id and s.school_id = public.my_school_id()
    ))
  );

-- Absen QR TIDAK lewat RLS: dilakukan edge function dengan service role.
-- Guru piket boleh mencatat manual:
create policy "records_staff_insert_manual" on public.attendance_records
  for insert to authenticated
  with check (
    public.is_staff()
    and method = 'manual'
    and marked_by = auth.uid()
    and exists (
      select 1 from public.attendance_sessions s
      where s.id = session_id and s.school_id = public.my_school_id()
    )
  );

create policy "records_staff_update" on public.attendance_records
  for update to authenticated
  using (public.is_staff() and exists (
    select 1 from public.attendance_sessions s
    where s.id = session_id and s.school_id = public.my_school_id()
  ))
  with check (exists (
    select 1 from public.attendance_sessions s
    where s.id = session_id and s.school_id = public.my_school_id()
  ));

create policy "records_admin_delete" on public.attendance_records
  for delete to authenticated
  using (public.is_admin() and exists (
    select 1 from public.attendance_sessions s
    where s.id = session_id and s.school_id = public.my_school_id()
  ));

-- ---------- devices ----------
create policy "devices_select_own_or_admin" on public.devices
  for select to authenticated
  using (profile_id = auth.uid() or public.is_admin());

create policy "devices_insert_own" on public.devices
  for insert to authenticated
  with check (profile_id = auth.uid());

create policy "devices_update_own" on public.devices
  for update to authenticated
  using (profile_id = auth.uid() or public.is_admin())
  with check (profile_id = auth.uid() or public.is_admin());

create policy "devices_delete_admin" on public.devices
  for delete to authenticated
  using (public.is_admin());

-- ---------- leave_requests ----------
create policy "leave_select_own_or_staff" on public.leave_requests
  for select to authenticated
  using (
    student_id = auth.uid()
    or (public.is_staff() and exists (
      select 1 from public.profiles p
      where p.id = student_id and p.school_id = public.my_school_id()
    ))
  );

create policy "leave_insert_own" on public.leave_requests
  for insert to authenticated
  with check (student_id = auth.uid() and status = 'pending');

create policy "leave_update_own_pending" on public.leave_requests
  for update to authenticated
  using (student_id = auth.uid() and status = 'pending')
  with check (student_id = auth.uid() and status = 'pending');

create policy "leave_review_staff" on public.leave_requests
  for update to authenticated
  using (public.is_staff() and exists (
    select 1 from public.profiles p
    where p.id = student_id and p.school_id = public.my_school_id()
  ))
  with check (true);

create policy "leave_admin_delete" on public.leave_requests
  for delete to authenticated
  using (public.is_admin());

-- ---------- holidays ----------
create policy "holidays_select_same_school" on public.holidays
  for select to authenticated
  using (school_id = public.my_school_id());

create policy "holidays_admin_all" on public.holidays
  for all to authenticated
  using (public.is_admin() and school_id = public.my_school_id())
  with check (school_id = public.my_school_id());

-- ---------- audit_logs ----------
create policy "audit_select_admin" on public.audit_logs
  for select to authenticated
  using (public.is_admin());
-- Insert hanya dari trigger security definer (tidak ada policy insert).


-- ======================== 20261218000003_storage.sql ========================
-- ============================================================
-- 0003 - Storage: bucket foto selfie & lampiran izin
-- Konvensi path:
--   selfies          : {school_id}/{student_id}/{yyyy-mm-dd}-{uuid}.jpg
--   leave-attachments: {school_id}/{student_id}/{uuid}.{ext}
-- Selfie diunggah lewat edge function (service role) setelah
-- validasi QR + GPS, jadi siswa TIDAK punya izin upload langsung.
-- ============================================================

insert into storage.buckets (id, name, public)
values ('selfies', 'selfies', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('leave-attachments', 'leave-attachments', false)
on conflict (id) do nothing;

-- ---------- selfies ----------
-- Staf sekolah boleh melihat selfie sekolahnya.
create policy "selfies_staff_read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'selfies'
    and public.is_staff()
    and (storage.foldername(name))[1] = public.my_school_id()::text
  );

-- Siswa boleh melihat selfie miliknya sendiri.
create policy "selfies_owner_read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'selfies'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

-- ---------- leave-attachments ----------
-- Siswa mengunggah surat izin ke foldernya sendiri.
create policy "leave_attachments_student_insert"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'leave-attachments'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

create policy "leave_attachments_owner_read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'leave-attachments'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

create policy "leave_attachments_staff_read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'leave-attachments'
    and public.is_staff()
    and (storage.foldername(name))[1] = public.my_school_id()::text
  );

create policy "leave_attachments_admin_delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'leave-attachments'
    and public.is_admin()
    and (storage.foldername(name))[1] = public.my_school_id()::text
  );


-- ======================== 20261218000004_realtime.sql ========================
-- ============================================================
-- 0004 - Realtime untuk monitoring sesi absensi.
-- Halaman QR di webapp berlangganan perubahan
-- attendance_records secara langsung.
-- ============================================================

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'attendance_records'
  ) then
    alter publication supabase_realtime add table public.attendance_records;
  end if;
end $$;


-- ======================== 20261218000005_semester_schedule.sql ========================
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


-- ======================== 20261218000006_school_defaults.sql ========================
-- ============================================================
-- 0006 - school_id otomatis saat insert dari aplikasi
-- Memakai profil pemanggil (auth.uid) sehingga insert dari
-- webapp tidak perlu mengirim school_id manual, dan RLS
-- with-check tetap valid. Insert service role/seed tetap
-- mengirim school_id eksplisit.
-- ============================================================

alter table public.classes             alter column school_id set default public.my_school_id();
alter table public.subjects            alter column school_id set default public.my_school_id();
alter table public.semesters           alter column school_id set default public.my_school_id();
alter table public.holidays            alter column school_id set default public.my_school_id();
alter table public.attendance_sessions alter column school_id set default public.my_school_id();


-- ======================== 20261218000007_audit_hardening.sql ========================
-- ============================================================
-- 0007 - Hardening hasil audit + fitur ambil alih & log penolakan
-- ============================================================

-- ---------- 1. rotate_session_token: batasi ke sekolah pemanggil ----------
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
  if not exists (
    select 1 from public.attendance_sessions s
    where s.id = p_session_id and s.school_id = public.my_school_id()
  ) then
    raise exception 'Sesi tidak ditemukan di sekolahmu';
  end if;
  if p_token !~ '^[A-Za-z0-9-]{8,80}$' then
    raise exception 'Token tidak valid';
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

-- ---------- 2. Ambil alih sesi oleh staf sekolah ----------
create or replace function public.takeover_session(p_session_id uuid, p_teacher_id uuid)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  v_school uuid;
begin
  if not public.is_staff() then
    raise exception 'Hanya staf sekolah';
  end if;
  select school_id into v_school from public.attendance_sessions where id = p_session_id;
  if v_school is null or v_school <> public.my_school_id() then
    raise exception 'Sesi bukan milik sekolahmu';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = p_teacher_id and p.school_id = v_school and p.is_active
  ) then
    raise exception 'Guru tidak ditemukan di sekolah ini';
  end if;
  update public.attendance_sessions
     set teacher_id = p_teacher_id
   where id = p_session_id and is_active
  returning true into strict p_teacher_id; -- hanya untuk memastikan 1 baris
  return true;
exception
  when no_data_found then
    return false;
end $$;

grant execute on function public.takeover_session(uuid, uuid) to authenticated;

-- ---------- 3. Log percobaan absen yang ditolak ----------
create table public.attendance_attempts (
  id         bigint generated always as identity primary key,
  school_id  uuid references public.schools (id) on delete cascade,
  student_id uuid references public.profiles (id) on delete set null,
  session_id uuid references public.attendance_sessions (id) on delete set null,
  code       text not null, -- QR_INVALID, OUT_OF_RANGE, GPS_INACCURATE, ...
  distance_m double precision,
  created_at timestamptz not null default now()
);
create index attendance_attempts_day on public.attendance_attempts (school_id, created_at desc);

alter table public.attendance_attempts enable row level security;

create policy "attempts_staff_read" on public.attendance_attempts
  for select to authenticated
  using (public.is_staff() and school_id = public.my_school_id());
-- Insert hanya oleh edge function (service role).

-- ---------- 4. Satu perangkat per akun (cegah race device binding) ----------
create unique index devices_one_per_profile on public.devices (profile_id);

-- ---------- 5. Schedules: pastikan semester/mapel/guru satu sekolah ----------
drop policy if exists "schedules_admin_all" on public.schedules;
create policy "schedules_admin_all" on public.schedules
  for all to authenticated
  using (
    public.is_admin()
    and exists (select 1 from public.classes c where c.id = class_id and c.school_id = public.my_school_id())
    and exists (select 1 from public.semesters s where s.id = semester_id and s.school_id = public.my_school_id())
    and exists (select 1 from public.subjects sub where sub.id = subject_id and sub.school_id = public.my_school_id())
    and (teacher_id is null or exists (select 1 from public.profiles p where p.id = teacher_id and p.school_id = public.my_school_id()))
  )
  with check (
    exists (select 1 from public.classes c where c.id = class_id and c.school_id = public.my_school_id())
    and exists (select 1 from public.semesters s where s.id = semester_id and s.school_id = public.my_school_id())
    and exists (select 1 from public.subjects sub where sub.id = subject_id and sub.school_id = public.my_school_id())
    and (teacher_id is null or exists (select 1 from public.profiles p where p.id = teacher_id and p.school_id = public.my_school_id()))
  );

-- ---------- 6. Constraint koordinat & jam sekolah ----------
alter table public.schools
  add constraint schools_lat_range check (latitude is null or latitude between -90 and 90),
  add constraint schools_lon_range check (longitude is null or longitude between -180 and 180),
  add constraint schools_radius_positive check (radius_m > 0),
  add constraint schools_time_order check (
    checkin_start < checkin_late
    and checkin_late < checkin_close
    and checkout_start < checkout_end
  );

-- ---------- 7. Batas bucket lampiran (cegah unggahan sembarang) ----------
update storage.buckets
   set file_size_limit = 5242880, -- 5 MB
       allowed_mime_types = array['image/jpeg','image/png','image/webp']
 where id in ('leave-attachments', 'selfies');


-- ======================== 20261218000008_short_code.sql ========================
-- ============================================================
-- 0008 - Kode cadangan 6 digit per sesi
-- Dipakai saat proyektor/layar QR mati: guru menuliskan kode
-- pendek di papan, siswa memasukkannya di APK.
-- Kode diganti bersama token QR (rotasi yang sama) dan punya
-- masa berlaku yang sama di edge function.
-- ============================================================

alter table public.session_tokens add column short_code text;

create unique index session_tokens_short_code_unique
  on public.session_tokens (short_code)
  where short_code is not null;

drop function if exists public.rotate_session_token(uuid, text);

create or replace function public.rotate_session_token(p_session_id uuid, p_token text)
returns text -- kode cadangan 6 digit yang baru
language plpgsql security definer set search_path = public
as $$
declare
  v_old  text;
  v_code text;
  v_try  int := 0;
begin
  if not public.is_staff() then
    raise exception 'Hanya staf yang bisa menampilkan QR';
  end if;
  if not exists (
    select 1 from public.attendance_sessions s
    where s.id = p_session_id and s.school_id = public.my_school_id()
  ) then
    raise exception 'Sesi tidak ditemukan di sekolahmu';
  end if;
  if p_token !~ '^[A-Za-z0-9-]{8,80}$' then
    raise exception 'Token tidak valid';
  end if;

  -- Kode 6 digit unik antar sesi (retry bila kebetulan bentrok).
  loop
    v_try := v_try + 1;
    v_code := lpad((floor(random() * 1000000))::int::text, 6, '0');
    exit when not exists (
      select 1 from public.session_tokens
      where short_code = v_code and session_id <> p_session_id
    );
    if v_try > 20 then
      raise exception 'Gagal membuat kode cadangan, coba lagi';
    end if;
  end loop;

  select token into v_old from public.session_tokens where session_id = p_session_id;
  if v_old is null then
    insert into public.session_tokens (session_id, token, short_code)
    values (p_session_id, p_token, v_code);
  else
    update public.session_tokens
       set prev_token = v_old,
           token      = p_token,
           short_code = v_code,
           updated_at = now()
     where session_id = p_session_id;
  end if;

  return v_code;
end $$;

grant execute on function public.rotate_session_token(uuid, text) to authenticated;

-- ======================== seed.sql ========================
-- ============================================================
-- Seed data awal (dijalankan setelah migrations)
-- Akun pengguna demo dibuat lewat script: scripts/seed-users.mjs
-- ============================================================

-- Sekolah contoh (koordinat WAJIB diisi admin lewat webapp).
insert into public.schools (id, name, address)
values (
  '11111111-1111-1111-1111-111111111111',
  'SMA Contoh Nusantara',
  'Jl. Pendidikan No. 1, Indonesia'
)
on conflict (id) do nothing;

insert into public.classes (school_id, name, grade, academic_year)
values
  ('11111111-1111-1111-1111-111111111111', 'X IPA 1', 10, '2026/2027'),
  ('11111111-1111-1111-1111-111111111111', 'X IPS 1', 10, '2026/2027'),
  ('11111111-1111-1111-1111-111111111111', 'XI IPA 1', 11, '2026/2027')
on conflict do nothing;

insert into public.subjects (school_id, name, code)
values
  ('11111111-1111-1111-1111-111111111111', 'Matematika', 'MTK'),
  ('11111111-1111-1111-1111-111111111111', 'Bahasa Indonesia', 'BIN'),
  ('11111111-1111-1111-1111-111111111111', 'Bahasa Inggris', 'BIG'),
  ('11111111-1111-1111-1111-111111111111', 'Fisika', 'FIS'),
  ('11111111-1111-1111-1111-111111111111', 'Informatika', 'INF')
on conflict do nothing;
