# Webapp Manajemen — Absensi Sekolah

Panel admin & guru berbasis **Next.js 16 (App Router)**, **React 19**, **Tailwind CSS 4**, dan **Supabase**.
Dokumentasi lengkap proyek ada di [README utama](../../README.md).

## Menjalankan lokal

```bash
npm install
cp .env.local.example .env.local   # isi NEXT_PUBLIC_SUPABASE_URL & NEXT_PUBLIC_SUPABASE_ANON_KEY
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000).

## Skrip

| Perintah | Keterangan |
| --- | --- |
| `npm run dev` | Jalankan server pengembangan |
| `npm run build` | Build produksi (output standalone) |
| `npm run start` | Jalankan hasil build produksi |
| `npm run lint` | ESLint |
| `npm run typecheck` | Pemeriksaan tipe TypeScript (`tsc --noEmit`) |

## Seed data demo

```bash
node scripts/seed-users.mjs                      # akun admin, guru, siswa
ALLOW_DEMO_SEED=1 node scripts/seed-demo.mjs     # data sekolah lengkap
```

Lihat [README utama](../../README.md#data-demo-lengkap-siap-interview) untuk daftar akun dan peringatan seed.

## Container (GHCR)

Image dipublikasikan otomatis oleh workflow `Publish Webapp Package` ke:

```bash
docker pull ghcr.io/mambruk60/absensi-sekolah-web:latest
docker run --rm -p 3000:3000 ghcr.io/mambruk60/absensi-sekolah-web:latest
```

Nilai `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_ANON_KEY` di-inline saat build.
Build manual dengan konfigurasi sendiri:

```bash
docker build -t absensi-web \
  --build-arg NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co \
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key> .
```
