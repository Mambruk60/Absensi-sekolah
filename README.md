# Absensi Sekolah

Sistem absensi siswa sekolah: **APK Android role-aware** untuk siswa, guru, dan admin (ringkas) + **webapp manajemen** untuk admin/guru, dengan **Supabase** sebagai backend.

## Stack

| Komponen | Teknologi |
|---|---|
| APK siswa | Flutter (Android) |
| Webapp manajemen | Next.js 16 + Tailwind CSS 4 |
| Backend | Supabase (Postgres, Auth, Storage, Edge Functions) |

## Fitur

- **Absensi harian otomatis** (gerbang): sesi masuk/pulang dibuat sendiri setiap hari dari jam sekolah - admin tidak perlu membuka sesi; scan QR + selfie + GPS geofence; deteksi terlambat
- **Kios Gerbang**: layar QR penuh untuk gerbang, token berganti tiap 30 detik
- **Absensi per mata pelajaran**: sesi mapel otomatis dari jadwal pelajaran; guru tinggal menampilkan QR
- **Jadwal & semester**: jadwal pelajaran per kelas per semester; saat pindah semester, semester lama diarsipkan dan fokus pindah ke yang baru
- **Kalender mengajar & libur**: kalender bulanan berisi jadwal, sesi, dan hari libur yang bisa diedit
- **Izin/sakit**: pengajuan dari APK (dengan lampiran surat), approval di webapp
- **Laporan**: rekap per siswa per bulan, filter kelas, export CSV
- **Perlindungan & fallback lapangan**: token QR kedaluwarsa (3 menit), token lama tetap diterima saat transisi rotasi, 1 akun = 1 HP (bisa di-reset admin), guru piket bisa menandai manual
- **APK role-aware**: setelah login APK memilih shell sesuai `profiles.role` — siswa (Absen QR · Riwayat · Izin · Profil), guru (Absen Siswa per sesi kelas yang diampu · tinjau Izin · Profil), admin (Profil + pintasan informasi webapp/Kios Gerbang)
- **Role-based access**: admin, guru, siswa (Row Level Security di database)

## Struktur

```
absensi/
├── apps/
│   ├── mobile/                 # APK Flutter
│   │   └── lib/features/       # auth, home, scan, attendance, history, leave, profile, teacher
│   └── web/                    # Next.js webapp manajemen
│       ├── src/app/(dashboard) # dashboard, siswa, guru, kelas, mapel, sesi, izin, laporan, pengaturan
│       ├── scripts/seed-users.mjs, seed-demo.mjs
│       └── .env.local.example
├── supabase/
│   ├── migrations/             # 0001 init, 0002 RLS, 0003 storage, 0004 realtime
│   ├── functions/              # submit-attendance, admin-create-user
│   └── seed.sql
└── README.md
```

## Setup Backend (Supabase)

