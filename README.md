<div align="center">

# Absensi Sekolah

**Sistem absensi siswa sekolah** — APK Android role-aware untuk siswa, guru, dan admin, webapp manajemen untuk admin & guru, dan backend Supabase dengan verifikasi QR, GPS geofence, dan selfie.

[![CI](https://github.com/Mambruk60/Absensi-sekolah/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Mambruk60/Absensi-sekolah/actions/workflows/ci.yml)
[![Release APK](https://img.shields.io/github/v/release/Mambruk60/Absensi-sekolah?sort=semver&display_name=release)](https://github.com/Mambruk60/Absensi-sekolah/releases/latest)
[![Landing Page](https://img.shields.io/badge/landing_page-live-2563eb)](https://mambruk60.github.io/Absensi-sekolah/)
[![License: MIT](https://img.shields.io/badge/license-MIT-10b981.svg)](LICENSE)
[![Flutter](https://img.shields.io/badge/Flutter-3.47-02569B?logo=flutter&logoColor=white)](https://flutter.dev)
[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20RLS-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com)

[Landing Page](https://mambruk60.github.io/Absensi-sekolah/) · [Unduh APK](https://github.com/Mambruk60/Absensi-sekolah/releases/latest) · [Package Webapp](https://github.com/Mambruk60/Absensi-sekolah/pkgs/container/absensi-sekolah-web) · [Lapor Bug](https://github.com/Mambruk60/Absensi-sekolah/issues/new/choose)

<img src="docs/preview.png" alt="Preview landing page Absensi Sekolah" width="860" />

</div>

## Daftar isi

- [Fitur utama](#fitur-utama)
- [Arsitektur](#arsitektur)
- [Tech stack](#tech-stack)
- [Struktur proyek](#struktur-proyek)
- [Mulai cepat](#mulai-cepat)
- [Akun & data demo](#akun--data-demo)
- [Deployment, rilis & package](#deployment-rilis--package)
- [Keamanan](#keamanan)
- [Kualitas & CI](#kualitas--ci)
- [Roadmap](#roadmap)
- [Kontribusi & lisensi](#kontribusi--lisensi)

## Fitur utama

### APK Android (role-aware)

Setelah login, APK memilih shell sesuai `profiles.role` dan melindungi rute dengan guard:

| Role | Fitur |
| --- | --- |
| **Siswa** | Absen QR gerbang + selfie + GPS geofence, riwayat kehadiran, pengajuan izin/sakit dengan lampiran, profil & info perangkat |
| **Guru** | Daftar sesi kelas yang diampu, tandai kehadiran siswa per sesi (hadir/terlambat/izin/sakit/alfa), tinjau pengajuan izin kelas |
| **Admin** | Profil ringkas beserta pintasan informasi webapp & Kios Gerbang |

### Webapp manajemen

- Dashboard kehadiran (komposisi hari ini, tren 14 hari, kehadiran per kelas, daftar perlu perhatian)
- Data master: siswa, guru, kelas, mata pelajaran, jadwal, semester (aktif & arsip)
- Sesi absensi: sesi gerbang otomatis + sesi mapel dari jadwal, termasuk sesi gabungan multi-kelas
- Kios Gerbang: layar QR penuh dengan token berganti tiap 30 detik
- Izin & sakit: approval/reject dengan lampiran surat
- Laporan: rekap per siswa per bulan, filter kelas, export CSV, kalender mengajar & hari libur
- Pengaturan sekolah, jam absensi, dan geofence

### Backend & keamanan absensi

- **Validasi di server** — token QR, geofence, dan status terlambat dihitung di edge function `submit-attendance`
- **Row Level Security** untuk seluruh tabel dan Supabase Storage
- **Anti titip absen** — 1 akun = 1 perangkat (dapat di-reset admin), TTL token QR, selfie tersimpan sebagai bukti
- **Kode cadangan 6 digit** dan penandaan manual oleh guru piket sebagai fallback lapangan
- **Audit log** untuk koreksi kehadiran, penolakan, dan pengambilalihan sesi
- **Tutup sesi otomatis** menandai siswa belum absen sebagai izin/alfa sesuai kebijakan sekolah

## Arsitektur

```mermaid
flowchart LR
  subgraph Klien
    S[APK Siswa]
    G[APK Guru]
    W[Webapp Admin & Guru]
    K[Kios Gerbang]
  end

  subgraph Supabase
    EF[Edge Function<br/>submit-attendance]
    AU[Edge Function<br/>admin-create-user]
    DB[(Postgres + RLS)]
    ST[Storage<br/>selfie & lampiran izin]
  end

  S -->|QR + selfie + GPS| EF
  EF --> DB
  EF --> ST
  S --> DB
  G --> DB
  W --> DB
  W --> AU
  W --> ST
  K -.->|token QR berganti| S
```

## Tech stack

| Komponen | Teknologi |
| --- | --- |
| APK Android | Flutter 3.47, Riverpod, go_router, mobile_scanner, geolocator, Supabase Flutter |
| Webapp manajemen | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Recharts, Supabase JS |
| Backend | Supabase (Postgres, Auth, Row Level Security, Storage, Edge Functions/Deno) |
| Landing page | HTML/CSS/SVG statis tanpa dependensi eksternal (`docs/index.html`) |
| CI/CD | GitHub Actions, GHCR (container image), GitHub Releases, GitHub Pages |

## Struktur proyek

```text
absensi/
├── .github/
│   ├── ISSUE_TEMPLATE/          # Form lapor bug & usul fitur
│   ├── workflows/               # ci.yml, release.yml, publish-container.yml
│   ├── dependabot.yml
│   └── PULL_REQUEST_TEMPLATE.md
├── apps/
│   ├── mobile/                  # APK Flutter role-aware
│   │   ├── lib/core/            # config, router, theme, utils, widgets
│   │   ├── lib/features/        # auth, home, scan, attendance, history, leave, teacher, profile
│   │   ├── test/                # unit test
│   │   └── android/             # konfigurasi Android & signing lokal (tidak di-commit)
│   └── web/                     # Webapp Next.js
│       ├── src/app/(dashboard)/ # dashboard, siswa, guru, kelas, mapel, jadwal, semester, sesi, izin, laporan, pengaturan, gerbang
│       ├── src/components/      # UI, sidebar, charts, kalender, setup notice
│       ├── src/lib/             # auth, hooks, supabase, format, types
│       ├── scripts/             # seed-users.mjs, seed-demo.mjs
│       ├── Dockerfile           # image standalone untuk GHCR
│       └── .env.local.example
├── docs/                        # Landing page statis (GitHub Pages)
├── supabase/
│   ├── migrations/              # 0001 init … 0009 multi-kelas
│   ├── functions/               # submit-attendance, admin-create-user
│   ├── seed.sql
│   └── setup.sql
├── compose.yaml
├── CHANGELOG.md
├── CONTRIBUTING.md
├── SECURITY.md
└── LICENSE
```

## Mulai cepat

### Prasyarat

- Node.js **>= 20.9** (disarankan 24) & npm
- Flutter **3.47+** dengan Android SDK (untuk APK)
- Project [Supabase](https://supabase.com) (atau Supabase CLI + Docker)

### 1. Backend Supabase

1. Buat project di Supabase, lalu terapkan migrasi melalui **SQL Editor** (jalankan `supabase/migrations/*.sql` berurutan, lalu `supabase/seed.sql`) atau Supabase CLI:
   ```bash
   npx supabase link --project-ref <ref>
   npx supabase db push
   ```
2. Deploy edge functions:
   ```bash
   npx supabase functions deploy submit-attendance
   npx supabase functions deploy admin-create-user
   ```
   `SUPABASE_URL`, `SUPABASE_ANON_KEY`, dan `SUPABASE_SERVICE_ROLE_KEY` tersedia otomatis di environment edge function.
3. Catat **Project URL** dan **anon/publishable key** dari Dashboard → Project Settings → API.

### 2. Webapp manajemen

```bash
cd apps/web
npm ci
cp .env.local.example .env.local   # isi NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000). Untuk seed akun demo, tambahkan `SUPABASE_SERVICE_ROLE_KEY` (hanya untuk script lokal, jangan pernah dipakai di browser).

### 3. APK Android

```bash
cd apps/mobile
flutter pub get
flutter run \
  --dart-define=SUPABASE_URL=https://<project>.supabase.co \
  --dart-define=SUPABASE_ANON_KEY=<anon-key>
```

Build APK release lokal:

```bash
flutter build apk --release --split-per-abi \
  --dart-define=SUPABASE_URL=https://<project>.supabase.co \
  --dart-define=SUPABASE_ANON_KEY=<anon-key>
```

APK ditandatangani memakai `android/key.properties` + `android/app/upload-keystore.jks` yang **tidak di-commit**. Tanpa file tersebut, Gradle memakai debug signing.

## Akun & data demo

| Peran | Email | Password |
| --- | --- | --- |
| Admin | `admin@sekolah.id` | `admin1234` |
| Guru | `guru@sekolah.id` | `guru1234` |
| Siswa | `siswa@sekolah.id` | `siswa1234` |

Akun tambahan hasil seed: `guru2..guru9@sekolah.id / guru1234` dan `siswa2..siswa60@sekolah.id / siswa1234`.

### Data demo lengkap (siap interview)

```bash
cd apps/web
node scripts/seed-users.mjs                    # akun admin, guru, siswa
ALLOW_DEMO_SEED=1 node scripts/seed-demo.mjs   # data sekolah lengkap
```

Yang dihasilkan: **6 kelas × 10 siswa (60 siswa)**, 9 guru + wali kelas + penugasan mengajar, 9 mapel, semester aktif + arsip, 120 jadwal Senin–Jumat, hari libur, sesi gerbang & mapel + catatan kehadiran **30 hari terakhir** (termasuk sesi hari ini), serta **12 pengajuan izin/sakit** (pending/approved/rejected) dengan contoh lampiran. Jika `SUPABASE_SERVICE_ROLE_KEY` kosong, script login sebagai admin dan membuat akun baru lewat edge function `admin-create-user`; akun yang sudah ada dicocokkan lewat NIS/NIP sehingga aman dijalankan ulang.

> **Peringatan:** `seed-demo.mjs` mengosongkan data operasional sekolah demo (kelas, mapel, jadwal, semester, sesi, kehadiran, izin, libur) sebelum menyusun ulang. Akun auth & profil lama tidak dihapus.

## Deployment, rilis & package

### Landing page — GitHub Pages

Landing page statis ada di [`docs/index.html`](docs/index.html) dan otomatis ter-deploy ke GitHub Pages dari branch `main` folder `/docs`:

**https://mambruk60.github.io/Absensi-sekolah/**

Halaman ini mandiri (tanpa CDN/dependensi eksternal), responsif, mendukung `prefers-reduced-motion`, dan berisi animasi buku absensi looping serta alur absensi sekolah.

### Webapp — GitHub Container Registry (GHCR)

Workflow [`publish-container.yml`](.github/workflows/publish-container.yml) membangun image standalone dan mempublikasikannya ke:

```bash
docker pull ghcr.io/mambruk60/absensi-sekolah-web:latest
docker run --rm -p 3000:3000 ghcr.io/mambruk60/absensi-sekolah-web:latest
```

Image diberi tag `latest`, `main`, `sha-<commit>`, serta `1.0.0` / `1.0` saat rilis tag `v*` dibuat. Nilai `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_ANON_KEY` diambil dari **Repository Variables** (`SUPABASE_URL`, `SUPABASE_ANON_KEY`) saat build. Alternatif lokal:

```bash
cp apps/web/.env.local.example .env   # isi kredensial build
docker compose up --build
```

### Release APK — GitHub Releases

Workflow [`release.yml`](.github/workflows/release.yml) berjalan otomatis saat tag `v*` di-push: menjalankan analyze/test, membangun APK release split-per-ABI, menghitung `SHA256SUMS.txt`, lalu mempublikasikan GitHub Release.

Untuk signing identik dengan keystore proyek, isi **Repository Secrets** berikut:

| Secret | Isi |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Base64 dari `upload-keystore.jks` |
| `ANDROID_KEY_ALIAS` | Alias key |
| `ANDROID_KEY_PASSWORD` | Password key |
| `ANDROID_STORE_PASSWORD` | Password keystore |

Tanpa secrets tersebut, workflow tetap berjalan dengan debug signing. Rilis APK siap unduh tersedia di halaman [Releases](https://github.com/Mambruk60/Absensi-sekolah/releases/latest).

### Alur rilis versi baru

```bash
# 1. Perbarui versi di apps/mobile/pubspec.yaml, apps/web/package.json, CHANGELOG.md
# 2. Commit perubahan, lalu buat & push tag
git tag -a v1.0.0 -m "Absensi Sekolah v1.0.0"
git push origin main --tags
```

## Keamanan

- Token QR divalidasi server (siswa tidak dapat membaca token), TTL 3 menit dengan toleransi rotasi.
- Geofence dihitung di edge function sehingga fake GPS di perangkat tidak berpengaruh.
- Device binding 1 akun = 1 perangkat; reset perangkat oleh admin tercatat.
- Selfie kehadiran dan lampiran izin disimpan di Supabase Storage dengan policy ketat.
- Jangan pernah meng-commit `.env.local`, service role key, `key.properties`, atau `*.jks`.
- Laporkan kerentanan secara privat melalui [SECURITY.md](SECURITY.md).

## Kualitas & CI

Workflow [`ci.yml`](.github/workflows/ci.yml) berjalan pada setiap push ke `main` dan pull request:

| Job | Pemeriksaan |
| --- | --- |
| Webapp | `npm ci` → `npm run lint` → `npm run typecheck` → `npm run build` |
| APK Android | `flutter pub get` → `flutter analyze --no-pub` → `flutter test --no-pub` |

Pemeriksaan lokal yang sama dapat dijalankan sebelum membuat pull request (lihat [CONTRIBUTING.md](CONTRIBUTING.md)).

<img src="docs/screenshots/webapp-dashboard.png" alt="Dashboard webapp manajemen Absensi Sekolah" width="860" />

## Roadmap

- [x] Fase 0 — setup monorepo (Flutter + Next.js)
- [x] Fase 1 — skema database + RLS + edge functions
- [x] Fase 2 — webapp inti (dashboard, data master, sesi, izin, laporan, pengaturan)
- [x] Fase 3 — APK inti (login, scan QR, selfie + GPS, riwayat, izin, profil)
- [x] Semester & jadwal, sesi otomatis harian + per mapel, kalender mengajar & libur, kios gerbang
- [x] Hardening lapangan: TTL token QR, toleransi rotasi, reset perangkat, tandai manual, koreksi & audit log
- [x] APK role-aware: shell per role, guru menandai kehadiran per sesi & meninjau izin, admin ringkas
- [x] Landing page statis + GitHub Pages, CI/CD, GitHub Release, package container GHCR
- [ ] Notifikasi WhatsApp/email ke orang tua
- [ ] Deploy webapp ke hosting dengan domain kustom
- [ ] Widget jadwal & rekap nilai per mapel

## Kontribusi & lisensi

Kontribusi terbuka untuk siapa saja. Baca [CONTRIBUTING.md](CONTRIBUTING.md) dan [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) sebelum membuka pull request. Riwayat perubahan ada di [CHANGELOG.md](CHANGELOG.md).

Dirilis di bawah lisensi [MIT](LICENSE) — © 2026 Naonao.
