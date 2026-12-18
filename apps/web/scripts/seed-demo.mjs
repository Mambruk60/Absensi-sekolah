// ============================================================
// Seed data demo lengkap untuk interview / presentasi sekolah.
//
// Yang dibuat / disegarkan (relatif terhadap tanggal hari ini):
//  - 6 kelas (X/X/XI/XI/XII IPA/IPS), masing-masing 10 siswa (60 siswa)
//  - 9 guru (termasuk Budi Santoso), 9 mapel, wali kelas, penugasan mengajar
//  - 1 semester aktif + 1 semester arsip, jadwal Senin-Jumat (4 jam pelajaran/hari)
//  - hari libur nasional terdekat
//  - sesi gerbang & sesi mapel + catatan kehadiran 30 hari terakhir
//  - pengajuan izin/sakit (pending, approved, rejected) + lampiran contoh
//
// Akun demo:
//  admin@sekolah.id  / admin1234  (Ratna Kusumawati, M.Pd.)
//  guru@sekolah.id   / guru1234   (Budi Santoso, S.Pd. - Matematika, wali X IPA 1)
//  siswa@sekolah.id  / siswa1234  (Siti Aminah - X IPA 1)
//  guru2..guru9@sekolah.id   / guru1234
//  siswa2..siswa60@sekolah.id / siswa1234
//
// Jalankan dari folder apps/web:
//   node scripts/seed-demo.mjs
// Env diambil dari .env.local (NEXT_PUBLIC_SUPABASE_URL + kunci anon/publishable).
// Bila SUPABASE_SERVICE_ROLE_KEY diisi, script memakai service role; bila kosong,
// script login sebagai admin dan memakai edge function admin-create-user untuk
// membuat akun yang belum ada (akun lama dicocokkan lewat NIS/NIP).
//
// PERINGATAN: script ini MENGOSONGKAN data operasional sekolah demo
// (kelas, mapel, jadwal, semester, sesi, kehadiran, izin, libur) lalu menyusun
// ulang. Akun auth & profil lama tidak dihapus.
// Untuk project remote wajib set ALLOW_DEMO_SEED=1.
// ============================================================

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import zlib from "node:zlib";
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
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
let serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (serviceKey === "" || serviceKey === "undefined") serviceKey = undefined;

if (!url || (!anonKey && !serviceKey)) {
  console.error(
    "Isi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY (atau SUPABASE_SERVICE_ROLE_KEY) di apps/web/.env.local"
  );
  process.exit(1);
}

const hostname = new URL(url).hostname;
const isLocal = hostname === "localhost" || hostname === "127.0.0.1";
if (!isLocal && process.env.ALLOW_DEMO_SEED !== "1") {
  console.error(
    `Menolak mengisi data demo berpassword lemah di project remote (${hostname}).\n` +
      "Bila ini memang project pengembangan, jalankan dengan ALLOW_DEMO_SEED=1."
  );
  process.exit(1);
}

// ---------- Helper umum ----------
const pad = (n) => String(n).padStart(2, "0");
const JAKARTA = "+07:00";

