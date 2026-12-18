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
