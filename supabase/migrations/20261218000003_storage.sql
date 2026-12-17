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