1. Buat project di [supabase.com](https://supabase.com) (atau jalankan stack lokal dengan Docker).
2. Terapkan migrasi - salah satu cara:
   - **SQL Editor**: jalankan isi `supabase/migrations/*.sql` berurutan, lalu `supabase/seed.sql`.
   - **Supabase CLI** (butuh project ref + akses):
     ```
     npx supabase link --project-ref <ref>
     npx supabase db push
     ```
3. Deploy edge functions:
   ```
   npx supabase functions deploy submit-attendance
   npx supabase functions deploy admin-create-user
   ```
   `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` sudah tersedia otomatis di environment edge function Supabase.
4. Catat **Project URL** dan **anon/publishable key** dari Dashboard > Settings > API.

## Webapp Manajemen

```bash
cd apps/web
npm install
# salin .env.local.example menjadi .env.local lalu isi:
#   NEXT_PUBLIC_SUPABASE_URL=...
#   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
#   SUPABASE_SERVICE_ROLE_KEY=...   (hanya untuk seed akun demo)
npm run dev
```

Membuat akun demo (admin, guru, siswa) setelah env terisi:

```bash
node scripts/seed-users.mjs
```

Akun demo: `admin@sekolah.id / admin1234`, `guru@sekolah.id / guru1234`, `siswa@sekolah.id / siswa1234`.

### Data demo lengkap (siap interview)

Setelah akun admin ada, isi seluruh data demo relatif terhadap tanggal hari ini:

```bash
cd apps/web
# project remote wajib menyetujui peringatan seed data demo:
ALLOW_DEMO_SEED=1 node scripts/seed-demo.mjs
```

Yang dihasilkan: 6 kelas × 10 siswa (60 siswa), 9 guru + wali kelas + penugasan mengajar, 9 mapel, semester aktif + arsip, 120 jadwal Senin–Jumat, hari libur, sesi gerbang & mapel + catatan kehadiran 30 hari terakhir (termasuk sesi hari ini), serta 12 pengajuan izin/sakit (pending/approved/rejected) dengan contoh lampiran. Jika `SUPABASE_SERVICE_ROLE_KEY` kosong, script login sebagai admin dan membuat akun baru lewat edge function `admin-create-user`; akun yang sudah ada dicocokkan lewat NIS/NIP sehingga aman dijalankan ulang.

> **Peringatan:** `seed-demo.mjs` mengosongkan data operasional sekolah demo (kelas, mapel, jadwal, semester, sesi, kehadiran, izin, libur) sebelum menyusun ulang. Akun auth & profil lama tidak dihapus. Akun tambahan demo: `guru2..guru9@sekolah.id / guru1234`, `siswa2..siswa60@sekolah.id / siswa1234`.

## APK Android

```bash
cd apps/mobile
flutter pub get
flutter run --dart-define=SUPABASE_URL=https://<project>.supabase.co \
            --dart-define=SUPABASE_ANON_KEY=<anon-key>
```

Build APK release:

```bash
flutter build apk --release \
  --dart-define=SUPABASE_URL=https://<project>.supabase.co \
  --dart-define=SUPABASE_ANON_KEY=<anon-key>
```

Hasil: `build/app/outputs/flutter-apk/app-release.apk`.

### Signing release

APK release ditandatangani keystore milik proyek ini:

- `apps/mobile/android/app/upload-keystore.jks`
- `apps/mobile/android/key.properties`

Keduanya **sengaja tidak masuk git** (lihat `.gitignore`). Simpan dengan aman dan backup — tanpa keduanya, versi update APK tidak bisa ditandatangani dengan identitas yang sama (update di HP pengguna akan ditolak).

## Desain

- Arah visual: **School Blue** (primer `#2563EB`, aksen `#F59E0B`), tema terang
- Font: Plus Jakarta Sans
- Warna status: hadir hijau, terlambat kuning, izin biru, sakit ungu, alfa merah
- Ikon: Lucide (web), Material Symbols (APK)
- Chart: Recharts (donut hari ini, tren 14 hari, bar per kelas)
- App icon & favicon: digenerate `apps/mobile/tool/generate_icon.ps1` (gradasi School Blue, kartu absen dengan centang, aksen kuning)

## Keamanan Absensi

- Token QR divalidasi server (siswa tidak bisa membaca token)
- Geofence dihitung di edge function (fake GPS di HP tidak berpengaruh)
- 1 akun = 1 perangkat (device binding)
- Selfie tersimpan sebagai bukti
- Koreksi kehadiran tercatat di audit log

## Status Fase

- [x] Fase 0: setup monorepo (Flutter + Next.js)
- [x] Fase 1: skema database + RLS + edge functions
- [x] Fase 2: webapp inti (dashboard, data master, sesi, izin, laporan, pengaturan)
- [x] Fase 3: APK inti (login, scan QR, selfie + GPS, riwayat, izin, profil)
- [x] APK debug berhasil dibangun: `apps/mobile/build/app/outputs/flutter-apk/app-debug.apk`
- [x] Uji end-to-end pada project Supabase nyata: login admin, pengaturan sekolah, sesi QR, validasi edge function (QR palsu, geofence, terlambat, dobel)
- [x] App icon kustom + favicon web
- [x] APK release bertanda tangan keystore sendiri: `app-release.apk`
- [x] Semester & jadwal pelajaran, sesi otomatis harian + per mapel, kalender mengajar & libur, kios gerbang
- [x] Hardening lapangan: TTL token QR, toleransi rotasi token, reset perangkat, tandai manual, tampilan jam WIB
- [x] APK role-aware: shell per role + guard rute, guru menandai kehadiran siswa per sesi kelas yang diampu & meninjau izin kelasnya, admin ringkas
- [ ] Notifikasi (WhatsApp/email ke orang tua) & penyempurnaan laporan
- [ ] Deploy webapp ke hosting
