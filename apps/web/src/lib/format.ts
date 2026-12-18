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

function safeFormat(
  formatter: Intl.DateTimeFormat,
  value?: string | null
): string {
  if (!value) return "-";
  try {
    const date = toDate(value);
    return Number.isNaN(date.getTime()) ? "-" : formatter.format(date);
  } catch {
    return "-";
  }
}

/** Kunci tanggal (yyyy-MM-dd) dari sebuah instan dalam zona waktu sekolah. */
const ymdFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: SCHOOL_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const dayMonthFmt = new Intl.DateTimeFormat("id-ID", {
  timeZone: SCHOOL_TZ,
  day: "numeric",
  month: "short",
});

const fullDayFmt = new Intl.DateTimeFormat("id-ID", {
  timeZone: SCHOOL_TZ,
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** Tanggal hari ini dalam zona waktu sekolah, format yyyy-MM-dd. */
export function jakartaDateKey(input: Date | string = new Date()): string {
  return ymdFmt.format(input instanceof Date ? input : toDate(input));
}

/** Tambah hari pada kunci yyyy-MM-dd (aritmetika UTC, aman dari DST/lokal). */
export function jakartaAddDaysKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** Label ringkas "18 Des" untuk kunci yyyy-MM-dd. */
export function jakartaMonthDayLabel(key: string): string {
  return safeFormat(dayMonthFmt, key);
}

/** Label lengkap "Jumat, 18 Desember 2026" dari instan/kunci tanggal. */
export function jakartaFullDayLabel(input: Date | string = new Date()): string {
  const value = input instanceof Date ? input.toISOString() : input;
  return safeFormat(fullDayFmt, value);
}

/** Jam berjalan HH:mm:ss dalam zona waktu sekolah (digit dua angka, titik dua). */
export function jakartaClockHms(input: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: SCHOOL_TZ,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(input);
  const get = (t: string) =>
    parts.find((p) => p.type === t)?.value.padStart(2, "0") ?? "00";
  return `${get("hour")}:${get("minute")}:${get("second")}`;
}

/**
 * Ubah nilai input datetime-local ("yyyy-MM-ddTHH:mm") yang ditulis guru
 * sebagai jam dinding WIB menjadi instan UTC yang benar.
 * Indonesia tidak mengenal DST dan WIB = UTC+7 tetap.
 */
export function jakartaWallTimeToDate(value: string): Date {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return new Date(value);
  const [, y, mo, d, h, mi] = m.map(Number) as unknown as [
    string,
    number,
    number,
    number,
    number,
    number,
  ];
  return new Date(Date.UTC(y, mo - 1, d, h - 7, mi));
}

export const fmtDate = (value?: string | null) => safeFormat(dateFmt, value);

export const fmtDateTime = (value?: string | null) =>
  safeFormat(dateTimeFmt, value);

export const fmtTime = (value?: string | null) => {
  if (!value) return "-";
  // Waktu murni dari kolom `time` (mis. "07:00:00") tampil apa adanya.
  if (/^\d{2}:\d{2}(:\d{2})?$/.test(value)) return value.slice(0, 5);
  return safeFormat(timeFmt, value);
};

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

/** Kelas Tailwind lengkap (statis) agar terbaca scanner Tailwind.
 *  Warna TEKS status sengaja lebih gelap dari warna chart agar lolos
 *  kontras AA (>=4,5:1) pada ukuran badge 12px. */
export const statusClass: Record<string, string> = {
  hadir: "bg-emerald-500/10 text-emerald-700",
  terlambat: "bg-amber-500/10 text-amber-700",
  izin: "bg-blue-500/10 text-blue-700",
  sakit: "bg-violet-500/10 text-violet-700",
  alfa: "bg-red-500/10 text-red-700",
  pending: "bg-amber-500/10 text-amber-700",
  approved: "bg-emerald-500/10 text-emerald-700",
  rejected: "bg-red-500/10 text-red-700",
};

export const roleLabel: Record<string, string> = {
  admin: "Admin Sekolah",
  guru: "Guru",
  siswa: "Siswa",
};

/** Ubah pesan error database mentah menjadi pesan ramah berbahasa Indonesia. */
export function friendlyDbError(message: string): string {
  if (/profiles_nis_unique/i.test(message)) {
    return "NIS sudah dipakai siswa lain di sekolah ini.";
  }
  if (/profiles_nip_unique/i.test(message)) {
    return "NIP sudah dipakai guru lain di sekolah ini.";
  }
  if (/duplicate key/i.test(message)) {
    return "Data duplikat: nilai tersebut sudah dipakai.";
  }
  if (/row-level security/i.test(message)) {
    return "Izin tidak cukup. Hanya admin sekolah yang bisa melakukan perubahan ini.";
  }
  if (/violates check constraint|check constraint/i.test(message)) {
    return "Data tidak valid. Periksa kembali isian form.";
  }
  if (/violates foreign key/i.test(message)) {
    return "Data terkait tidak ditemukan. Muat ulang halaman lalu coba lagi.";
  }
  return message;
}
