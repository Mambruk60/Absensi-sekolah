// ============================================================
// submit-attendance
// Edge function: validasi QR + GPS + selfie, lalu simpan absensi.
// Semua validasi dilakukan di server; aplikasi hanya pengirim data.
// Setiap penolakan dicatat di attendance_attempts untuk diagnosa.
//
// Body JSON:
//   {
//     token: string,          // token QR dari sesi
//     latitude: number,
//     longitude: number,
//     accuracy: number,       // akurasi GPS (meter)
//     device_id: string,      // Android ID
//     selfie_base64: string   // JPEG base64 (tanpa prefix data:)
//   }
//
// Respons sukses: { ok: true, status, session_label, checked_at }
// Respons gagal : { error: "<KODE>", message: "<pesan manusia>" }
// ============================================================

import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MAX_ACCURACY_M = 50; // akurasi GPS maksimum yang diterima
const MAX_SELFIE_BYTES = 2 * 1024 * 1024; // 2 MB setelah decode

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function fail(code: string, message: string, status = 400): Response {
  return json({ error: code, message }, status);
}

// Jarak dua koordinat dalam meter (haversine).
function distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// Jam lokal (HH:MM) di zona waktu sekolah.
function localTime(timezone: string, date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const h = parts.find((p) => p.type === "hour")?.value ?? "00";
  const m = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${h}:${m}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return fail("METHOD", "Gunakan POST", 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  // Client dengan JWT pengguna (untuk identitas) & service role (untuk tulis).
  const authHeader = req.headers.get("Authorization") ?? "";
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const admin = createClient(supabaseUrl, serviceKey);

  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) {
    return fail("UNAUTHORIZED", "Silakan login ulang", 401);
  }
  const userId = userData.user.id;

  // Konteks untuk log penolakan.
  const attemptCtx: {
    schoolId: string | null;
    sessionId: string | null;
    distance: number | null;
  } = { schoolId: null, sessionId: null, distance: null };

  /** Catat penolakan (best effort, tidak boleh menggagalkan respons). */
  async function reject(code: string, message: string, status = 400): Promise<Response> {
    try {
      await admin.from("attendance_attempts").insert({
        school_id: attemptCtx.schoolId,
        student_id: userId,
        session_id: attemptCtx.sessionId,
        code,
        distance_m: attemptCtx.distance,
      });
    } catch {
      // abaikan kegagalan logging
    }
    return fail(code, message, status);
  }

  // ---------- Parse body ----------
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail("BAD_BODY", "Format data tidak valid");
  }
  const token = typeof body.token === "string" ? body.token : "";
  const latitude = Number(body.latitude);
  const longitude = Number(body.longitude);
  const accuracy = Number(body.accuracy ?? 999);
  const deviceId = typeof body.device_id === "string" ? body.device_id : "";
  const selfieBase64 = typeof body.selfie_base64 === "string" ? body.selfie_base64 : "";

  if (!token || !deviceId || !selfieBase64) {
    return fail("MISSING", "Data absen tidak lengkap");
  }
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return fail("NO_GPS", "Lokasi tidak terbaca. Aktifkan GPS lalu coba lagi.");
  }
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return fail("GPS_INVALID", "Koordinat GPS tidak valid.");
  }
  if (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > MAX_ACCURACY_M) {
    return fail("GPS_INACCURATE", "Akurasi GPS terlalu rendah. Tunggu sinyal membaik.");
  }

  const selfieBytes = Math.floor((selfieBase64.length * 3) / 4);
  if (selfieBytes > MAX_SELFIE_BYTES) {
    return fail("SELFIE_TOO_LARGE", "Foto terlalu besar");
  }

  // ---------- Profil & sekolah ----------
  const { data: profile } = await admin
    .from("profiles")
    .select("id, school_id, role, is_active, full_name")
    .eq("id", userId)
    .single();

  attemptCtx.schoolId = profile?.school_id ?? null;

  if (!profile || !profile.school_id) {
    return fail("NO_PROFILE", "Akun belum terhubung ke sekolah", 403);
  }
  if (!profile.is_active) {
    return await reject("INACTIVE", "Akun dinonaktifkan", 403);
  }
  if (profile.role !== "siswa") {
    return await reject(
      "FORBIDDEN_ROLE",
      "Akun staf tidak bisa absen lewat QR. Absensi staf dicatat manual oleh admin.",
      403
    );
  }

  const { data: school } = await admin
    .from("schools")
    .select("id, latitude, longitude, radius_m, timezone, checkin_late")
    .eq("id", profile.school_id)
    .single();

  if (!school || school.latitude == null || school.longitude == null) {
    return await reject("NO_SCHOOL_LOCATION", "Lokasi sekolah belum diatur oleh admin");
  }

  // ---------- Validasi token QR & sesi ----------
  // Token berganti tiap 30 detik; token sebelumnya tetap diterima
  // sebentar agar siswa yang scan tepat saat rotasi tidak ditolak.
  // Kode cadangan 6 digit (saat layar QR mati) dicari lewat short_code.
  const TOKEN_TTL_MS = 3 * 60 * 1000;
  const isShortCode = /^\d{6}$/.test(token);
  if (!isShortCode && !/^[A-Za-z0-9-]{8,80}$/.test(token)) {
    return fail("QR_INVALID", "QR tidak dikenali");
  }
  const nowIso = new Date().toISOString();
  const tokenSelect =
    "session_id, token, prev_token, updated_at, attendance_sessions!inner(id, school_id, type, label, direction, class_id, class_ids, starts_at, ends_at, is_active)";
  const tokenQuery = admin.from("session_tokens").select(tokenSelect);
  const { data: tokenRows } = isShortCode
    ? await tokenQuery.eq("short_code", token).limit(1)
    : await tokenQuery.or(`token.eq.${token},prev_token.eq.${token}`).limit(1);

  const tokenRow = tokenRows?.[0];
  const session = (tokenRow as any)?.attendance_sessions;
  if (!tokenRow || !session) {
    return fail("QR_INVALID", "QR tidak dikenali");
  }
  attemptCtx.sessionId = session.id;
  if (Date.now() - new Date(tokenRow.updated_at).getTime() > TOKEN_TTL_MS) {
    return await reject("QR_EXPIRED", "QR sudah kedaluwarsa. Scan ulang QR terbaru.");
  }
  if (session.school_id !== profile.school_id) {
    return await reject("WRONG_SCHOOL", "QR bukan untuk sekolahmu", 403);
  }
  const nowMs = Date.now();
  if (
    !session.is_active ||
    nowMs < Date.parse(session.starts_at) ||
    nowMs > Date.parse(session.ends_at)
  ) {
    return await reject("SESSION_CLOSED", "Sesi absensi sudah berakhir");
  }

  // Sesi mapel hanya untuk anggota salah satu kelas yang digabung.
  const sessionClassIds: string[] =
    Array.isArray(session.class_ids) && session.class_ids.length > 0
      ? session.class_ids
      : session.class_id
        ? [session.class_id]
        : [];
  if (session.type === "mapel" && sessionClassIds.length > 0) {
    const { data: membership } = await admin
      .from("class_members")
      .select("id")
      .in("class_id", sessionClassIds)
      .eq("student_id", userId)
      .maybeSingle();
    if (!membership) {
      return await reject("NOT_MEMBER", "Kamu bukan anggota kelas untuk sesi ini", 403);
    }
  }

  // ---------- Geofence ----------
  const distance = distanceMeters(latitude, longitude, school.latitude, school.longitude);
  attemptCtx.distance = Math.round(distance * 10) / 10;
  if (distance > school.radius_m) {
    return await reject(
      "OUT_OF_RANGE",
      `Kamu berada ${Math.round(distance)} m dari sekolah (maks ${school.radius_m} m)`
    );
  }

  // ---------- Device binding (1 akun = 1 HP) ----------
  const { data: devices } = await admin
    .from("devices")
    .select("id, device_id")
    .eq("profile_id", userId);

  if (!devices || devices.length === 0) {
    const { error: devErr } = await admin
      .from("devices")
      .insert({ profile_id: userId, device_id: deviceId, label: "Android" });
    if (devErr) {
      return await reject("DEVICE_TAKEN", "Perangkat ini sudah dipakai akun lain", 403);
    }
  } else if (!devices.some((d) => d.device_id === deviceId)) {
    return await reject(
      "WRONG_DEVICE",
      "Absen hanya bisa dari HP yang terdaftar. Hubungi admin.",
      403
    );
  } else {
    await admin.from("devices").update({ last_seen_at: nowIso }).eq("profile_id", userId);
  }

  // ---------- Cegah absen ganda ----------
  const { data: existing } = await admin
    .from("attendance_records")
    .select("id")
    .eq("session_id", session.id)
    .eq("student_id", userId)
    .maybeSingle();
  if (existing) {
    return await reject("ALREADY", "Kamu sudah absen di sesi ini");
  }

  // ---------- Status hadir / terlambat ----------
  let status: "hadir" | "terlambat" = "hadir";
  if (session.type === "gerbang" && session.direction === "masuk") {
    const current = localTime(school.timezone);
    const late = school.checkin_late.slice(0, 5); // "07:15"
    if (current > late) status = "terlambat";
  }

  // ---------- Upload selfie ----------
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: school.timezone,
  }).format(new Date());
  const path = `${profile.school_id}/${userId}/${date}-${crypto.randomUUID()}.jpg`;

  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(selfieBase64), (c) => c.charCodeAt(0));
  } catch {
    return await reject("SELFIE_INVALID", "Foto tidak valid. Ambil selfie ulang.");
  }
  const isJpeg =
    bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!isJpeg || bytes.length < 100) {
    return await reject("SELFIE_INVALID", "Foto tidak valid. Ambil selfie ulang.");
  }

  const { error: uploadError } = await admin.storage
    .from("selfies")
    .upload(path, bytes, { contentType: "image/jpeg", upsert: false });
  if (uploadError) {
    return await reject("UPLOAD", "Gagal menyimpan foto. Coba lagi.", 500);
  }

  // ---------- Simpan kehadiran ----------
  const { error: insertError } = await admin.from("attendance_records").insert({
    session_id: session.id,
    student_id: userId,
    status,
    method: "qr",
    checked_at: nowIso,
    latitude,
    longitude,
    distance_m: attemptCtx.distance,
    selfie_path: path,
  });

  if (insertError) {
    // Jangan tinggalkan selfie yatim di storage.
    await admin.storage.from("selfies").remove([path]);
    if (insertError.code === "23505") {
      return await reject("ALREADY", "Kamu sudah absen di sesi ini");
    }
    return await reject("SAVE", "Gagal menyimpan absensi", 500);
  }

  return json({
    ok: true,
    status,
    session_label: session.label,
    checked_at: nowIso,
  });
});
