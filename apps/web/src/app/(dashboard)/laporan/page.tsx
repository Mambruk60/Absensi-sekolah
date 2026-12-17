"use client";

import { format } from "date-fns";
import { Download, FileSpreadsheet } from "lucide-react";
import { useMemo, useState } from "react";

import { Card, Notice, PageHeader, Spinner } from "@/components/ui";
import { useAsync } from "@/lib/hooks";
import { supabase } from "@/lib/supabase";
import type { ClassRow } from "@/lib/types";

interface RecapRow {
  studentId: string;
  name: string;
  nis: string;
  className: string;
  hadir: number;
  terlambat: number;
  izin: number;
  sakit: number;
  alfa: number;
  total: number;
}

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const csv = rows
    .map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(","))
    .join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ReportPage() {
  const [month, setMonth] = useState(format(new Date(), "yyyy-MM"));
  const [classId, setClassId] = useState("");

  const classes = useAsync(async () => {
    const { data, error } = await supabase.from("classes").select("*").order("name");
    if (error) throw new Error(error.message);
    return (data ?? []) as ClassRow[];
  });

  const recap = useAsync(async () => {
    const start = `${month}-01`;
    const endDate = new Date(`${start}T00:00:00`);
    endDate.setMonth(endDate.getMonth() + 1);
    endDate.setDate(0);
    const end = format(endDate, "yyyy-MM-dd");

    const [{ data: sessions, error: sErr }, { data: students, error: pErr }, { data: members }] =
      await Promise.all([
        supabase
          .from("attendance_sessions")
          .select("id")
          .gte("session_date", start)
          .lte("session_date", end),
        supabase
          .from("profiles")
          .select("id, full_name, nis")
          .eq("role", "siswa")
          .order("full_name"),
        supabase.from("class_members").select("class_id, student_id, classes(name)"),
      ]);
    if (sErr) throw new Error(sErr.message);
    if (pErr) throw new Error(pErr.message);

    const sessionIds = (sessions ?? []).map((s) => s.id as string);
    let records: { student_id: string; status: string }[] = [];
    if (sessionIds.length > 0) {
      const { data, error } = await supabase
        .from("attendance_records")
        .select("student_id, status")
        .in("session_id", sessionIds);
      if (error) throw new Error(error.message);
      records = (data ?? []) as typeof records;
    }

    const classByStudent = new Map<string, string>();
    for (const m of members ?? []) {
      const cls = (m.classes as unknown as { name: string } | null)?.name ?? "-";
      classByStudent.set(m.student_id as string, cls);
    }

    const byStudent = new Map<string, RecapRow>();
    for (const s of students ?? []) {
      const className = classByStudent.get(s.id as string) ?? "-";
      byStudent.set(s.id as string, {
        studentId: s.id as string,
        name: (s.full_name as string) ?? "-",
        nis: (s.nis as string) ?? "-",
        className,
        hadir: 0,
        terlambat: 0,
        izin: 0,
        sakit: 0,
        alfa: 0,
        total: 0,
      });
    }

    for (const r of records) {
      const row = byStudent.get(r.student_id);
      if (!row) continue;
      if (r.status in row) {
        row[r.status as "hadir" | "terlambat" | "izin" | "sakit" | "alfa"] += 1;
      }
      row.total += 1;
    }

    return Array.from(byStudent.values());
  }, [month]);

  const filtered = useMemo(() => {
    const rows = recap.data ?? [];
    if (!classId) return rows;
    const className = (classes.data ?? []).find((c) => c.id === classId)?.name;
    return rows.filter((r) => r.className === className);
  }, [recap.data, classId, classes.data]);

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

  function exportCsv() {
    const rows: (string | number)[][] = [
      ["Nama", "NIS", "Kelas", "Hadir", "Terlambat", "Izin", "Sakit", "Alfa", "Total", "%"],
      ...filtered.map((r) => [
        r.name,
        r.nis,
        r.className,
        r.hadir,
        r.terlambat,
        r.izin,
        r.sakit,
        r.alfa,
        r.total,
        r.total === 0 ? 0 : Math.round(((r.hadir + r.terlambat) / r.total) * 100),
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
            className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary-dark"
          >
            <Download size={16} /> Export CSV
          </button>
        }
      />

      <Card className="mb-4 flex flex-wrap items-center gap-3 py-3">
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none focus:border-primary"
        />
        <select
          value={classId}
          onChange={(e) => setClassId(e.target.value)}
          className="rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none focus:border-primary"
        >
          <option value="">Semua kelas</option>
          {(classes.data ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <span className="ml-auto text-xs text-muted">
          {filtered.length} siswa • kehadiran{" "}
          <span className="font-bold text-hadir">{summary.percent}%</span>
        </span>
      </Card>

      {recap.loading ? (
        <Spinner />
      ) : recap.error ? (
        <Notice tone="error">Gagal memuat laporan: {recap.error}</Notice>
      ) : filtered.length === 0 ? (
        <Card>
          <p className="py-8 text-center text-sm text-muted">
            Tidak ada data pada periode ini.
          </p>
        </Card>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-5 py-3 font-semibold">Siswa</th>
                <th className="px-5 py-3 font-semibold">Kelas</th>
                <th className="px-5 py-3 text-center font-semibold text-hadir">Hadir</th>
                <th className="px-5 py-3 text-center font-semibold text-terlambat">Terlambat</th>
                <th className="px-5 py-3 text-center font-semibold text-izin">Izin</th>
                <th className="px-5 py-3 text-center font-semibold text-sakit">Sakit</th>
                <th className="px-5 py-3 text-center font-semibold text-alfa">Alfa</th>
                <th className="px-5 py-3 text-right font-semibold">Kehadiran</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const percent =
                  r.total === 0
                    ? 0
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
                    <td className="px-5 py-3">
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