function todayJakarta() {
  const d = new Date(Date.now() + 7 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
function addDays(key, delta) {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}
function isoDow(key) {
  const [y, m, d] = key.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0 ? 7 : day;
}
function ts(dateKey, hhmm) {
  const time = hhmm.length === 5 ? `${hhmm}:00` : hhmm;
  return new Date(`${dateKey}T${time}${JAKARTA}`).toISOString();
}
function hashInt(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function pct(str) {
  return hashInt(str) % 100;
}
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function isNetworkMessage(msg) {
  return /fetch failed|ECONNRESET|ETIMEDOUT|socket hang up|network|other side closed/i.test(
    String(msg ?? "")
  );
}

// Menjalankan query builder (dibuat ulang tiap percobaan) dengan retry untuk
// gangguan jaringan sesaat. Query tulis yang dipakai bersama fungsi ini
// dirancang idempoten (upsert by id / unique key).
async function run(label, queryFactory, retries = 5) {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const result = await (typeof queryFactory === "function" ? queryFactory() : queryFactory);
      const { data, error } = result;
      if (!error) return data;
      const detail = [error.message, error.details, error.hint].filter(Boolean).join(" | ");
      const err = new Error(`${label}: ${detail}`);
      if (isNetworkMessage(detail)) {
        lastErr = err;
      } else {
        throw err;
      }
    } catch (e) {
      if (!isNetworkMessage(e?.message)) throw e;
      lastErr = e;
    }
    if (attempt < retries) {
      console.log(`  (retry ${attempt}/${retries - 1}) ${label}: ${lastErr?.message}`);
      await sleep(700 * attempt);
    }
  }
  throw new Error(`${label}: ${lastErr?.message} (setelah ${retries} percobaan)`);
}

// ---------- Data statis demo ----------
const SCHOOL_DEFAULTS = {
  name: "SMA Nusantara 1",
  address: "Jl. Pendidikan No. 1, Kebayoran Baru, Jakarta Selatan",
  latitude: -6.2,
  longitude: 106.816666,
  radius_m: 150,
  timezone: "Asia/Jakarta",
  checkin_start: "06:30",
  checkin_late: "07:15",
  checkin_close: "09:00",
  checkout_start: "15:00",
  checkout_end: "17:00",
};

const SUBJECTS = [
  { name: "Matematika", code: "MTK" },
  { name: "Bahasa Indonesia", code: "BIN" },
  { name: "Bahasa Inggris", code: "BIG" },
  { name: "Fisika", code: "FIS" },
  { name: "Biologi", code: "BIO" },
  { name: "Kimia", code: "KIM" },
  { name: "Informatika", code: "INF" },
  { name: "Sejarah Indonesia", code: "SEJ" },
  { name: "Ekonomi", code: "EKO" },
];

// Urutan teacherSubjectUnit = urutan SUBJECTS (satu guru per mapel).
const TEACHERS = [
  {
    unit: 0,
    key: "budi",
    email: "guru@sekolah.id",
    password: "guru1234",
    full_name: "Budi Santoso, S.Pd.",
    nip: "198001012005011001",
    legacyNip: "19800101",
    phone: "081234567801",
    subjectCode: "MTK",
  },
  {
    unit: 1,
    key: "dewi",
    email: "guru2@sekolah.id",
    password: "guru1234",
    full_name: "Dewi Lestari, S.Pd.",
    nip: "198503122009022002",
    phone: "081234567802",
    subjectCode: "BIN",
  },
  {
    unit: 2,
    key: "ahmad",
    email: "guru3@sekolah.id",
    password: "guru1234",
    full_name: "Ahmad Fauzi, S.Pd.",
    nip: "197805202003121003",
    phone: "081234567803",
    subjectCode: "FIS",
  },
  {
    unit: 3,
    key: "sri",
    email: "guru4@sekolah.id",
    password: "guru1234",
    full_name: "Sri Wahyuni, S.Pd.",
    nip: "198209142008012004",
    phone: "081234567804",
    subjectCode: "BIG",
  },
  {
    unit: 4,
    key: "rina",
    email: "guru5@sekolah.id",
    password: "guru1234",
    full_name: "Rina Marlina, S.Pd.",
    nip: "198611052010012005",
    phone: "081234567805",
    subjectCode: "BIO",
  },
  {
    unit: 5,
    key: "nurul",
    email: "guru6@sekolah.id",
    password: "guru1234",
    full_name: "Nurul Hidayah, S.Pd.",
    nip: "199003172014022006",
    phone: "081234567806",
    subjectCode: "KIM",
  },
  {
    unit: 6,
    key: "hendra",
    email: "guru7@sekolah.id",
    password: "guru1234",
    full_name: "Hendra Gunawan, S.Kom.",
    nip: "197912012006041007",
    phone: "081234567807",
    subjectCode: "INF",
  },
  {
    unit: 7,
    key: "agus",
    email: "guru8@sekolah.id",
    password: "guru1234",
    full_name: "Agus Prasetyo, S.Pd.",
    nip: "198704232011011008",
    phone: "081234567808",
    subjectCode: "SEJ",
  },
  {
    unit: 8,
    key: "dedi",
    email: "guru9@sekolah.id",
    password: "guru1234",
    full_name: "Dedi Kurniawan, S.E.",
    nip: "198408102009011009",
    phone: "081234567809",
    subjectCode: "EKO",
  },
];

const CLASSES = [
  { name: "X IPA 1", grade: 10, homeroomKey: "budi" },
  { name: "X IPA 2", grade: 10, homeroomKey: "dewi" },
  { name: "X IPS 1", grade: 10, homeroomKey: "ahmad" },
  { name: "XI IPA 1", grade: 11, homeroomKey: "rina" },
  { name: "XI IPS 1", grade: 11, homeroomKey: "agus" },
  { name: "XII IPA 1", grade: 12, homeroomKey: "sri" },
];

// 60 nama siswa, urut per kelas (10 siswa per kelas).
const STUDENT_NAMES = [
  // X IPA 1 (0-9)
  "Siti Aminah", "Andi Pratama", "Bunga Maharani", "Dimas Saputra", "Eka Putri Lestari",
  "Fajar Nugroho", "Gita Permata Sari", "Hafizh Ramadhan", "Intan Nuraini", "Joko Susilo",
  // X IPA 2 (10-19)
  "Kartika Dewi", "Luthfi Hakim", "Maya Anggraini", "Naufal Rizky", "Oktavia Rahma",
  "Putra Mahendra", "Qonita Salsabila", "Raka Aditya", "Salsabila Zahra", "Taufik Hidayat",
  // X IPS 1 (20-29)
  "Umi Kulsum", "Vicky Firmansyah", "Wulan Sari", "Yusuf Aditya", "Zahra Aulia",
  "Arif Budiman", "Bella Safitri", "Cahyo Purnomo", "Dinda Ayu Lestari", "Eko Prasetyo",
  // XI IPA 1 (30-39)
  "Fahri Maulana", "Fitri Handayani", "Galih Permana", "Hana Safira", "Ilham Akbar",
  "Indah Permatasari", "Jihan Aulia", "Kevin Pratama", "Laila Nurjanah", "M. Rizki Saputra",
  // XI IPS 1 (40-49)
  "Nadia Rahmawati", "Nanda Kurniawan", "Nabila Putri", "Oki Setiawan", "Puspa Indah",
  "Rahmat Hidayat", "Rizka Amalia", "Surya Darma", "Tasya Kirana", "Wahyu Nugraha",
  // XII IPA 1 (50-59)
  "Yulia Sari", "Zaki Mubarak", "Adelia Putri", "Bagas Wicaksono", "Clara Wijaya",
  "Dwi Cahyani", "Erlangga Putra", "Farah Nabila", "Gilang Ramadhan", "Hesti Purwanti",
];

const STUDENTS = STUDENT_NAMES.map((full_name, i) => ({
  index: i,
  full_name,
  nis: String(2026001 + i),
  email: i === 0 ? "siswa@sekolah.id" : `siswa${i + 1}@sekolah.id`,
  password: "siswa1234",
  phone: `0813${String(21000000 + i * 7919).padStart(8, "0")}`,
  classIndex: Math.floor(i / 10),
}));

// Status hadir hari ini per kelas (10 siswa/kelas) agar dashboard menarik.
const TODAY_STATUS_BY_CLASS = [
  ["hadir", "hadir", "hadir", "hadir", "hadir", "hadir", "hadir", "hadir", "terlambat", "izin"],
  ["hadir", "hadir", "hadir", "hadir", "hadir", "hadir", "hadir", "hadir", "hadir", "terlambat"],
  ["hadir", "hadir", "hadir", "hadir", "hadir", "hadir", "hadir", "terlambat", "sakit", "alfa"],
  ["hadir", "hadir", "hadir", "hadir", "hadir", "hadir", "hadir", "hadir", "terlambat", "sakit"],
  ["hadir", "hadir", "hadir", "hadir", "hadir", "hadir", "hadir", "hadir", "izin", "alfa"],
  ["hadir", "hadir", "hadir", "hadir", "hadir", "hadir", "hadir", "hadir", "hadir", "terlambat"],
];

// Jam pelajaran (4 slot per hari, Senin-Jumat).
const SLOTS = [
  { start: "07:30", end: "09:00" },
  { start: "09:15", end: "10:45" },
  { start: "11:00", end: "12:30" },
  { start: "13:00", end: "14:30" },
];
const DAYS = [1, 2, 3, 4, 5]; // ISO: Senin-Jumat

// ---------- Koneksi & state ----------
const useService = Boolean(serviceKey);
const db = createClient(url, useService ? serviceKey : anonKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

let adminId = null;
let school = null;
let SCHOOL_ID = null;
let activeSemester = null;
const teacherIdByKey = new Map();
const studentIdByIndex = new Map();
const classIdByIndex = new Map();
let subjectIdByCode = new Map();

function academicInfo(today) {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  if (m >= 7) {
    return {
      academicYear: `${y}/${y + 1}`,
      active: { name: `${y}/${y + 1} - Ganjil`, start_date: `${y}-07-13`, end_date: `${y}-12-31` },
      archive: { name: `${y - 1}/${y} - Genap`, start_date: `${y}-01-05`, end_date: `${y}-06-20` },
    };
  }
  return {
    academicYear: `${y - 1}/${y}`,
    active: { name: `${y - 1}/${y} - Genap`, start_date: `${y}-01-05`, end_date: `${y}-06-30` },
    archive: { name: `${y - 1}/${y} - Ganjil`, start_date: `${y - 1}-07-14`, end_date: `${y - 1}-12-31` },
  };
}

async function connectAdmin() {
  if (useService) {
    console.log("Mode: service role");
    const prof = await run(
      "cari profil admin",
      () => db.from("profiles").select("id").eq("role", "admin").limit(1).maybeSingle()
    );
    if (!prof) throw new Error("Profil admin belum ada. Jalankan scripts/seed-users.mjs dulu.");
    adminId = prof.id;
    await updateProfile(adminId, { full_name: "Ratna Kusumawati, M.Pd." });
    return;
  }

  console.log("Mode: sesi admin + edge function admin-create-user (tanpa service role)");
  let lastErr = "";
  for (let i = 1; i <= 5; i++) {
    try {
      const { data, error } = await db.auth.signInWithPassword({
        email: "admin@sekolah.id",
        password: "admin1234",
      });
      if (!error && data.user) {
        adminId = data.user.id;
        break;
      }
      lastErr = error?.message ?? "login gagal";
    } catch (e) {
      lastErr = e.message;
    }
    console.log(`  login admin percobaan ${i} gagal (${lastErr}), mencoba lagi...`);
    await sleep(1500 * i);
  }
  if (!adminId) throw new Error(`Gagal login admin: ${lastErr}`);
  console.log("  login admin ok:", adminId);
  await updateProfile(adminId, { full_name: "Ratna Kusumawati, M.Pd." });
}

async function loadAndUpdateSchool() {
  const rows = await run("ambil sekolah", () => db.from("schools").select("*").limit(1));
  if (!rows || rows.length === 0) {
    throw new Error("Sekolah belum ada. Jalankan supabase/seed.sql dulu.");
  }
  school = rows[0];
  SCHOOL_ID = school.id;
  school = await run(
    "update sekolah",
    () => db.from("schools").update(SCHOOL_DEFAULTS).eq("id", SCHOOL_ID).select("*").single()
  );
  console.log(`Sekolah: ${school.name} (${SCHOOL_ID})`);
}

async function cleanupOperational() {
  console.log("Mengosongkan data operasional lama...");
  const tables = [
    "leave_requests",
    "attendance_records",
    "attendance_sessions",
    "teaching_assignments",
    "schedules",
    "semesters",
    "holidays",
    "class_members",
    "classes",
    "subjects",
  ];
  for (const t of tables) {
    await run(`hapus ${t}`, () => db.from(t).delete().not("id", "is", null));
  }
}

async function findProfileBy(field, value) {
  if (!value) return null;
  return await run(
    `cari profil ${field}`,
    () =>
      db
        .from("profiles")
        .select("id, full_name, nis, nip")
        .eq("school_id", SCHOOL_ID)
        .eq(field, value)
        .maybeSingle()
  );
}

async function updateProfile(id, patch) {
  const rows = await run(
    "update profil",
    () => db.from("profiles").update(patch).eq("id", id).select("id")
  );
  if (!rows || rows.length === 0) {
    throw new Error(`update profil ${id}: 0 baris terpengaruh`);
  }
}

async function findAuthUserIdByEmail(email) {
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`listUsers: ${error.message}`);
    const found = data.users.find((u) => (u.email ?? "").toLowerCase() === email.toLowerCase());
    if (found) return found.id;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function invokeAdminCreateUser(body) {
  let lastErr;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const res = await db.functions.invoke("admin-create-user", { body });
      if (!res.error && res.data?.ok) return res.data;
      let message = res.error?.message ?? "gagal memanggil admin-create-user";
      if (res.error?.context) {
        try {
          const text = await res.error.context.text();
          const parsed = JSON.parse(text);
          if (parsed?.message) message = parsed.message;
        } catch {
          // biarkan pesan default
        }
      }
      // Error bisnis (mis. NIS sudah dipakai) tidak perlu diulang.
      if (!isNetworkMessage(message) && !/failed to send|edge function/i.test(message)) {
        throw new Error(message);
      }
      lastErr = new Error(message);
    } catch (e) {
      if (!isNetworkMessage(e?.message)) throw e;
      lastErr = e;
    }
    console.log(`  (retry ${attempt}/4) admin-create-user: ${lastErr?.message}`);
    await sleep(900 * attempt);
  }
  throw lastErr ?? new Error("gagal memanggil admin-create-user");
}

