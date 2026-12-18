"use client";

import {
  ArrowRight,
  CalendarCheck2,
  Clock4,
  FileText,
  QrCode,
  Users,
  UserX,
} from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";

import { AttendanceDonut, ClassBars, TrendArea } from "@/components/charts";
import { Card, ErrorNotice, PageHeader, Spinner } from "@/components/ui";
import {
  fmtTime,
  jakartaAddDaysKey,
  jakartaDateKey,
  jakartaFullDayLabel,
  jakartaMonthDayLabel,
} from "@/lib/format";
import { useAsync } from "@/lib/hooks";
import { supabase } from "@/lib/supabase";

type Status = "hadir" | "terlambat" | "izin" | "sakit" | "alfa";

interface DashSession {
  label: string;
  type: string;
  starts_at: string;
  ends_at: string;
}

interface DashData {
  schoolName: string;
  pendingLeaves: number;
  currentSession: DashSession | null;
  nextSession: DashSession | null;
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

  const { data: schoolRow, error: schoolError } = await supabase
    .from("schools")
    .select("name")
    .limit(1)
    .maybeSingle();
  if (schoolError) throw new Error(schoolError.message);

  const { count: pendingLeaves, error: pendingError } = await supabase
    .from("leave_requests")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  if (pendingError) throw new Error(pendingError.message);

  type SessionRow = {
    id: string;
    session_date: string;
    label: string;
    type: string;
    starts_at: string;
    ends_at: string;
    is_active: boolean;
  };
  type ClassRowT = { id: string; name: string };
  type MemberRow = { class_id: string; student_id: string };

  const sessions: SessionRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("attendance_sessions")
      .select("id, session_date, label, type, starts_at, ends_at, is_active")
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

  const nowMs = Date.now();
  const todaySessions = sessions.filter((s) => s.session_date === today);
  const currentSession =
    todaySessions.find(
      (s) =>
        s.is_active &&
        Date.parse(s.starts_at) <= nowMs &&
        Date.parse(s.ends_at) >= nowMs
    ) ?? null;
  const nextSession =
    currentSession ??
    (todaySessions
      .filter((s) => s.is_active && Date.parse(s.starts_at) > nowMs)
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0] ??
      null);

  return {
    schoolName: (schoolRow?.name as string | undefined) ?? "Sekolah",
    pendingLeaves: pendingLeaves ?? 0,
    currentSession,
    nextSession,
    totalStudents: totalStudents ?? 0,
    today: todayCounts,
    trend,
    perClass,
  };
}

export default function DashboardPage() {
  const { data, loading, error, reload } = useAsync(loadDashboard);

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
  const attendedToday = data ? data.today.hadir + data.today.terlambat : 0;
  const attendedPercent =
    data && data.totalStudents > 0
      ? Math.round((attendedToday / data.totalStudents) * 100)
      : 0;
  const heroSession = data?.currentSession ?? data?.nextSession ?? null;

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
        <ErrorNotice
          message={`Gagal memuat dashboard: ${error}`}
          onRetry={reload}
        />
      ) : (
        data && (
          <div className="space-y-5">
            <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-primary to-primary-dark p-6 text-white sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-5">
                <div className="min-w-0 max-w-xl">
                  <p className="text-sm font-semibold text-white/85">
                    {data.schoolName} • {data.totalStudents} siswa aktif
                  </p>
                  <h2 className="mt-2 text-xl font-extrabold sm:text-2xl">
                    {data.currentSession
                      ? `Sesi berjalan: ${data.currentSession.label}`
                      : data.nextSession
                        ? `Sesi berikutnya: ${data.nextSession.label}`
                        : "Tidak ada sesi hari ini"}
                  </h2>
                  <p className="mt-1 text-sm text-white/90">
                    {heroSession
                      ? `${fmtTime(heroSession.starts_at)}–${fmtTime(heroSession.ends_at)} • `
                      : ""}
                    {attendedToday} dari {data.totalStudents} siswa hadir hari
                    ini
                  </p>
                  <div
                    className="mt-4 h-2 w-full max-w-md overflow-hidden rounded-full bg-white/25"
                    role="progressbar"
                    aria-valuenow={attendedPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Persentase kehadiran hari ini"
                  >
                    <div
                      className="h-full rounded-full bg-white transition-all duration-500"
                      style={{ width: `${attendedPercent}%` }}
                    />
                  </div>
                </div>
                <div className="flex flex-col items-start gap-2 sm:items-end">
                  <span className="flex items-baseline gap-1">
                    <span className="text-4xl font-extrabold tabular-nums">
                      {attendedPercent}%
                    </span>
                    <span className="text-sm font-semibold text-white/85">
                      hadir hari ini
                    </span>
                  </span>
                  <Link
                    href="/sesi"
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-sm font-bold text-primary transition hover:opacity-90"
                  >
                    Lihat sesi <ArrowRight size={15} />
                  </Link>
                </div>
              </div>
            </section>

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

            <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
              <Card>
                <div className="mb-3 flex items-center gap-2">
                  <Users size={16} className="text-primary" />
                  <h2 className="text-sm font-bold">Kehadiran per Kelas (Hari Ini)</h2>
                </div>
                <div className="h-64">
                  <ClassBars data={data.perClass} />
                </div>
              </Card>

              <Card>
                <h2 className="text-sm font-bold">Perlu Perhatian</h2>
                <div className="mt-4 space-y-1">
                  {[
                    {
                      label: "Alfa hari ini",
                      value: data.today.alfa,
                      href: "/laporan",
                      icon: <UserX size={16} />,
                      tone: "bg-red-500/10 text-red-700",
                    },
                    {
                      label: "Izin menunggu keputusan",
                      value: data.pendingLeaves,
                      href: "/izin",
                      icon: <FileText size={16} />,
                      tone: "bg-amber-500/10 text-amber-700",
                    },
                    {
                      label: "Terlambat hari ini",
                      value: data.today.terlambat,
                      href: "/laporan",
                      icon: <Clock4 size={16} />,
                      tone: "bg-amber-500/10 text-amber-700",
                    },
                  ].map((item) => (
                    <Link
                      key={item.label}
                      href={item.href}
                      className="flex min-h-[44px] items-center gap-3 rounded-xl px-2 py-2 transition hover:bg-slate-50"
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${item.tone}`}
                      >
                        {item.icon}
                      </span>
                      <span className="min-w-0 flex-1 text-sm font-medium">
                        {item.label}
                      </span>
                      <span className="text-base font-extrabold tabular-nums">
                        {item.value}
                      </span>
                      <ArrowRight size={15} className="shrink-0 text-muted" />
                    </Link>
                  ))}
                </div>
              </Card>
            </div>
          </div>
        )
      )}
    </div>
  );
}
