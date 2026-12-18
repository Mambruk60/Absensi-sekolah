import { createClient } from "@supabase/supabase-js";

/**
 * Ambil pesan error asli dari edge function.
 * FunctionsClient melempar FunctionsHttpError (data: null) untuk respons
 * non-2xx; body JSON-nya ada di `error.context` (Response) dan harus
 * di-parse manual agar pesan function tidak hilang.
 */
export async function getFunctionErrorMessage(
  error: unknown,
  data: unknown
): Promise<string> {
  const payload = data as Record<string, unknown> | null;
  if (payload && typeof payload.message === "string") return payload.message;

  const context = (error as { context?: unknown } | null)?.context;
  if (context instanceof Response) {
    try {
      const body = (await context.clone().json()) as Record<string, unknown>;
      if (typeof body.message === "string") return body.message;
    } catch {
      // body bukan JSON - pakai pesan generik di bawah
    }
  }
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === "string" && message
    ? message
    : "Gagal memproses permintaan";
}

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