// ---------- Mapel, kelas, akun guru & siswa ----------
async function seedSubjects() {
  const rowsData = SUBJECTS.map((s) => ({ school_id: SCHOOL_ID, name: s.name, code: s.code }));
  const rows = await run(
    "insert mapel",
    () =>
      db
        .from("subjects")
        .upsert(rowsData, { onConflict: "school_id,name" })
        .select("id, name, code")
  );
  subjectIdByCode = new Map(rows.map((r) => [r.code, r.id]));
  console.log(`Mapel: ${rows.length}`);
}

async function seedClasses(year) {
  const rowsData = CLASSES.map((c) => ({
    school_id: SCHOOL_ID,
    name: c.name,
    grade: c.grade,
    academic_year: year,
  }));
  const rows = await run(
    "insert kelas",
    () =>
      db
        .from("classes")
        .upsert(rowsData, { onConflict: "school_id,name,academic_year" })
        .select("id, name")
  );
  const byName = new Map(rows.map((r) => [r.name, r.id]));
  CLASSES.forEach((c, i) => {
    const id = byName.get(c.name);
    if (!id) throw new Error(`Kelas ${c.name} tidak ditemukan setelah insert`);
    classIdByIndex.set(i, id);
  });
  console.log(`Kelas: ${rows.length}`);
}

