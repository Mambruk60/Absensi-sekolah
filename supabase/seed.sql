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
