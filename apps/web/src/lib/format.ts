import { format, parseISO } from "date-fns";
import { id as idLocale } from "date-fns/locale";

export const fmtDate = (value?: string | null) =>
  value ? format(parseISO(value), "d MMM yyyy", { locale: idLocale }) : "-";

export const fmtDateTime = (value?: string | null) =>
  value
    ? format(parseISO(value), "d MMM yyyy HH:mm", { locale: idLocale })
    : "-";

export const fmtTime = (value?: string | null) =>
  value ? format(parseISO(value), "HH:mm") : "-";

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