async function ensureTeacher(t) {
  let prof = await findProfileBy("nip", t.nip);
  if (!prof && t.legacyNip) prof = await findProfileBy("nip", t.legacyNip);
  let id = prof?.id ?? null;

  if (!id) {
    if (useService) {
      const { data, error } = await db.auth.admin.createUser({
        email: t.email,
        password: t.password,
        email_confirm: true,
        user_metadata: { full_name: t.full_name },
      });
      if (error || !data?.user) {
        id = await findAuthUserIdByEmail(t.email);
        if (!id) throw new Error(`gagal buat akun guru ${t.email}: ${error?.message}`);
      } else {
        id = data.user.id;
      }
      await updateProfile(id, {
        role: "guru",
        school_id: SCHOOL_ID,
        full_name: t.full_name,
        nip: t.nip,
        phone: t.phone,
        is_active: true,
      });
    } else {
      try {
        const res = await invokeAdminCreateUser({
          email: t.email,
          password: t.password,
          full_name: t.full_name,
          role: "guru",
          nip: t.nip,
          phone: t.phone,
        });
        id = res.id;
      } catch (e) {
        prof = await findProfileBy("nip", t.nip);
        if (!prof) throw new Error(`gagal buat akun guru ${t.email}: ${e.message}`);
        id = prof.id;
        await updateProfile(id, {
          role: "guru",
          school_id: SCHOOL_ID,
          full_name: t.full_name,
          nip: t.nip,
          phone: t.phone,
          is_active: true,
        });
      }
    }
    console.log(`+ guru ${t.full_name} (${t.email})`);
  } else {
    await updateProfile(id, {
      role: "guru",
      school_id: SCHOOL_ID,
      full_name: t.full_name,
      nip: t.nip,
      phone: t.phone,
      is_active: true,
    });
    console.log(`~ guru ${t.full_name} (sudah ada)`);
  }
  teacherIdByKey.set(t.key, id);
  return id;
}

async function ensureStudent(s) {
  let prof = await findProfileBy("nis", s.nis);
  let id = prof?.id ?? null;

  if (!id) {
    if (useService) {
      const { data, error } = await db.auth.admin.createUser({
        email: s.email,
        password: s.password,
        email_confirm: true,
        user_metadata: { full_name: s.full_name },
      });
      if (error || !data?.user) {
        id = await findAuthUserIdByEmail(s.email);
        if (!id) throw new Error(`gagal buat akun siswa ${s.email}: ${error?.message}`);
      } else {
        id = data.user.id;
      }
    } else {
      try {
        await invokeAdminCreateUser({
          email: s.email,
          password: s.password,
          full_name: s.full_name,
          role: "siswa",
          nis: s.nis,
          phone: s.phone,
        });
        prof = await findProfileBy("nis", s.nis);
        if (!prof) throw new Error("profil siswa tidak ditemukan setelah dibuat");
        id = prof.id;
      } catch (e) {
        prof = await findProfileBy("nis", s.nis);
        if (!prof) throw new Error(`gagal buat akun siswa ${s.email}: ${e.message}`);
        id = prof.id;
      }
    }
  }

  await updateProfile(id, {
    role: "siswa",
    school_id: SCHOOL_ID,
    full_name: s.full_name,
    nis: s.nis,
    phone: s.phone,
    is_active: true,
  });
  studentIdByIndex.set(s.index, id);
  return id;
}

async function seedTeachersAndStudents() {
  console.log("Menyiapkan akun guru...");
  for (const t of TEACHERS) await ensureTeacher(t);

  console.log("Menyiapkan 60 akun siswa (mungkin perlu waktu saat membuat akun baru)...");
  for (const s of STUDENTS) {
    await ensureStudent(s);
    if ((s.index + 1) % 10 === 0 || s.index === 0) {
      console.log(`  siswa ${s.index + 1}/60 siap`);
    }
  }

  // Pastikan keanggotaan kelas tepat: 10 siswa per kelas.
  await run("hapus class_members", () =>
    db.from("class_members").delete().not("id", "is", null)
  );
  const memberRows = STUDENTS.map((s) => ({
    class_id: classIdByIndex.get(s.classIndex),
    student_id: studentIdByIndex.get(s.index),
  }));
  for (const part of chunk(memberRows, 100)) {
    await run("insert class_members", () =>
      db.from("class_members").upsert(part, { onConflict: "class_id,student_id" })
    );
  }

  // Wali kelas
  for (let i = 0; i < CLASSES.length; i++) {
    const teacherId = teacherIdByKey.get(CLASSES[i].homeroomKey);
    await run(`set wali kelas ${CLASSES[i].name}`, () =>
      db.from("classes").update({ homeroom_teacher_id: teacherId }).eq("id", classIdByIndex.get(i))
    );
  }

  // Penugasan mengajar tiap guru mapel di semua kelas
  const teacherBySubjectCode = new Map(TEACHERS.map((t) => [t.subjectCode, teacherIdByKey.get(t.key)]));
  const assignments = [];
  for (let c = 0; c < CLASSES.length; c++) {
    for (const subj of SUBJECTS) {
      assignments.push({
        class_id: classIdByIndex.get(c),
        subject_id: subjectIdByCode.get(subj.code),
        teacher_id: teacherBySubjectCode.get(subj.code),
      });
    }
  }
  for (const part of chunk(assignments, 100)) {
    await run("insert teaching_assignments", () =>
      db
        .from("teaching_assignments")
        .upsert(part, { onConflict: "class_id,subject_id,teacher_id" })
    );
  }
  console.log(`Guru: ${TEACHERS.length}, siswa: ${STUDENTS.length}, wali kelas & penugasan mengajar siap.`);
}

// ---------- Semester, hari libur, jadwal ----------
async function seedSemestersAndHolidays(today) {
  const info = academicInfo(today);
  const semesterData = [
    { id: randomUUID(), school_id: SCHOOL_ID, ...info.active, is_active: true },
    { id: randomUUID(), school_id: SCHOOL_ID, ...info.archive, is_active: false },
  ];
  const rows = await run(
    "insert semesters",
    () => db.from("semesters").upsert(semesterData, { onConflict: "id" }).select("*")
  );
  activeSemester = rows.find((r) => r.is_active);
  if (!activeSemester) throw new Error("Semester aktif gagal dibuat");

  const y = Number(today.slice(0, 4));
  const holidayRows = [];
  if (Number(today.slice(5, 7)) <= 1) {
    holidayRows.push({ date: `${y - 1}-12-25`, name: "Hari Raya Natal" });
  }
  holidayRows.push(
    { date: `${y}-12-25`, name: "Hari Raya Natal" },
    { date: `${y + 1}-01-01`, name: "Tahun Baru Masehi" }
  );
  const uniqueHolidays = Array.from(new Map(holidayRows.map((h) => [h.date, h])).values());
  const holidayData = uniqueHolidays.map((h) => ({ school_id: SCHOOL_ID, ...h }));
  await run("insert holidays", () =>
    db.from("holidays").upsert(holidayData, { onConflict: "school_id,date" })
  );
  console.log(`Semester aktif: ${activeSemester.name} (${activeSemester.start_date} s/d ${activeSemester.end_date})`);
  console.log(`Hari libur: ${uniqueHolidays.map((h) => `${h.date} ${h.name}`).join(", ")}`);
  return new Set(uniqueHolidays.map((h) => h.date));
}

