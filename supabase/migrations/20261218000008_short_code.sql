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
