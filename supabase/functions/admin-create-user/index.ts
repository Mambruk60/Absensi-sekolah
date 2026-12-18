// ============================================================
// admin-create-user
// Membuat akun auth (siswa/guru) dari webapp admin.
// Pemanggil WAJIB admin sekolah; service role hanya dipakai
// di server untuk membuat user & mengisi profilnya.
//
// Body JSON:
//   { email, password, full_name, role: "siswa"|"guru",
//     nis?, nip?, phone?, class_id? }
// ============================================================

import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ ok: false, message: "Gunakan POST" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const admin = createClient(supabaseUrl, serviceKey);

  const { data: userData } = await userClient.auth.getUser();
  if (!userData.user) {
    return json({ ok: false, message: "Silakan login ulang" }, 401);
  }

  const { data: caller } = await admin
    .from("profiles")
    .select("role, school_id, is_active")
    .eq("id", userData.user.id)
    .single();

  if (!caller || caller.role !== "admin" || !caller.school_id) {
    return json(
      { ok: false, message: "Hanya admin sekolah yang boleh membuat akun" },
      403
    );
  }
  if (!caller.is_active) {
    return json({ ok: false, message: "Akun admin dinonaktifkan" }, 403);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, message: "Format data tidak valid" }, 400);
  }

  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const fullName = String(body.full_name ?? "").trim();
  const role = body.role === "guru" ? "guru" : "siswa";
  const cleanStr = (v: unknown): string | null =>
    typeof v === "string" && v.trim() ? v.trim() : null;
  const nis = cleanStr(body.nis);
  const nip = cleanStr(body.nip);
  const phone = cleanStr(body.phone);
  const classId = cleanStr(body.class_id);

  if (!email || !email.includes("@")) {
    return json({ ok: false, message: "Email tidak valid" }, 400);
  }
  if (password.length < 6) {
    return json({ ok: false, message: "Password minimal 6 karakter" }, 400);
  }
  if (!fullName) {
    return json({ ok: false, message: "Nama wajib diisi" }, 400);
  }

  // Validasi kelas & keunikan NIS/NIP SEBELUM membuat akun auth.
  if (classId) {
    if (role !== "siswa") {
      return json(
        { ok: false, message: "class_id hanya untuk akun siswa" },
        400
      );
    }
    const { data: cls } = await admin
      .from("classes")
      .select("id, school_id")
      .eq("id", classId)
      .eq("school_id", caller.school_id)
      .maybeSingle();
    if (!cls) {
      return json(
        { ok: false, message: "Kelas tidak ditemukan di sekolahmu" },
        400
      );
    }
  }
  if (nis) {
    const { data: dup } = await admin
      .from("profiles")
      .select("id")
      .eq("school_id", caller.school_id)
      .eq("nis", nis)
      .maybeSingle();
    if (dup) {
      return json({ ok: false, message: "NIS sudah dipakai siswa lain" }, 400);
    }
  }
  if (nip) {
    const { data: dup } = await admin
      .from("profiles")
      .select("id")
      .eq("school_id", caller.school_id)
      .eq("nip", nip)
      .maybeSingle();
    if (dup) {
      return json({ ok: false, message: "NIP sudah dipakai guru lain" }, 400);
    }
  }

  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });

  if (error || !created.user) {
    return json(
      { ok: false, message: error?.message ?? "Gagal membuat akun" },
      400
    );
  }

  const uid = created.user.id;

  const rollback = async () => {
    await admin.auth.admin.deleteUser(uid);
  };

  const { data: updatedRows, error: profileError } = await admin
    .from("profiles")
    .update({
      role,
      school_id: caller.school_id,
      full_name: fullName,
      nis,
      nip,
      phone,
    })
    .eq("id", uid)
    .select("id");

  if (profileError || !updatedRows || updatedRows.length === 0) {
    await rollback();
    return json(
      {
        ok: false,
        message:
          profileError?.message ??
          "Gagal mengisi profil akun. Pembuatan akun dibatalkan.",
      },
      500
    );
  }

  if (classId) {
    const { error: memberError } = await admin
      .from("class_members")
      .insert({ class_id: classId, student_id: uid });
    if (memberError) {
      await rollback();
      return json(
        {
          ok: false,
          message: `Gagal menempatkan siswa di kelas: ${memberError.message}. Pembuatan akun dibatalkan.`,
        },
        500
      );
    }
  }

  return json({ ok: true, id: uid });
});
