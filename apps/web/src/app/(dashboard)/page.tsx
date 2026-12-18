"use client";

import {
  CalendarCheck2,
  Clock4,
  FileText,
  QrCode,
  UserCheck,
  Users,
  UserX,
} from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";

import { AttendanceDonut, ClassBars, TrendArea } from "@/components/charts";
import { Card, PageHeader, Spinner, StatCard } from "@/components/ui";
import {
  jakartaAddDaysKey,
  jakartaDateKey,
  jakartaFullDayLabel,
  jakartaMonthDayLabel,
} from "@/lib/format";
import { useAsync } from "@/lib/hooks";
import { supabase } from "@/lib/supabase";

type Status = "hadir" | "terlambat" | "izin" | "sakit" | "alfa";

interface DashData {
  totalStudents: number;
  today: Record<Status, number>;
  trend: { date: string; hadir: number; terlambat: number; alfa: number }[];
  perClass: { name: string; hadir: number; alfa: number }[];
}

const PRIORITY: Status[] = ["alfa", "izin", "sakit", "terlambat", "hadir"];

function finalStatus(statuses: Set<string>): Status {
  for (const s of PRIORITY) {
    if (statuses.has(s)) return s;
  }
  return "hadir";
}

async function loadDashboard(): Promise<DashData> {
  // Semua tanggal memakai kalender Asia/Jakarta, bukan UTC/lokal browser.
  const today = jakartaDateKey();
  const start = jakartaAddDaysKey(today, -13);
  const PAGE = 1000;

  const { count: totalStudents, error: countError } = await supabase
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("role", "siswa")
    .eq("is_active", true);
  if (countError) throw new Error(countError.message);

  type SessionRow = { id: string; session_date: string };
  type ClassRowT = { id: string; name: string };
  type MemberRow = { class_id: string; student_id: string };

  const sessions: SessionRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("attendance_sessions")
      .select("id, session_date")
      .gte("session_date", start)
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    sessions.push(...((data ?? []) as SessionRow[]));
    if (!data || data.length < PAGE) break;
  }

  const classes: ClassRowT[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("classes")
      .select("id, name")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    classes.push(...((data ?? []) as ClassRowT[]));
    if (!data || data.length < PAGE) break;
  }

  const members: MemberRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("class_members")
      .select("class_id, student_id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    members.push(...((data ?? []) as MemberRow[]));
    if (!data || data.length < PAGE) break;
  }

  const sessionIds = sessions.map((s) => s.id);
  const dateBySession = new Map<string, string>(
    sessions.map((s) => [s.id, s.session_date])
  );

  type RecordRow = { session_id: string; student_id: string; status: string };
  const records: RecordRow[] = [];
  for (let i = 0; i < sessionIds.length; i += 200) {
    const chunk = sessionIds.slice(i, i + 200);
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from("attendance_records")
        .select("session_id, student_id, status")
        .in("session_id", chunk)
        .range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      records.push(...((data ?? []) as RecordRow[]));
      if (!data || data.length < PAGE) break;
    }
  }

  // Per tanggal -> per siswa -> himpunan status, sama untuk hari ini dan tren
  // agar metrik konsisten (menghitung siswa, bukan record).
  const byDateStudent = new Map<string, Map<string, Set<string>>>();
  for (const r of records) {
    const date = dateBySession.get(r.session_id);
    if (!date) continue;
    if (!byDateStudent.has(date)) byDateStudent.set(date, new Map());
    const perStudent = byDateStudent.get(date)!;
    if (!perStudent.has(r.student_id)) perStudent.set(r.student_id, new Set());
    perStudent.get(r.student_id)!.add(r.status);
  }

  const todayCounts: Record<Status, number> = {
    hadir: 0,
    terlambat: 0,
    izin: 0,
    sakit: 0,
    alfa: 0,
  };
  const todayHadirStudents = new Set<string>();
  for (const [studentId, statuses] of byDateStudent.get(today) ?? []) {
    const final = finalStatus(statuses);
    todayCounts[final] += 1;
    if (final === "hadir" || final === "terlambat") {
      todayHadirStudents.add(studentId);
    }
  }

  const trend = Array.from({ length: 14 }, (_, i) => {
    const key = jakartaAddDaysKey(today, i - 13);
    const counts: Record<Status, number> = {
      hadir: 0,
      terlambat: 0,
      izin: 0,
      sakit: 0,
      alfa: 0,
    };
    for (const statuses of byDateStudent.get(key)?.values() ?? []) {
      counts[finalStatus(statuses)] += 1;
    }
    return {
      date: jakartaMonthDayLabel(key),
      hadir: counts.hadir,
      terlambat: counts.terlambat,
      alfa: counts.alfa,
    };
  });

  const classStudents = new Map<string, string[]>();
  for (const m of members) {
    const list = classStudents.get(m.class_id) ?? [];
    list.push(m.student_id);
    classStudents.set(m.class_id, list);
  }

  const perClass = classes.map((c) => {
    const students = classStudents.get(c.id) ?? [];
    const hadir = students.filter((s) => todayHadirStudents.has(s)).length;
    return {
      name: c.name,
      hadir,
      alfa: Math.max(students.length - hadir, 0),
    };
  });

  return { totalStudents: totalStudents ?? 0, today: todayCounts, trend, perClass };
}