async function seedSchedules() {
  const teacherBySubjectCode = new Map(
    TEACHERS.map((t) => [t.subjectCode, teacherIdByKey.get(t.key)])
  );
  const rows = [];
  for (let c = 0; c < CLASSES.length; c++) {
    const classId = classIdByIndex.get(c);
    for (let d = 0; d < DAYS.length; d++) {
      const day = DAYS[d];
      for (let slotIdx = 0; slotIdx < SLOTS.length; slotIdx++) {
        const slotGlobal = d * SLOTS.length + slotIdx;
        const subject = SUBJECTS[(slotGlobal + c * 2) % SUBJECTS.length];
        rows.push({
          id: randomUUID(),
          semester_id: activeSemester.id,
          class_id: classId,
          subject_id: subjectIdByCode.get(subject.code),
          teacher_id: teacherBySubjectCode.get(subject.code),
          day_of_week: day,
          start_time: SLOTS[slotIdx].start,
          end_time: SLOTS[slotIdx].end,
        });
      }
    }
  }
  let inserted = [];
  for (const part of chunk(rows, 100)) {
    const data = await run(
      "insert jadwal",
      () =>
        db
          .from("schedules")
          .upsert(part, { onConflict: "id" })
          .select("id, class_id, subject_id, teacher_id, day_of_week, start_time, end_time")
    );
    inserted = inserted.concat(data);
  }
  console.log(`Jadwal: ${inserted.length} baris (${CLASSES.length} kelas x ${DAYS.length} hari x ${SLOTS.length} jam pelajaran)`);
  return inserted;
}

// ---------- Sesi & riwayat kehadiran 30 hari ----------
function dailyStatus(dateKey, studentIndex, today) {
  if (dateKey === today) {
    return TODAY_STATUS_BY_CLASS[Math.floor(studentIndex / 10)][studentIndex % 10];
  }
  const r = pct(`${dateKey}|${studentIndex}`);
  if (r < 90) return "hadir";
  if (r < 95) return "terlambat";
  if (r < 97) return "izin";
  if (r < 99) return "sakit";
  return "alfa";
}

function checkedAtFor(dateKey, session, status, studentIndex) {
  const salt = `${dateKey}|${studentIndex}|${session.type}|${session.direction ?? session.class_id}`;
  if (session.type === "gerbang") {
    if (session.direction === "masuk") {
      if (status === "hadir") {
        const base = Date.parse(ts(dateKey, SCHOOL_DEFAULTS.checkin_start));
        return new Date(base + (5 + (pct(salt) % 35)) * 60000).toISOString();
      }
      if (status === "terlambat") {
        const base = Date.parse(ts(dateKey, SCHOOL_DEFAULTS.checkin_start));
        return new Date(base + (46 + (pct(salt) % 50)) * 60000).toISOString();
      }
      return ts(dateKey, "07:00");
    }
    const base = Date.parse(ts(dateKey, SCHOOL_DEFAULTS.checkout_start));
    return new Date(base + (5 + (pct(salt) % 40)) * 60000).toISOString();
  }
  const base = Date.parse(session.starts_at);
  const offset = status === "hadir" || status === "terlambat" ? 1 + (pct(salt) % 7) : 0;
  return new Date(base + offset * 60000).toISOString();
}

function buildSessionRows(today, holidaySet, schedules) {
  const subjectNameById = new Map(
    SUBJECTS.map((s) => [subjectIdByCode.get(s.code), s.name])
  );
  const classNameById = new Map(CLASSES.map((c, i) => [classIdByIndex.get(i), c.name]));
  const allDates = [];
  for (let i = 29; i >= 0; i--) allDates.push(addDays(today, -i));
  // Hari ini selalu dibuatkan sesi (walau akhir pekan) agar dashboard & APK
  // punya data untuk didemokan; hari Sabtu/Minggu memakai jadwal Jumat.
  const schoolDays = allDates.filter(
    (k) => (isoDow(k) <= 5 || k === today) && !holidaySet.has(k)
  );

  const rows = [];
  for (const dateKey of schoolDays) {
    rows.push({
      id: randomUUID(),
      school_id: SCHOOL_ID,
      type: "gerbang",
      label: "Masuk",
      direction: "masuk",
      session_date: dateKey,
      starts_at: ts(dateKey, SCHOOL_DEFAULTS.checkin_start),
      ends_at: ts(dateKey, SCHOOL_DEFAULTS.checkin_close),
      is_active: true,
      created_by: adminId,
    });
    rows.push({
      id: randomUUID(),
      school_id: SCHOOL_ID,
      type: "gerbang",
      label: "Pulang",
      direction: "pulang",
      session_date: dateKey,
      starts_at: ts(dateKey, SCHOOL_DEFAULTS.checkout_start),
      ends_at: ts(dateKey, SCHOOL_DEFAULTS.checkout_end),
      is_active: true,
      created_by: adminId,
    });

    const dow = isoDow(dateKey);
    const effectiveDow = dow > 5 && dateKey === today ? 5 : dow;
    for (const sch of schedules) {
      if (sch.day_of_week !== effectiveDow) continue;
      const start = String(sch.start_time).slice(0, 5);
      const end = String(sch.end_time).slice(0, 5);
      rows.push({
        id: randomUUID(),
        school_id: SCHOOL_ID,
        type: "mapel",
        label: `${subjectNameById.get(sch.subject_id) ?? "Mapel"} - ${classNameById.get(sch.class_id) ?? "Kelas"}`,
        class_id: sch.class_id,
        class_ids: [sch.class_id],
        subject_id: sch.subject_id,
        teacher_id: sch.teacher_id,
        semester_id: activeSemester.id,
        schedule_id: sch.id,
        session_date: dateKey,
        starts_at: ts(dateKey, start),
        ends_at: ts(dateKey, end),
        is_active: true,
        created_by: adminId,
      });
    }
  }
  return { schoolDays, sessionRows: rows };
}

