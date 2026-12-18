# APK Android — Absensi Sekolah

Aplikasi Flutter role-aware untuk **siswa**, **guru**, dan **admin**.
Dokumentasi lengkap proyek ada di [README utama](../../README.md).

## Fitur utama

- **Siswa** — Absen QR gerbang + selfie + GPS geofence, riwayat kehadiran, pengajuan izin/sakit dengan lampiran, profil.
- **Guru** — daftar sesi kelas yang diampu, tandai kehadiran siswa per sesi, tinjau pengajuan izin kelas.
- **Admin** — profil ringkas beserta pintasan informasi webapp & Kios Gerbang.

## Menjalankan lokal

```bash
flutter pub get
flutter run \
  --dart-define=SUPABASE_URL=https://<project>.supabase.co \
  --dart-define=SUPABASE_ANON_KEY=<anon-key>
```

## Pemeriksaan

```bash
flutter analyze --no-pub
flutter test --no-pub
```

## Build rilis

```bash
flutter build apk --release --split-per-abi \
  --dart-define=SUPABASE_URL=https://<project>.supabase.co \
  --dart-define=SUPABASE_ANON_KEY=<anon-key>
```

APK ditandatangani memakai `android/key.properties` + `android/app/upload-keystore.jks`
(keduanya tidak di-commit). Di CI, isi repository secrets berikut agar signing identik:
`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `ANDROID_STORE_PASSWORD`.
