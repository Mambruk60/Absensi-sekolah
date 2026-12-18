// Membuat (atau memperbaiki) akun demo (admin, guru, siswa) memakai service role.
// Jalankan dari folder apps/web:
//   node scripts/seed-users.mjs
// Env diambil dari .env.local (NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY).
//
// PERINGATAN: akun demo memakai password lemah yang diketahui publik.
// Script menolak berjalan ke project remote kecuali ALLOW_DEMO_SEED=1 diset
// secara eksplisit. JANGAN jalankan di project produksi tanpa memahami ini.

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

const hostname = new URL(url).hostname;
const isLocal = hostname === "localhost" || hostname === "127.0.0.1";
if (!isLocal && process.env.ALLOW_DEMO_SEED !== "1") {
  console.error(
    `Menolak membuat akun demo berpassword lemah di project remote (${hostname}).\n` +
      "Bila ini memang project pengembangan, jalankan dengan ALLOW_DEMO_SEED=1."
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

let failures = 0;

async function findUserIdByEmail(email) {
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 50,
    });
    if (error) return null;
    const found = data.users.find((x) => x.email === email);
    if (found) return found.id;
    if (data.users.length < 50) return null;
  }
  return null;
}

for (const u of users) {
  const { data, error } = await admin.auth.admin.createUser({
    email: u.email,
    password: u.password,
    email_confirm: true,
    user_metadata: { full_name: u.full_name },
  });

  let userId = data?.user?.id;
  if (error) {
    // Akun mungkin sudah ada dari run sebelumnya: cari lalu perbaiki profilnya.
    userId = await findUserIdByEmail(u.email);
    if (!userId) {
      failures++;
      console.log(`- ${u.email}: ${error.message} (dan tidak ditemukan)`);
      continue;
    }
    console.log(`~ ${u.email}: sudah ada, memperbaiki profil...`);
  }

  const { data: updated, error: profileError } = await admin
    .from("profiles")
    .update({
      role: u.role,
      school_id: SCHOOL_ID,
      full_name: u.full_name,
      nis: u.nis ?? null,
      nip: u.nip ?? null,
    })
    .eq("id", userId)
    .select("id");

  if (profileError || !updated || updated.length === 0) {
    failures++;
    console.log(
      `- ${u.email}: GAGAL update profil: ${
        profileError?.message ?? "0 baris terpengaruh (sekolah seed belum ada?)"
      }`
    );
  } else {
    console.log(`+ ${u.email} (${u.role}) ok`);
  }
}

if (failures > 0) {
  console.error(`\nSelesai dengan ${failures} kegagalan.`);
  process.exit(1);
}
console.log("\nSelesai. Login demo: admin@sekolah.id / admin1234");
