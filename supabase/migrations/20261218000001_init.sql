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
