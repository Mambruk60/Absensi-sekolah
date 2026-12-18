# Kebijakan Keamanan

## Versi yang didukung

Perbaikan keamanan diberikan untuk versi terbaru di branch `main` dan rilis stabil terakhir.

| Versi | Didukung |
| ----- | -------- |
| 1.0.x | ✅ |
| < 1.0 | ❌ |

## Melaporkan kerentanan

**Jangan** membuat issue publik untuk kerentanan keamanan. Gunakan
[GitHub Security Advisories](https://github.com/Mambruk60/Absensi-sekolah/security/advisories/new)
agar laporan dapat ditangani secara privat.

Sertakan:

- deskripsi singkat dan dampak kerentanan,
- langkah reproduksi atau proof of concept,
- versi/komponen yang terdampak (webapp, APK, edge function, atau skema RLS),
- saran perbaikan bila ada.

Kami berusaha memberi konfirmasi awal dalam 3 hari kerja dan memperbarui
perkembangan perbaikan secara berkala.

## Prinsip keamanan proyek

- Validasi token QR, geofence, dan status terlambat dihitung **di server** melalui edge function `submit-attendance`.
- Semua tabel dilindungi **Row Level Security**; akses admin/guru/siswa dibatasi lewat policy dan pengecekan role.
- Tidak ada `SUPABASE_SERVICE_ROLE_KEY`, keystore Android, maupun file `.env.local` yang boleh di-commit.
- Akun demo yang tercantum di README sengaja publik untuk lingkungan demo; jangan gunakan kredensial tersebut di lingkungan produksi.
- Selfie kehadiran dan lampiran izin disimpan di Supabase Storage dengan akses berbasis policy.

## Konfigurasi rahasia

Simpan rahasia hanya di:

- Environment variables hosting (webapp),
- `--dart-define` saat build APK,
- GitHub Actions Secrets untuk pipeline rilis (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `ANDROID_STORE_PASSWORD`).
