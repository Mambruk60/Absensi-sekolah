## Ringkasan

<!-- Jelaskan perubahan yang dilakukan dan alasan singkatnya. -->

## Jenis perubahan

- [ ] `feat` — fitur baru
- [ ] `fix` — perbaikan bug
- [ ] `docs` — dokumentasi / landing page
- [ ] `refactor` / `chore` / `ci` — perawatan
- [ ] Perubahan yang merusak kompatibilitas (breaking change)

## Komponen terdampak

- [ ] Webapp (`apps/web`)
- [ ] APK Android (`apps/mobile`)
- [ ] Backend / migrasi (`supabase`)
- [ ] Landing page (`docs`)
- [ ] CI / dokumentasi

## Pengujian

<!-- Tuliskan perintah yang dijalankan dan hasilnya. -->

- [ ] `npm run lint` dan `npm run typecheck` (webapp)
- [ ] `npm run build` (webapp)
- [ ] `flutter analyze --no-pub` (APK)
- [ ] `flutter test --no-pub` (APK)
- [ ] Diuji manual di perangkat/browser

## Checklist

- [ ] Tidak ada rahasia (`.env.local`, service role key, keystore) yang ikut ter-commit.
- [ ] Dokumentasi/README diperbarui bila perilaku berubah.
- [ ] Migrasi database baru bersifat aditif dan berurutan.
