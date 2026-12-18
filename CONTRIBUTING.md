# Panduan Kontribusi

Terima kasih sudah tertarik membantu pengembangan **Absensi Sekolah**.

## Menjalankan pemeriksaan lokal

Sebelum membuka pull request, pastikan semua pemeriksaan berikut lolos.

### Webapp (`apps/web`)

```bash
cd apps/web
npm ci
npm run lint
npm run typecheck
npm run build
```

### APK Android (`apps/mobile`)

```bash
cd apps/mobile
flutter pub get
flutter analyze --no-pub
flutter test --no-pub
```

## Alur kerja

1. Fork repositori (atau buat branch dari `main` bila punya akses tulis).
2. Gunakan nama branch deskriptif, misalnya `feat/nama-fitur` atau `fix/nama-bug`.
3. Tulis commit dengan format [Conventional Commits](https://www.conventionalcommits.org/), contoh:
   - `feat(mobile): tambah rekap izin per kelas`
   - `fix(web): perbaiki filter tanggal laporan`
   - `docs: perbarui panduan seed demo`
4. Buka pull request dengan mengisi template yang tersedia dan jelaskan hasil pengujian.
5. Jangan pernah meng-commit rahasia (`.env.local`, service role key, `key.properties`, `*.jks`).

## Gaya kode

- **Dart/Flutter**: ikuti `flutter_lints` dan format `dart format .`.
- **TypeScript/Next.js**: ikuti konfigurasi ESLint proyek dan pertahankan komponen kecil serta reusable.
- **SQL**: migrasi baru ditempatkan di `supabase/migrations/` dengan urutan timestamp dan bersifat idempoten bila memungkinkan.
- **Landing page**: `docs/index.html` harus tetap statis, tanpa dependensi eksternal, dan mendukung `prefers-reduced-motion`.

## Melaporkan bug

Gunakan issue template yang disediakan. Untuk kerentanan keamanan, ikuti [SECURITY.md](SECURITY.md).
