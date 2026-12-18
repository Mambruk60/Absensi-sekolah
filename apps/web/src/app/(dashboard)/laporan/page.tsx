"use client";

import { Download, FileSpreadsheet } from "lucide-react";
import { useMemo, useState } from "react";

import { Card, ErrorNotice, Notice, PageHeader, Spinner } from "@/components/ui";
import { jakartaDateKey } from "@/lib/format";
import { useAsync } from "@/lib/hooks";
import { supabase } from "@/lib/supabase";
import type { ClassRow } from "@/lib/types";

interface RecapRow {
  studentId: string;
  name: string;
  nis: string;
  classId: string | null;
  className: string;
  hadir: number;
  terlambat: number;
  izin: number;
  sakit: number;
  alfa: number;
  total: number;
}

function csvCell(v: string | number): string {
  let text = String(v);
  // Cegah formula injection: sel yang diawali karakter formula dinetralkan
  // dengan awalan apostrof.
  if (/^[=+\-@|%\t\r]/.test(text.trimStart())) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const csv = rows.map((r) => r.map(csvCell).join(",")).join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ReportPage() {
  const [month, setMonth] = useState(() => jakartaDateKey().slice(0, 7));
  const monthValid = /^\d{4}-\d{2}$/.test(month);
  const [classId, setClassId] = useState("");

  const classes = useAsync(async () => {
    const { data, error } = await supabase.from("classes").select("*").order("name");
    if (error) throw new Error(error.message);
    return (data ?? []) as ClassRow[];
  });

  const recap = useAsync(async () => {
    if (!/^\d{4}-\d{2}$/.test(month)) return [] as RecapRow[];
    const start = `${month}-01`;
    const [y, mo] = month.split("-").map(Number);
    const lastDay = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    const end = `${month}-${String(lastDay).padStart(2, "0")}`;

    const PAGE = 1000;

    const sessions: { id: string }[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from("attendance_sessions")
        .select("id")
        .gte("session_date", start)
        .lte("session_date", end)
        .range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      sessions.push(...((data ?? []) as { id: string }[]));
      if (!data || data.length < PAGE) break;
    }

    const students: { id: string; full_name: string; nis: string | null }[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, nis")
        .eq("role", "siswa")
        .order("full_name")
        .range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      students.push(
        ...((data ?? []) as { id: string; full_name: string; nis: string | null }[])
      );
      if (!data || data.length < PAGE) break;
    }

    const members: {
      class_id: string;
      student_id: string;
      classes: { name: string } | null;
    }[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from("class_members")
        .select("class_id, student_id, classes(name)")
        .range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      members.push(
        ...((data ?? []) as unknown as typeof members)
      );
      if (!data || data.length < PAGE) break;
    }

    const sessionIds = sessions.map((s) => s.id);
    const records: { student_id: string; status: string }[] = [];
    for (let i = 0; i < sessionIds.length; i += 200) {
      const chunk = sessionIds.slice(i, i + 200);
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase
          .from("attendance_records")
          .select("student_id, status")
          .in("session_id", chunk)
          .range(from, from + PAGE - 1);
        if (error) throw new Error(error.message);
        records.push(...((data ?? []) as typeof records));
        if (!data || data.length < PAGE) break;
      }
    }

    // Kelas utama per siswa (keanggotaan pertama menang).
    const classByStudent = new Map<
      string,
      { classId: string; className: string }
    >();
    for (const m of members) {
      if (classByStudent.has(m.student_id)) continue;
      classByStudent.set(m.student_id, {
        classId: m.class_id,
        className: m.classes?.name ?? "-",
      });
    }

    const byStudent = new Map<string, RecapRow>();
    for (const s of students) {
      const cls = classByStudent.get(s.id);
      byStudent.set(s.id, {
        studentId: s.id,
        name: s.full_name ?? "-",
        nis: s.nis ?? "-",
        classId: cls?.classId ?? null,
        className: cls?.className ?? "-",
        hadir: 0,
        terlambat: 0,
        izin: 0,
        sakit: 0,
        alfa: 0,
        total: 0,
      });
    }

    const STATUSES = ["hadir", "terlambat", "izin", "sakit", "alfa"] as const;
    for (const r of records) {
      const row = byStudent.get(r.student_id);
      if (!row) continue;
      if ((STATUSES as readonly string[]).includes(r.status)) {
        row[r.status as (typeof STATUSES)[number]] += 1;
      }
      row.total += 1;
    }

    return Array.from(byStudent.values());
  }, [month]);

  const filtered = useMemo(() => {
    const rows = recap.data ?? [];
    if (!classId) return rows;
    return rows.filter((r) => r.classId === classId);
  }, [recap.data, classId]);

  const summary = useMemo(() => {
    const totals = filtered.reduce(
      (acc, r) => {
        acc.hadir += r.hadir;
        acc.terlambat += r.terlambat;
        acc.izin += r.izin;
        acc.sakit += r.sakit;
        acc.alfa += r.alfa;
        acc.total += r.total;
        return acc;
      },
      { hadir: 0, terlambat: 0, izin: 0, sakit: 0, alfa: 0, total: 0 }
    );
    const percent =
      totals.total === 0
        ? 0
        : Math.round(((totals.hadir + totals.terlambat) / totals.total) * 100);
    return { ...totals, percent };
  }, [filtered]);

  const [sortBy, setSortBy] = useState<"alfa" | "nama" | "total">("alfa");

  const monthOptions = useMemo(() => {
    const [y, mo] = jakartaDateKey().split("-").map(Number);
    const out: { value: string; label: string }[] = [];
    for (let i = 0; i < 12; i++) {
      const d = new Date(Date.UTC(y, mo - 1 - i, 15));
      out.push({
        value: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`,
        label: new Intl.DateTimeFormat("id-ID", {
          timeZone: "UTC",
          month: "long",
          year: "numeric",
        }).format(d),
      });
    }
    return out;
  }, []);

  const sortedFiltered = useMemo(() => {
    const rows = [...filtered];
    if (sortBy === "alfa") rows.sort((a, b) => b.alfa - a.alfa);
    else if (sortBy === "total") rows.sort((a, b) => b.total - a.total);
    else rows.sort((a, b) => a.name.localeCompare(b.name, "id-ID"));
    return rows;
  }, [filtered, sortBy]);

  function exportCsv() {
    const rows: (string | number)[][] = [
      ["Nama", "NIS", "Kelas", "Hadir", "Terlambat", "Izin", "Sakit", "Alfa", "Total", "%"],
      ...sortedFiltered.map((r) => [
        r.name,
        r.nis,
        r.className,
        r.hadir,
        r.terlambat,
        r.izin,
        r.sakit,
        r.alfa,
        r.total,
        r.total === 0
          ? ""
          : Math.round(((r.hadir + r.terlambat) / r.total) * 100),
      ]),
    ];
    downloadCsv(`laporan-absensi-${month}.csv`, rows);
  }

  return (
    <div>
      <PageHeader
        title="Laporan"
        description="Rekap kehadiran per siswa untuk bulan yang dipilih."
        action={
          <button
            onClick={exportCsv}
            disabled={!monthValid}
            className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary-dark disabled:opacity-50"
          >
            <Download size={16} /> Export CSV
          </button>
        }
      />

      <Card className="mb-4 flex flex-wrap items-end gap-3 py-3">
        <div className="flex items-center gap-2">
          <label htmlFor="lap-bulan" className="text-sm font-semibold">
            Bulan
          </label>
          <select
            id="lap-bulan"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
          >
            {monthOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="lap-kelas" className="text-sm font-semibold">
            Kelas
          </label>
          <select
            id="lap-kelas"
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
            className="rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
          >
            <option value="">Semua kelas</option>
            {(classes.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="lap-urut" className="text-sm font-semibold">
            Urutkan
          </label>
          <select
            id="lap-urut"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
          >
            <option value="alfa">Alfa terbanyak</option>
            <option value="nama">Nama A–Z</option>
            <option value="total">Total catatan terbanyak</option>
          </select>
        </div>
        <span className="ml-auto text-xs text-muted">
          {filtered.length} siswa • kehadiran{" "}
          <span className="font-bold text-emerald-700">
            {recap.loading ? "—" : `${summary.percent}%`}
          </span>
        </span>
      </Card>

      {!monthValid && (
        <div className="mb-4">
          <Notice tone="error">Pilih bulan yang valid terlebih dahulu.</Notice>
        </div>
      )}

      {recap.loading ? (
        <Spinner />
      ) : recap.error ? (
        <ErrorNotice
          message={`Gagal memuat laporan: ${recap.error}`}
          onRetry={recap.reload}
        />
      ) : filtered.length === 0 ? (
        <Card>
          <p className="py-8 text-center text-sm text-muted">
            Tidak ada data pada periode ini.
          </p>
        </Card>
      ) : (
        <Card className="overflow-x-auto p-0">
          <p className="px-5 pt-3 text-xs text-muted sm:hidden">
            Geser untuk melihat kolom kehadiran →
          </p>
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-5 py-3 font-semibold">Siswa</th>
                <th className="px-5 py-3 font-semibold">Kelas</th>
                <th className="px-5 py-3 text-center font-semibold text-emerald-700">Hadir</th>
                <th className="px-5 py-3 text-center font-semibold text-amber-700">Terlambat</th>
                <th className="px-5 py-3 text-center font-semibold text-blue-700">Izin</th>
                <th className="px-5 py-3 text-center font-semibold text-violet-700">Sakit</th>
                <th className="px-5 py-3 text-center font-semibold text-red-700">Alfa</th>
                <th className="sticky right-0 bg-white px-5 py-3 text-right font-semibold shadow-[-8px_0_12px_-8px_rgba(15,23,42,0.25)]">Kehadiran</th>
              </tr>
            </thead>
            <tbody>
              {sortedFiltered.map((r) => {
                const percent =
                  r.total === 0
                    ? null
                    : Math.round(((r.hadir + r.terlambat) / r.total) * 100);
                return (
                  <tr
                    key={r.studentId}
                    className="border-b border-line/60 last:border-0 hover:bg-slate-50/60"
                  >
                    <td className="px-5 py-3">
                      <p className="font-semibold">{r.name}</p>
                      <p className="text-xs text-muted">{r.nis}</p>
                    </td>
                    <td className="px-5 py-3 text-muted">{r.className}</td>
                    <td className="px-5 py-3 text-center">{r.hadir}</td>
                    <td className="px-5 py-3 text-center">{r.terlambat}</td>
                    <td className="px-5 py-3 text-center">{r.izin}</td>
                    <td className="px-5 py-3 text-center">{r.sakit}</td>
                    <td className="px-5 py-3 text-center">{r.alfa}</td>
                    <td className="sticky right-0 bg-white px-5 py-3 shadow-[-8px_0_12px_-8px_rgba(15,23,42,0.25)]">
                      {percent === null ? (
                        <span className="text-xs text-muted">
                          — (belum ada catatan)
                        </span>
                      ) : (
                        <div className="flex items-center justify-end gap-2">
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-hadir"
                              style={{ width: `${percent}%` }}
                            />
                          </div>
                          <span className="w-9 text-right text-xs font-bold">
                            {percent}%
                          </span>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      <p className="mt-3 flex items-center gap-1.5 text-xs text-muted">
        <FileSpreadsheet size={13} />
        Persentase kehadiran = (hadir + terlambat) / total catatan absensi.
      </p>
    </div>
  );
}
