"use client";

import {
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";

import { Card, ConfirmDialog, EmptyState, ErrorNotice, Notice, Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import {
  fmtTime,
  jakartaAddDaysKey,
  jakartaDateKey,
  jakartaFullDayLabel,
} from "@/lib/format";
import { useAsync } from "@/lib/hooks";
import { supabase } from "@/lib/supabase";

const DAY_LABELS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

interface Holiday {
  id: string;
  date: string;
  name: string;
}

interface DaySession {
  id: string;
  session_date: string;
  label: string;
  type: "gerbang" | "mapel" | string;
  direction: string | null;
  starts_at: string;
  ends_at: string;
  attendance_records?: { count: number }[];
}

interface ScheduleInfo {
  id: string;
  day_of_week: number;
  subjects?: { name: string } | null;
  classes?: { name: string } | null;
  profiles?: { full_name: string } | null;
  start_time: string;
  end_time: string;
}

export function AttendanceCalendar() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  // Bulan disimpan sebagai kunci "yyyy-MM" zona sekolah, bukan objek Date
  // lokal, agar sel kalender selalu cocok dengan session_date di database.
  const [monthKey, setMonthKey] = useState(() =>
    jakartaDateKey().slice(0, 7)
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [holidayName, setHolidayName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [confirmHolidayDelete, setConfirmHolidayDelete] =
    useState<Holiday | null>(null);
  const [deletedHoliday, setDeletedHoliday] = useState<Holiday | null>(null);

  const [year, month1] = monthKey.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, month1, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, "0");

  const data = useAsync(async () => {
    const first = `${monthKey}-01`;
    const last = `${monthKey}-${pad(daysInMonth)}`;

    const { data: semester } = await supabase
      .from("semesters")
      .select("*")
      .eq("is_active", true)
      .maybeSingle();

    const [holidays, sessions, schedules] = await Promise.all([
      supabase.from("holidays").select("*").gte("date", first).lte("date", last).order("date"),
      supabase
        .from("attendance_sessions")
        .select("id, session_date, label, type, direction, starts_at, ends_at, attendance_records(count)")
        .gte("session_date", first)
        .lte("session_date", last)
        .order("starts_at"),
      semester
        ? supabase
            .from("schedules")
            .select("id, day_of_week, start_time, end_time, subjects(name), classes(name), profiles!schedules_teacher_id_fkey(full_name)")
            .eq("semester_id", semester.id)
            .order("start_time")
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (holidays.error) throw new Error(holidays.error.message);
    if (sessions.error) throw new Error(sessions.error.message);
    if (schedules.error) throw new Error(schedules.error.message);

    return {
      semester,
      holidays: (holidays.data ?? []) as Holiday[],
      sessions: (sessions.data ?? []) as DaySession[],
      schedules: (schedules.data ?? []) as ScheduleInfo[],
    };
  }, [monthKey]);

  const holidaysByDate = useMemo(() => {
    const map = new Map<string, Holiday>();
    for (const h of data.data?.holidays ?? []) map.set(h.date, h);
    return map;
  }, [data.data]);

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, DaySession[]>();
    for (const s of data.data?.sessions ?? []) {
      const list = map.get(s.session_date) ?? [];
      list.push(s);
      map.set(s.session_date, list);
    }
    return map;
  }, [data.data]);

  const scheduleCountByDow = useMemo(() => {
    const map = new Map<number, number>();
    for (const s of data.data?.schedules ?? []) {
      map.set(s.day_of_week, (map.get(s.day_of_week) ?? 0) + 1);
    }
    return map;
  }, [data.data]);

  const days = useMemo(() => {
    const leading = (new Date(Date.UTC(year, month1 - 1, 1)).getUTCDay() + 6) % 7;
    const cells: (string | null)[] = Array.from(
      { length: leading },
      () => null
    );
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push(`${monthKey}-${pad(d)}`);
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [monthKey, year, month1, daysInMonth]);

  async function addHoliday(date: string) {
    if (!holidayName.trim()) {
      setMessage("Isi nama libur dulu");
      return;
    }
    const { error } = await supabase
      .from("holidays")
      .insert({ date, name: holidayName.trim() });
    if (error) setMessage(error.message);
    else {
      setMessage(null);
      setHolidayName("");
      data.reload();
    }
  }

  async function doRemoveHoliday(row: Holiday) {
    const { data: deleted, error } = await supabase
      .from("holidays")
      .delete()
      .eq("id", row.id)
      .select("id");
    if (error) {
      setMessage(error.message);
      return;
    }
    if (!deleted || deleted.length === 0) {
      setMessage("Hari libur tidak terhapus. Mungkin hanya admin yang berhak.");
      return;
    }
    setDeletedHoliday(row);
    data.reload();
  }

  async function undoHolidayDelete(row: Holiday) {
    const { error } = await supabase
      .from("holidays")
      .insert({ date: row.date, name: row.name });
    if (error) {
      setMessage(error.message);
      return;
    }
    setDeletedHoliday(null);
    data.reload();
  }

  const selectedSessions = selected ? sessionsByDate.get(selected) ?? [] : [];
  const selectedHoliday = selected ? holidaysByDate.get(selected) : undefined;

  const monthLabel = new Intl.DateTimeFormat("id-ID", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(year, month1 - 1, 15)));

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <CalendarRange size={18} />
          </div>
          <div>
            <p className="text-sm font-bold">
              {data.data?.semester
                ? `Semester aktif: ${data.data.semester.name}`
                : "Belum ada semester aktif"}
            </p>
            <p className="text-xs text-muted">
              Sesi harian & mapel dibuat otomatis dari jadwal; tanggal merah dilewati.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() =>
              setMonthKey(jakartaAddDaysKey(`${monthKey}-01`, -1).slice(0, 7))
            }
            className="rounded-lg border border-line p-2 hover:bg-slate-50"
            aria-label="Bulan sebelumnya"
          >
            <ChevronLeft size={16} />
          </button>
          <span className="min-w-[130px] text-center text-sm font-bold">
            {monthLabel}
          </span>
          <button
            onClick={() =>
              setMonthKey(
                jakartaAddDaysKey(`${monthKey}-${pad(daysInMonth)}`, 1).slice(0, 7)
              )
            }
            className="rounded-lg border border-line p-2 hover:bg-slate-50"
            aria-label="Bulan berikutnya"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </Card>

      {message && <Notice tone="error">{message}</Notice>}

      {deletedHoliday && (
        <Notice tone="success">
          <span className="flex flex-wrap items-center gap-3">
            <span>
              Hari libur {deletedHoliday.name} ({deletedHoliday.date})
              dihapus.
            </span>
            <button
              onClick={() => void undoHolidayDelete(deletedHoliday)}
              className="rounded-lg bg-white/80 px-2.5 py-1 text-xs font-bold underline"
            >
              Urungkan
            </button>
          </span>
        </Notice>
      )}

      {data.loading ? (
        <Spinner />
      ) : data.error ? (
        <ErrorNotice
          message={`Gagal memuat kalender: ${data.error}`}
          onRetry={data.reload}
        />
      ) : (
        <>
          <Card>
            <div className="grid grid-cols-7 gap-1 text-center text-xs font-bold text-muted">
              {DAY_LABELS.map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
            </div>
            <div className="mt-1 grid grid-cols-7 gap-1">
              {days.map((dateStr, index) => {
                if (!dateStr) return <div key={`empty-${index}`} />;
                const dayNum = Number(dateStr.slice(8, 10));
                const dow =
                  (new Date(
                    Date.UTC(year, month1 - 1, dayNum)
                  ).getUTCDay() +
                    6) %
                    7 +
                  1;
                const holiday = holidaysByDate.get(dateStr);
                const daySessions = sessionsByDate.get(dateStr) ?? [];
                const scheduleCount = scheduleCountByDow.get(dow) ?? 0;
                const isSelected = selected === dateStr;
                return (
                  <button
                    key={dateStr}
                    onClick={() => setSelected(isSelected ? null : dateStr)}
                    className={`flex min-h-[68px] flex-col items-start gap-0.5 rounded-xl border p-1.5 text-left text-xs transition sm:min-h-[76px] ${
                      isSelected
                        ? "border-primary bg-primary/5"
                        : holiday
                          ? "border-alfa/20 bg-alfa/5 hover:bg-alfa/10"
                          : "border-line bg-white hover:bg-slate-50"
                    }`}
                  >
                    <span className={`font-bold ${holiday ? "text-alfa" : ""}`}>
                      {dayNum}
                    </span>
                    {holiday && (
                      <span className="line-clamp-1 w-full text-[10px] font-semibold text-alfa">
                        {holiday.name}
                      </span>
                    )}
                    {!holiday && scheduleCount > 0 && (
                      <span className="text-[10px] text-muted">
                        {scheduleCount} mapel
                      </span>
                    )}
                    {daySessions.length > 0 && (
                      <span className="mt-auto rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                        {daySessions.length} sesi
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </Card>

          {selected && (
            <Card>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold">
                  {jakartaFullDayLabel(selected)}
                </h3>
                {selectedHoliday ? (
                  <span className="flex items-center gap-2">
                    <span className="rounded-full bg-alfa/10 px-2.5 py-0.5 text-xs font-bold text-alfa">
                      Libur: {selectedHoliday.name}
                    </span>
                    {isAdmin && (
                      <button
                        onClick={() => setConfirmHolidayDelete(selectedHoliday)}
                        className="rounded-lg p-1.5 text-muted hover:bg-alfa/10 hover:text-alfa"
                        aria-label="Hapus libur"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </span>
                ) : isAdmin ? (
                  <span className="flex items-center gap-2">
                    <input
                      value={holidayName}
                      onChange={(e) => setHolidayName(e.target.value)}
                      placeholder="Nama hari libur..."
                      className="rounded-lg border border-line px-2.5 py-1.5 text-xs outline-none focus:border-primary"
                    />
                    <button
                      onClick={() => addHoliday(selected)}
                      className="flex items-center gap-1 rounded-lg bg-alfa/10 px-2.5 py-1.5 text-xs font-bold text-alfa hover:bg-alfa/20"
                    >
                      <Plus size={12} /> Libur
                    </button>
                  </span>
                ) : null}
              </div>

              {selectedSessions.length === 0 ? (
                <EmptyState
                  icon={<CalendarRange size={20} />}
                  title="Tidak ada sesi"
                  description={
                    selectedHoliday
                      ? "Tanggal ini libur."
                      : "Belum ada sesi pada tanggal ini."
                  }
                />
              ) : (
                <ul className="divide-y divide-line/60">
                  {selectedSessions.map((s) => (
                    <li
                      key={s.id}
                      className="flex items-center justify-between py-2.5 text-sm"
                    >
                      <div>
                        <p className="font-semibold">{s.label}</p>
                        <p className="text-xs text-muted">
                          {fmtTime(s.starts_at)} - {fmtTime(s.ends_at)} •{" "}
                          {s.type === "gerbang"
                            ? `Gerbang ${s.direction ?? ""}`
                            : "Mapel"}
                        </p>
                      </div>
                      <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-bold text-primary">
                        {s.attendance_records?.[0]?.count ?? 0} hadir
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </>
      )}

      <ConfirmDialog
        open={!!confirmHolidayDelete}
        onClose={() => setConfirmHolidayDelete(null)}
        onConfirm={() => {
          const row = confirmHolidayDelete;
          setConfirmHolidayDelete(null);
          if (row) void doRemoveHoliday(row);
        }}
        title="Hapus hari libur?"
        description={
          <>
            Hari libur{" "}
            <strong className="text-ink">
              {confirmHolidayDelete?.name}
            </strong>{" "}
            pada {confirmHolidayDelete?.date} akan dihapus. Sesi pada tanggal
            tersebut bisa dibuat kembali setelahnya.
          </>
        }
        confirmLabel="Ya, hapus"
        danger
      />
    </div>
  );
}
