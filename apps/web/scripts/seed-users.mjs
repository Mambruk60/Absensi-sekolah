// Membuat akun demo (admin, guru, siswa) memakai service role.
// Jalankan dari folder apps/web:
//   node scripts/seed-users.mjs
// Env diambil dari .env.local (NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY).

import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

function loadEnv() {
  try {
    const text = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
    for (const line of text.split(/\r?\n/)) {
      const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (match && !process.env[match[1]]) {
        process.env[match[1]] = match[2].trim();
      }
    }
  } catch {
    // .env.local belum ada
  }
}
loadEnv();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error(
    "Isi NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di apps/web/.env.local"
  );
  process.exit(1);
}

const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// Sesuaikan dengan id sekolah hasil seed.sql
const SCHOOL_ID = "11111111-1111-1111-1111-111111111111";

const users = [
  {
    email: "admin@sekolah.id",
    password: "admin1234",
    role: "admin",
    full_name: "Admin Sekolah",
  },
  {
    email: "guru@sekolah.id",
    password: "guru1234",
    role: "guru",
    full_name: "Budi Santoso",
    nip: "19800101",
  },
  {
    email: "siswa@sekolah.id",
    password: "siswa1234",
    role: "siswa",
    full_name: "Siti Aminah",
    nis: "2026001",
  },
];

for (const u of users) {
  const { data, error } = await admin.auth.admin.createUser({
    email: u.email,
    password: u.password,
    email_confirm: true,
    user_metadata: { full_name: u.full_name },
  });
  if (error) {
    console.log(`- ${u.email}: ${error.message}`);
    continue;
  }
  const { error: profileError } = await admin
    .from("profiles")
    .update({
      role: u.role,
      school_id: SCHOOL_ID,
      full_name: u.full_name,
      nis: u.nis ?? null,
      nip: u.nip ?? null,
    })
    .eq("id", data.user.id);
  console.log(
    `+ ${u.email} (${u.role}) ${
      profileError ? "GAGAL update profil: " + profileError.message : "ok"
    }`
  );
}

console.log("\nSelesai. Login demo: admin@sekolah.id / admin1234");