export default function DashboardPage() {
  const { data, loading, error } = useAsync(loadDashboard);

  const donutData = useMemo(() => {
    if (!data) return [];
    return [
      { name: "Hadir", value: data.today.hadir, key: "hadir" },
      { name: "Terlambat", value: data.today.terlambat, key: "terlambat" },
      { name: "Izin", value: data.today.izin, key: "izin" },
      { name: "Sakit", value: data.today.sakit, key: "sakit" },
      { name: "Alfa", value: data.today.alfa, key: "alfa" },
    ];
  }, [data]);

  const todayLabel = jakartaFullDayLabel();

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description={todayLabel}
        action={
          <div className="flex gap-2">
            <Link
              href="/siswa"
              className="rounded-xl border border-line bg-white px-4 py-2 text-sm font-semibold transition hover:bg-slate-50"
            >
              Kelola Siswa
            </Link>
            <Link
              href="/sesi"
              className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary-dark"
            >
              <QrCode size={16} /> Buka Sesi
            </Link>
          </div>
        }
      />

      {loading ? (
        <Spinner />
      ) : error ? (
        <Card>
          <p className="text-sm text-alfa">Gagal memuat dashboard: {error}</p>
        </Card>
      ) : (
        data && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
              <StatCard
                label="Total Siswa"
                value={data.totalStudents}
                icon={<Users size={20} />}
                tone="primary"
              />
              <StatCard
                label="Hadir Hari Ini"
                value={data.today.hadir}
                icon={<UserCheck size={20} />}
                tone="hadir"
              />
              <StatCard
                label="Terlambat"
                value={data.today.terlambat}
                icon={<Clock4 size={20} />}
                tone="terlambat"
              />
              <StatCard
                label="Izin / Sakit"
                value={data.today.izin + data.today.sakit}
                icon={<FileText size={20} />}
                tone="izin"
              />
              <StatCard
                label="Alfa"
                value={data.today.alfa}
                icon={<UserX size={20} />}
                tone="alfa"
              />
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <Card>
                <div className="mb-3 flex items-center gap-2">
                  <CalendarCheck2 size={16} className="text-primary" />
                  <h2 className="text-sm font-bold">Komposisi Hari Ini</h2>
                </div>
                <div className="h-64">
                  <AttendanceDonut data={donutData} />
                </div>
              </Card>

              <Card>
                <div className="mb-3 flex items-center gap-2">
                  <Clock4 size={16} className="text-primary" />
                  <h2 className="text-sm font-bold">Tren 14 Hari</h2>
                </div>
                <div className="h-64">
                  <TrendArea data={data.trend} />
                </div>
              </Card>
            </div>

            <Card>
              <div className="mb-3 flex items-center gap-2">
                <Users size={16} className="text-primary" />
                <h2 className="text-sm font-bold">Kehadiran per Kelas (Hari Ini)</h2>
              </div>
              <div className="h-64">
                <ClassBars data={data.perClass} />
              </div>
            </Card>
          </div>
        )
      )}
    </div>
  );
}
