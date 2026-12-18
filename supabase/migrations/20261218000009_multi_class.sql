-- ============================================================
-- 0009 - Sesi gabungan multi-kelas
-- class_id tetap menjadi kelas utama (kompatibel dengan kode
-- lama), class_ids berisi seluruh kelas yang digabung.
-- ============================================================

alter table public.attendance_sessions add column class_ids uuid[];

-- Backfill dari data lama
update public.attendance_sessions
   set class_ids = array[class_id]
 where class_id is not null and class_ids is null;

create index attendance_sessions_class_ids
  on public.attendance_sessions using gin (class_ids);
