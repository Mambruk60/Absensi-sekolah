/**
 * Format tanggal/jam dalam zona waktu sekolah, bukan zona perangkat.
 * Sekolah berada di Indonesia (WIB), jadi tampilan tetap konsisten
 * walau komputer/HP pengguna di-set ke zona waktu lain.
 */
export const SCHOOL_TZ = "Asia/Jakarta";

const dateFmt = new Intl.DateTimeFormat("id-ID", {
  timeZone: SCHOOL_TZ,
  day: "numeric",
  month: "short",
  year: "numeric",
});

const dateTimeFmt = new Intl.DateTimeFormat("id-ID", {
  timeZone: SCHOOL_TZ,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const timeFmt = new Intl.DateTimeFormat("id-ID", {
  timeZone: SCHOOL_TZ,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** Parse nilai ISO; string tanggal murni (yyyy-MM-dd) dianggap tengah malam WIB. */
function toDate(value: string): Date {
  return new Date(value.length === 10 ? `${value}T00:00:00+07:00` : value);
}

export const fmtDate = (value?: string | null) =>
  value ? dateFmt.format(toDate(value)) : "-";

export const fmtDateTime = (value?: string | null) =>
  value ? dateTimeFmt.format(toDate(value)) : "-";

export const fmtTime = (value?: string | null) =>
  value ? timeFmt.format(toDate(value)) : "-";

export const statusLabel: Record<string, string> = {
  hadir: "Hadir",
  terlambat: "Terlambat",
  izin: "Izin",
  sakit: "Sakit",
  alfa: "Alfa",
  pending: "Menunggu",
  approved: "Disetujui",
  rejected: "Ditolak",
};

/** Kelas Tailwind lengkap (statis) agar terbaca scanner Tailwind. */
export const statusClass: Record<string, string> = {
  hadir: "bg-hadir/10 text-hadir",
  terlambat: "bg-terlambat/10 text-terlambat",
  izin: "bg-izin/10 text-izin",
  sakit: "bg-sakit/10 text-sakit",
  alfa: "bg-alfa/10 text-alfa",
  pending: "bg-terlambat/10 text-terlambat",
  approved: "bg-hadir/10 text-hadir",
  rejected: "bg-alfa/10 text-alfa",
};

export const roleLabel: Record<string, string> = {
  admin: "Admin Sekolah",
  guru: "Guru",
  siswa: "Siswa",
};