async function seedSessionsAndAttendance(today, holidaySet, schedules) {
  const { schoolDays, sessionRows } = buildSessionRows(today, holidaySet, schedules);
  console.log(`Membuat ${sessionRows.length} sesi untuk ${schoolDays.length} hari sekolah (30 hari terakhir)...`);

  let sessions = [];
  for (const part of chunk(sessionRows, 100)) {
    const data = await run(
      "insert sesi",
      () =>
        db
          .from("attendance_sessions")
          .upsert(part, { onConflict: "id" })
          .select("id, session_date, type, direction, class_id, starts_at, ends_at")
    );
    sessions = sessions.concat(data);
  }

  const sessionsByDate = new Map();
  for (const s of sessions) {
    if (!sessionsByDate.has(s.session_date)) sessionsByDate.set(s.session_date, []);
    sessionsByDate.get(s.session_date).push(s);
  }
  const classIndexByClassId = new Map(
    Array.from(classIdByIndex.entries()).map(([idx, id]) => [id, idx])
  );
  const lastSlotStartToday = ts(today, SLOTS[SLOTS.length - 1].start);

  const recordRows = [];
  let skippedTodaySessions = 0;
  for (const dateKey of schoolDays) {
    const statusByIndex = STUDENTS.map((s) => dailyStatus(dateKey, s.index, today));
    for (const session of sessionsByDate.get(dateKey) ?? []) {
      let targets = [];
      if (session.type === "gerbang") {
        if (session.direction === "masuk") {
          targets = STUDENTS;
        } else {
          targets = STUDENTS.filter(
            (s) => statusByIndex[s.index] === "hadir" || statusByIndex[s.index] === "terlambat"
          );
        }
      } else {
        // Siswa kelas ini saja
        const classIdx = classIndexByClassId.get(session.class_id);
        if (classIdx === undefined) continue;
        // Hari ini, sesi jam terakhir sengaja dibiarkan kosong untuk demo input guru.
        if (dateKey === today && Date.parse(session.starts_at) === Date.parse(lastSlotStartToday)) {
          skippedTodaySessions++;
          continue;
        }
        targets = STUDENTS.filter((s) => s.classIndex === classIdx);
      }

      for (const student of targets) {
        const status = statusByIndex[student.index];
        const present = status === "hadir" || status === "terlambat";
        const salt = `${dateKey}|${student.index}|${session.type}|${session.direction ?? session.class_id}`;
        recordRows.push({
          id: randomUUID(),
          session_id: session.id,
          student_id: studentIdByIndex.get(student.index),
          status,
          method: "manual",
          checked_at: checkedAtFor(dateKey, session, status, student.index),
          latitude: present ? school.latitude : null,
          longitude: present ? school.longitude : null,
          distance_m: present ? 8 + (pct(`${salt}|jarak`) % 35) : null,
          marked_by: adminId,
        });
      }
    }
  }

  console.log(
    `Menyimpan ${recordRows.length} catatan kehadiran` +
      (skippedTodaySessions > 0
        ? ` (${skippedTodaySessions} sesi hari ini dikosongkan untuk demo absen guru)`
        : "") +
      "..."
  );
  let saved = 0;
  for (const part of chunk(recordRows, 400)) {
    await run("insert catatan kehadiran", () =>
      db.from("attendance_records").upsert(part, { onConflict: "id" })
    );
    saved += part.length;
    if (saved % 2000 < 400) console.log(`  ${saved}/${recordRows.length} catatan tersimpan`);
  }
  console.log(`Sesi: ${sessions.length}, catatan kehadiran: ${saved}.`);
}

// ---------- Izin / sakit + lampiran ----------
async function signInAccount(email, password) {
  let lastErr = "";
  for (let i = 1; i <= 5; i++) {
    try {
      const { data, error } = await db.auth.signInWithPassword({ email, password });
      if (!error && data.user) return data.user;
      lastErr = error?.message ?? "login gagal";
    } catch (e) {
      lastErr = e.message;
    }
    console.log(`  login ${email} percobaan ${i} gagal (${lastErr}), mencoba lagi...`);
    await sleep(1200 * i);
  }
  throw new Error(`gagal login ${email}: ${lastErr}`);
}

