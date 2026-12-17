import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(url && key);

/**
 * Client Supabase browser. Saat env belum diisi, client tetap dibuat
 * dengan placeholder agar import tidak gagal; halaman menampilkan
 * panduan konfigurasi sebelum memakai client ini.
 */
export const supabase = createClient(
  url ?? "https://placeholder.supabase.co",
  key ?? "placeholder-key"
);
