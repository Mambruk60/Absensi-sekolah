"use client";

import { format, subDays } from "date-fns";
import { id as idLocale } from "date-fns/locale";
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
  const today = new Date().toISOString().slice(0, 10);
  const start = subDays(new Date(), 13).toISOString().slice(0, 10);

  const [{ count: totalStudents }, { data: sessions }, { data: classes }, { data: members }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("role", "siswa")
        .eq("is_active", true),
      supabase
        .from("attendance_sessions")
        .select("id, session_date")
        .gte("session_date", start),
      supabase.from("classes").select("id, name"),
      supabase.from("class_members").select("class_id, student_id"),
    ]);

  const sessionIds = (sessions ?? []).map((s) => s.id as string);
  const dateBySession = new Map<string, string>(
    (sessions ?? []).map((s) => [s.id as string, s.session_date as string])
  );

  let records: { session_id: string; student_id: string; status: string }[] = [];
  if (sessionIds.length > 0) {
    const { data } = await supabase
      .from("attendance_records")
      .select("session_id, student_id, status")
      .in("session_id", sessionIds);
    records = (data ?? []) as typeof records;
  }

  // Komposisi hari ini per siswa (prioritas status dijelaskan di finalStatus).
  const todayByStudent = new Map<string, Set<string>>();
  // Tren 14 hari: tanggal -> status -> jumlah record.
  const trendMap = new Map<string, Map<string, number>>();
  const todayHadirStudents = new Set<string>();

  for (const r of records) {
    const date = dateBySession.get(r.session_id);
    if (!date) continue;

    if (!trendMap.has(date)) trendMap.set(date, new Map());
    const bucket = trendMap.get(date)!;
    bucket.set(r.status, (bucket.get(r.status) ?? 0) + 1);

    if (date === today) {
      if (!todayByStudent.has(r.student_id)) {
        todayByStudent.set(r.student_id, new Set());
      }
      todayByStudent.get(r.student_id)!.add(r.status);
      if (r.status === "hadir" || r.status === "terlambat") {
        todayHadirStudents.add(r.student_id);
      }
    }
  }

  const todayCounts: Record<Status, number> = {
    hadir: 0,
    terlambat: 0,
    izin: 0,
    sakit: 0,
    alfa: 0,
  };
  for (const statuses of todayByStudent.values()) {
    todayCounts[finalStatus(statuses)] += 1;
  }

  const trend = Array.from({ length: 14 }, (_, i) => {
    const date = format(subDays(new Date(), 13 - i), "yyyy-MM-dd");
    const bucket = trendMap.get(date);
    return {
      date: format(subDays(new Date(), 13 - i), "d MMM", { locale: idLocale }),
      hadir: bucket?.get("hadir") ?? 0,
      terlambat: bucket?.get("terlambat") ?? 0,
      alfa: bucket?.get("alfa") ?? 0,
    };
  });

  const classStudents = new Map<string, string[]>();
  for (const m of members ?? []) {
    const list = classStudents.get(m.class_id as string) ?? [];
    list.push(m.student_id as string);
    classStudents.set(m.class_id as string, list);
  }

  const perClass = (classes ?? []).map((c) => {
    const students = classStudents.get(c.id as string) ?? [];
    const hadir = students.filter((s) => todayHadirStudents.has(s)).length;
    return {
      name: c.name as string,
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

  const todayLabel = format(new Date(), "EEEE, d MMMM yyyy", {
    locale: idLocale,
  });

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