async function signInAdmin() {
  const user = await signInAccount("admin@sekolah.id", "admin1234");
  adminId = user.id;
  return user;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

// Membuat gambar surat keterangan sederhana (PNG valid) untuk lampiran izin.
function makeSuratPng() {
  const w = 360;
  const h = 240;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    raw[row] = 0; // filter none
    for (let x = 0; x < w; x++) {
      let r = 255;
      let g = 255;
      let b = 255;
      if (y < 36) {
        r = 37; g = 99; b = 235;
      } else if (y > 56 && y < 64 && x > 24 && x < 210) {
        r = 30; g = 41; b = 59;
      } else if (y > 76 && y < 82 && x > 24 && x < 320) {
        r = 203; g = 213; b = 225;
      } else if (y > 92 && y < 98 && x > 24 && x < 300) {
        r = 203; g = 213; b = 225;
      } else if (y > 108 && y < 114 && x > 24 && x < 330) {
        r = 203; g = 213; b = 225;
      } else if (y > 124 && y < 130 && x > 24 && x < 260) {
        r = 203; g = 213; b = 225;
      } else if (y > 170 && y < 176 && x > 240 && x < 320) {
        r = 148; g = 163; b = 184;
      } else if (y > 200) {
        r = 245; g = 247; b = 250;
      }
      const p = row + 1 + x * 3;
      raw[p] = r;
      raw[p + 1] = g;
      raw[p + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function previousDow(key, targetDow) {
  let k = addDays(key, -1);
  while (isoDow(k) !== targetDow) k = addDays(k, -1);
  return k;
}

function buildLeaveDefs(today) {
  let nextMon = addDays(today, 1);
  while (isoDow(nextMon) !== 1) nextMon = addDays(nextMon, 1);
  const pastMon = previousDow(today, 1);
  const pastTue = addDays(pastMon, 1);
  return [
    // Hari ini (sesuai status kehadiran hari ini, sudah disetujui)
    {
      key: "today-izin-ipa1", studentIndex: 9, type: "izin",
      startDate: today, endDate: today, status: "approved", attachment: true,
      reason: "Mengikuti lomba debat bahasa Inggris tingkat kota",
    },
    {
      key: "today-sakit-ips", studentIndex: 28, type: "sakit",
      startDate: today, endDate: today, status: "approved", attachment: false,
      reason: "Demam tinggi dan dianjurkan istirahat oleh dokter",
    },
    {
      key: "today-sakit-xiipa", studentIndex: 39, type: "sakit",
      startDate: today, endDate: today, status: "approved", attachment: false,
      reason: "Flu berat disertai batuk",
    },
    {
      key: "today-izin-xiips", studentIndex: 48, type: "izin",
      startDate: today, endDate: today, status: "approved", attachment: true,
      reason: "Menghadiri pernikahan kakak kandung",
    },
    // Menunggu review
    {
      key: "pending-sakit-1", studentIndex: 1, type: "sakit",
      startDate: nextMon, endDate: addDays(nextMon, 1), status: "pending", attachment: true,
      reason: "Demam dan dianjurkan istirahat oleh dokter",
    },
    {
      key: "pending-izin-1", studentIndex: 13, type: "izin",
      startDate: nextMon, endDate: nextMon, status: "pending", attachment: false,
      reason: "Mengikuti acara keluarga di luar kota",
    },
    {
      key: "pending-sakit-2", studentIndex: 22, type: "sakit",
      startDate: nextMon, endDate: addDays(nextMon, 1), status: "pending", attachment: false,
      reason: "Kontrol pasca operasi di rumah sakit",
    },
    {
      key: "pending-izin-2", studentIndex: 54, type: "izin",
      startDate: nextMon, endDate: nextMon, status: "pending", attachment: false,
      reason: "Mengikuti seleksi OSN tingkat provinsi",
    },
    // Riwayat disetujui
    {
      key: "past-approved-izin", studentIndex: 15, type: "izin",
      startDate: pastMon, endDate: pastMon, status: "approved", attachment: true,
      reason: "Menjadi pembicara seminar pelajar",
    },
    {
      key: "past-approved-sakit", studentIndex: 42, type: "sakit",
      startDate: pastTue, endDate: addDays(pastTue, 1), status: "approved", attachment: false,
      reason: "Tifus, rawat jalan",
    },
    // Riwayat ditolak
    {
      key: "past-rejected-1", studentIndex: 34, type: "izin",
      startDate: addDays(pastMon, -3), endDate: addDays(pastMon, -3), status: "rejected", attachment: false,
      reason: "Acara keluarga",
    },
    {
      key: "past-rejected-2", studentIndex: 57, type: "izin",
      startDate: addDays(pastMon, -4), endDate: addDays(pastMon, -4), status: "rejected", attachment: false,
      reason: "Mengurus keperluan pribadi",
    },
  ];
}

async function uploadLeaveAttachment(studentIndex, leaveKey) {
  const studentId = studentIdByIndex.get(studentIndex);
  const path = `${SCHOOL_ID}/${studentId}/demo-${leaveKey}.png`;
  const bytes = makeSuratPng();
  let lastMessage = "";
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const { error } = await db.storage
        .from("leave-attachments")
        .upload(path, bytes, { contentType: "image/png", upsert: true });
      if (!error) return path;
      lastMessage = error.message;
      if (!isNetworkMessage(error.message)) break;
    } catch (e) {
      lastMessage = e.message;
      if (!isNetworkMessage(e.message)) break;
    }
    await sleep(700 * attempt);
  }
  console.log(`  (peringatan) gagal unggah lampiran ${leaveKey}: ${lastMessage}`);
  return null;
}

async function seedLeaveRequests(today) {
  const defs = buildLeaveDefs(today);
  console.log(`Menyiapkan ${defs.length} pengajuan izin/sakit...`);

  if (useService) {
    const rows = [];
    for (const def of defs) {
      const attachmentPath = def.attachment
        ? await uploadLeaveAttachment(def.studentIndex, def.key)
        : null;
      const createdAt = ts(addDays(def.startDate, -2), "19:30");
      rows.push({
        id: randomUUID(),
        student_id: studentIdByIndex.get(def.studentIndex),
        type: def.type,
        start_date: def.startDate,
        end_date: def.endDate,
        reason: def.reason,
        attachment_path: attachmentPath,
        status: def.status,
        reviewed_by: def.status === "pending" ? null : adminId,
        reviewed_at:
          def.status === "pending"
            ? null
            : def.status === "approved"
              ? ts(def.startDate, "06:40")
              : ts(addDays(def.startDate, -1), "10:00"),
        created_at: createdAt,
      });
    }
    await run("insert izin", () =>
      db.from("leave_requests").upsert(rows, { onConflict: "id" })
    );
    console.log(`Izin/sakit: ${rows.length} baris`);
    return;
  }

  // Tanpa service role: RLS hanya mengizinkan siswa membuat pengajuannya
  // sendiri (status pending), lalu admin melakukan review.
  const idsByKey = new Map();
  for (const def of defs) {
    const student = STUDENTS[def.studentIndex];
    const studentId = studentIdByIndex.get(def.studentIndex);
    const user = await signInAccount(student.email, student.password);
    if (user.id !== studentId) {
      throw new Error(`login ${student.email} masuk sebagai user tak terduga`);
    }
    const attachmentPath = def.attachment
      ? await uploadLeaveAttachment(def.studentIndex, def.key)
      : null;
    const leaveId = randomUUID();
    const row = {
      id: leaveId,
      student_id: studentId,
      type: def.type,
      start_date: def.startDate,
      end_date: def.endDate,
      reason: def.reason,
      attachment_path: attachmentPath,
      status: "pending",
      created_at: ts(addDays(def.startDate, -2), "19:30"),
    };
    const inserted = await run(`insert izin ${def.key}`, () =>
      db
        .from("leave_requests")
        .upsert(row, { onConflict: "id" })
        .select("id")
        .single()
    );
    idsByKey.set(def.key, inserted.id);
  }

  await signInAdmin();
  for (const def of defs) {
    if (def.status === "pending") continue;
    const updated = await run(`review izin ${def.key}`, () =>
      db
        .from("leave_requests")
        .update({
          status: def.status,
          reviewed_by: adminId,
          reviewed_at:
            def.status === "approved"
              ? ts(def.startDate, "06:40")
              : ts(addDays(def.startDate, -1), "10:00"),
        })
        .eq("id", idsByKey.get(def.key))
        .select("id")
    );
    if (!updated || updated.length === 0) {
      throw new Error(`review izin ${def.key}: 0 baris terpengaruh`);
    }
  }
  console.log(`Izin/sakit: ${defs.length} baris (4 pending, 6 approved, 2 rejected)`);
}

// ---------- Verifikasi & ringkasan ----------
async function countRows(table, filter) {
  let lastErr;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      let q = db.from(table).select("id", { count: "exact", head: true });
      if (filter) q = filter(q);
      const { count, error } = await q;
      if (!error) return count ?? 0;
      if (!isNetworkMessage(error.message)) {
        throw new Error(`hitung ${table}: ${error.message}`);
      }
      lastErr = new Error(error.message);
    } catch (e) {
      if (!isNetworkMessage(e?.message)) throw e;
      lastErr = e;
    }
    await sleep(700 * attempt);
  }
  throw new Error(`hitung ${table}: ${lastErr?.message}`);
}

