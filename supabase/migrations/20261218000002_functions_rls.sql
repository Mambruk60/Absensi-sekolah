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
