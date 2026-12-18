# Changelog

Semua perubahan penting pada proyek ini didokumentasikan di file ini.
Format mengikuti [Keep a Changelog](https://keepachangelog.com/id-ID/1.1.0/)
dan [Semantic Versioning](https://semver.org/lang/id/).

## [1.0.0] - 2026-12-19

Rilis stabil pertama **Absensi Sekolah**.

### Ditambahkan

- **APK Android role-aware** (Flutter): shell terpisah untuk siswa, guru, dan admin dengan guard rute berbasis `profiles.role`.
- **Mode guru di APK**: daftar sesi kelas yang diampu, penandaan kehadiran siswa per sesi, dan peninjauan pengajuan izin kelas.
- **Absensi gerbang**: scan QR kios, selfie, verifikasi GPS geofence di edge function, deteksi terlambat, dan riwayat kehadiran.
- **Absensi per mata pelajaran**: sesi otomatis dari jadwal semester, termasuk sesi gabungan multi-kelas (`class_ids`) dan kode cadangan 6 digit.
- **Webapp manajemen** (Next.js 16): dashboard, data siswa/guru/kelas/mapel, jadwal & semester, kalender mengajar, hari libur, kios gerbang, sesi, izin, laporan + export CSV, dan pengaturan sekolah.
- **Seed data demo lengkap** (`scripts/seed-demo.mjs`): 6 kelas × 10 siswa, 9 guru, 9 mapel, 120 jadwal, riwayat kehadiran 30 hari, dan 12 pengajuan izin dengan lampiran; idempoten dan aman dijalankan ulang.
- **Landing page statis** di `docs/index.html` dengan animasi buku absensi dan alur absensi looping, siap deploy ke GitHub Pages.
- **Dokumentasi & komunitas**: README lengkap, LICENSE (MIT), CONTRIBUTING, SECURITY, CODE_OF_CONDUCT, CHANGELOG, issue/PR template, dan Dependabot.
- **CI/CD**: workflow GitHub Actions untuk lint/typecheck/build webapp, analyze/test APK, rilis APK berbasis tag, dan publikasi image container webapp ke GHCR.

### Keamanan

- Token QR divalidasi di server dengan TTL dan toleransi rotasi.
- Geofence dihitung di server sehingga fake GPS tidak berpengaruh.
- Device binding 1 akun = 1 perangkat, dapat di-reset admin.
- Audit log untuk koreksi kehadiran, penolakan, dan pengambilalihan sesi.
- Row Level Security untuk seluruh tabel dan Supabase Storage.

[1.0.0]: https://github.com/Mambruk60/Absensi-sekolah/releases/tag/v1.0.0
