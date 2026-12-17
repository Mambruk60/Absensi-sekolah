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
    .select("role, school_id")
    .eq("id", userData.user.id)
    .single();

  if (!caller || caller.role !== "admin" || !caller.school_id) {
    return json(
      { ok: false, message: "Hanya admin sekolah yang boleh membuat akun" },
      403
    );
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

  if (!email || !email.includes("@")) {
    return json({ ok: false, message: "Email tidak valid" }, 400);
  }
  if (password.length < 6) {
    return json({ ok: false, message: "Password minimal 6 karakter" }, 400);
  }
  if (!fullName) {
    return json({ ok: false, message: "Nama wajib diisi" }, 400);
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

  const { error: profileError } = await admin
    .from("profiles")
    .update({
      role,
      school_id: caller.school_id,
      full_name: fullName,
      nis: (body.nis as string | null) ?? null,
      nip: (body.nip as string | null) ?? null,
      phone: (body.phone as string | null) ?? null,
    })
    .eq("id", uid);

  if (profileError) {
    return json({ ok: false, message: profileError.message }, 500);
  }

  if (body.class_id) {
    await admin
      .from("class_members")
      .insert({ class_id: body.class_id as string, student_id: uid });
  }

  return json({ ok: true, id: uid });
});
