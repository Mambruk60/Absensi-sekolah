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