async function verifyAndReport(today) {
  console.log("\nMemverifikasi data demo...");
  const counts = {
    admin: await countRows("profiles", (q) => q.eq("role", "admin").eq("is_active", true)),
    guru: await countRows("profiles", (q) => q.eq("role", "guru").eq("is_active", true)),
    siswa: await countRows("profiles", (q) => q.eq("role", "siswa").eq("is_active", true)),
    mapel: await countRows("subjects"),
    jadwal: await countRows("schedules"),
    semester: await countRows("semesters"),
    libur: await countRows("holidays"),
    sesi: await countRows("attendance_sessions"),
    kehadiran: await countRows("attendance_records"),
    izin: await countRows("leave_requests"),
    izinPending: await countRows("leave_requests", (q) => q.eq("status", "pending")),
    penugasan: await countRows("teaching_assignments"),
  };

  const classRows = await run(
    "ambil kelas",
    () => db.from("classes").select("id, name, homeroom_teacher_id").order("name")
  );
  const members = await run("ambil anggota kelas", () =>
    db.from("class_members").select("class_id")
  );
  const tally = new Map();
  for (const m of members) tally.set(m.class_id, (tally.get(m.class_id) ?? 0) + 1);
  const classSummary = classRows.map((c) => ({
    name: c.name,
    homeroom: teacherIdByKey.size > 0 && c.homeroom_teacher_id ? "ada" : "-",
    count: tally.get(c.id) ?? 0,
  }));
  if (classRows.length !== CLASSES.length) {
    throw new Error(`Jumlah kelas ${classRows.length} (seharusnya ${CLASSES.length})`);
  }
  for (const c of classSummary) {
    if (c.count !== 10) {
      throw new Error(`Kelas ${c.name} berisi ${c.count} siswa (seharusnya 10)`);
    }
  }
  if (counts.siswa !== STUDENTS.length) {
    throw new Error(`Jumlah siswa aktif ${counts.siswa} (seharusnya ${STUDENTS.length})`);
  }
  if (counts.guru !== TEACHERS.length) {
    throw new Error(`Jumlah guru aktif ${counts.guru} (seharusnya ${TEACHERS.length})`);
  }

  const todaySessions = await countRows("attendance_sessions", (q) =>
    q.eq("session_date", today)
  );
  const todayRecords = await countRows("attendance_records", (q) =>
    q.gte("checked_at", `${today}T00:00:00+07:00`).lt("checked_at", `${addDays(today, 1)}T00:00:00+07:00`)
  );
  let ensuredNew = "tidak dicek (mode service role)";
  if (!useService) {
    let lastRpcErr;
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const rpc = await db.rpc("ensure_sessions_for_date", { p_date: today });
        if (!rpc.error) {
          ensuredNew = String(rpc.data ?? 0);
          lastRpcErr = null;
          break;
        }
        if (!isNetworkMessage(rpc.error.message)) {
          throw new Error(`RPC ensure_sessions_for_date: ${rpc.error.message}`);
        }
        lastRpcErr = new Error(rpc.error.message);
      } catch (e) {
        if (!isNetworkMessage(e?.message)) throw e;
        lastRpcErr = e;
      }
      await sleep(700 * attempt);
    }
    if (lastRpcErr) throw new Error(`RPC ensure_sessions_for_date: ${lastRpcErr.message}`);
  }

  console.log("\n===== RINGKASAN DATA DEMO =====");
  console.log(`Tanggal acuan : ${today} (Asia/Jakarta)`);
  console.log(`Akun          : ${counts.admin} admin, ${counts.guru} guru, ${counts.siswa} siswa aktif`);
  console.log(`Kelas         : ${classRows.length}`);
  for (const c of classSummary) console.log(`  - ${c.name}: ${c.count} siswa`);
  console.log(`Mapel         : ${counts.mapel}`);
  console.log(`Jadwal        : ${counts.jadwal}`);
  console.log(`Penugasan     : ${counts.penugasan}`);
  console.log(`Semester      : ${counts.semester} (aktif: ${activeSemester?.name ?? "-"})`);
  console.log(`Hari libur    : ${counts.libur}`);
  console.log(`Sesi absensi  : ${counts.sesi} (hari ini: ${todaySessions})`);
  console.log(`Catatan hadir : ${counts.kehadiran} (hari ini: ${todayRecords})`);
  console.log(`Izin/sakit    : ${counts.izin} (pending: ${counts.izinPending})`);
  console.log(`RPC ensure_sessions_for_date('${today}') menambah ${ensuredNew} sesi (idempoten).`);
  console.log("\nAkun demo:");
  console.log("  Admin : admin@sekolah.id / admin1234");
  console.log("  Guru  : guru@sekolah.id  / guru1234");
  console.log("  Siswa : siswa@sekolah.id / siswa1234");
  console.log("  Guru lain : guru2..guru9@sekolah.id / guru1234");
  console.log("  Siswa lain: siswa2..siswa60@sekolah.id / siswa1234");
}

// ---------- Main ----------
async function main() {
  const today = todayJakarta();
  console.log(`===== SEED DEMO ABSENSI — tanggal acuan ${today} (Asia/Jakarta) =====`);
  await connectAdmin();
  await loadAndUpdateSchool();
  await cleanupOperational();

  const info = academicInfo(today);
  await seedSubjects();
  await seedClasses(info.academicYear);
  await seedTeachersAndStudents();

  const holidaySet = await seedSemestersAndHolidays(today);
  const schedules = await seedSchedules();
  await seedSessionsAndAttendance(today, holidaySet, schedules);
  await seedLeaveRequests(today);

  await verifyAndReport(today);
  console.log("\nSelesai. Data demo siap untuk interview.");
}

main().catch((err) => {
  console.error("\nSEED DEMO GAGAL:", err?.message ?? err);
  process.exitCode = 1;
});

