"use client";

import { format } from "date-fns";
import { CalendarClock, Plus, QrCode } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { AttendanceCalendar } from "@/components/attendance-calendar";
import {
  Card,
  ErrorNotice,
  EmptyState,
  Field,
  inputClass,
  Modal,
  Notice,
  PageHeader,
  Spinner,
} from "@/components/ui";
import {
  fmtDate,
  fmtTime,
  friendlyDbError,
  jakartaDateKey,
  jakartaWallTimeToDate,
} from "@/lib/format";
import { useAsync } from "@/lib/hooks";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import type { AttendanceSession, ClassRow, Subject } from "@/lib/types";

type SessionRow = AttendanceSession & {
  classes?: { name: string } | null;
  subjects?: { name: string } | null;
  attendance_records?: { count: number }[];
};

function toLocalInput(d: Date) {
  return format(d, "yyyy-MM-dd'T'HH:mm");
}

export default function SessionsPage() {
  const { profile } = useAuth();
  const [tab, setTab] = useState<"riwayat" | "kalender">("riwayat");
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  const now = new Date();
  const [type, setType] = useState<"mapel" | "gerbang">("mapel");
  const [label, setLabel] = useState("");
  const [classIds, setClassIds] = useState<string[]>([]);
  const [subjectId, setSubjectId] = useState("");
  const [starts, setStarts] = useState(toLocalInput(now));
  const [ends, setEnds] = useState(toLocalInput(new Date(now.getTime() + 15 * 60000)));

  const sessions = useAsync(async () => {
    const { data, error } = await supabase
      .from("attendance_sessions")
      .select(
        "*, classes(name), subjects(name), attendance_records(count)"
      )
      .order("starts_at", { ascending: false })
      .limit(60);
    if (error) throw new Error(error.message);
    return (data ?? []) as SessionRow[];
  });

  // Sesi hari ini dibuat otomatis (gerbang + mapel dari jadwal semester).
  // Hanya staf yang memanggil RPC, dengan tanggal eksplisit zona sekolah.
  useEffect(() => {
    if (profile?.role !== "admin" && profile?.role !== "guru") return;
    supabase
      .rpc("ensure_sessions_for_date", { p_date: jakartaDateKey() })
      .then(({ error }) => {
        if (error) {
          setMessage({
            tone: "error",
            text: `Gagal menyiapkan sesi otomatis hari ini: ${error.message}`,
          });
        } else {
          sessions.reload();
        }
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.role]);

  const classes = useAsync(async () => {
    const { data, error } = await supabase.from("classes").select("*").order("name");
    if (error) throw new Error(error.message);
    return (data ?? []) as ClassRow[];
  });

  const subjects = useAsync(async () => {
    const { data, error } = await supabase.from("subjects").select("*").order("name");
    if (error) throw new Error(error.message);
    return (data ?? []) as Subject[];
  });

  async function createSession() {
    setBusy(true);
    setMessage(null);
    try {
      if (!profile?.school_id) throw new Error("Profil sekolah tidak ditemukan");
      if (type === "mapel" && (classIds.length === 0 || !subjectId)) {
        throw new Error("Pilih minimal satu kelas dan mata pelajaran");
      }
      const startsAt = jakartaWallTimeToDate(starts);
      const endsAt = jakartaWallTimeToDate(ends);
      if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
        throw new Error("Waktu mulai/selesai belum diisi dengan benar.");
      }
      if (endsAt <= startsAt) {
        throw new Error("Waktu selesai harus setelah waktu mulai.");
      }
      const finalLabel =
        label.trim() ||
        (type === "gerbang"
          ? "Gerbang"
          : `${(subjects.data ?? []).find((s) => s.id === subjectId)?.name ?? "Mapel"} - ${
              (classes.data ?? []).find((c) => c.id === classIds[0])?.name ?? ""
            }`);
      const { error } = await supabase.from("attendance_sessions").insert({
        school_id: profile.school_id,
        type,
        label: finalLabel,
        direction:
          type === "gerbang"
            ? finalLabel.toLowerCase().includes("pulang")
              ? "pulang"
              : "masuk"
            : null,
        class_id: type === "mapel" ? classIds[0] ?? null : null,
        class_ids: type === "mapel" ? classIds : null,
        subject_id: type === "mapel" ? subjectId : null,
        teacher_id: type === "mapel" ? profile.id : null,
        session_date: starts.slice(0, 10),
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
      });
      if (error) throw new Error(friendlyDbError(error.message));
      setModalOpen(false);
      setLabel("");
      sessions.reload();
    } catch (e) {
      setMessage({
        tone: "error",
        text: friendlyDbError(e instanceof Error ? e.message : String(e)),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Sesi Absensi"
        description="Buka sesi QR untuk gerbang atau kelas, lalu pantau kehadiran."
        action={
          <div className="flex gap-2">
            <Link
              href="/gerbang"
              className="flex items-center gap-2 rounded-xl border border-line bg-white px-4 py-2 text-sm font-semibold transition hover:bg-slate-50"
            >
              <QrCode size={16} /> Kios Gerbang
            </Link>
            <button
              onClick={() => setModalOpen(true)}
              className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary-dark"
            >
              <Plus size={16} /> Buka Sesi
            </button>
          </div>
        }
      />

      {message && !modalOpen && (
        <div className="mb-4">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      )}

      <div className="mb-4 flex w-fit gap-1 rounded-xl bg-slate-100 p-1">
        {(
          [
            { key: "riwayat", label: "Riwayat Sesi" },
            { key: "kalender", label: "Kalender Mengajar & Libur" },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
              tab === t.key ? "bg-white text-primary shadow-sm" : "text-slate-600"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "kalender" && <AttendanceCalendar />}

      {tab === "riwayat" && (
        <>
      {sessions.loading ? (
        <Spinner />
      ) : sessions.error ? (
        <ErrorNotice
          message={`Gagal memuat sesi: ${sessions.error}`}
          onRetry={sessions.reload}
        />
      ) : (sessions.data ?? []).length === 0 ? (
        <Card>
          <EmptyState
            icon={<CalendarClock size={20} />}
            title="Belum ada sesi absensi"
            description="Buka sesi pertama untuk menampilkan QR absensi."
          />
        </Card>
      ) : (
        <Card className="overflow-x-auto p-0">
          <p className="px-5 pt-3 text-xs text-muted sm:hidden">
            Geser untuk melihat kolom aksi →
          </p>
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-5 py-3 font-semibold">Sesi</th>
                <th className="px-5 py-3 font-semibold">Tanggal</th>
                <th className="px-5 py-3 font-semibold">Waktu</th>
                <th className="px-5 py-3 font-semibold">Hadir</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="sticky right-0 bg-white px-5 py-3 text-right font-semibold shadow-[-8px_0_12px_-8px_rgba(15,23,42,0.25)]">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {(sessions.data ?? []).map((row) => {
                const nowMs = now.getTime();
                const startsMs = Date.parse(row.starts_at);
                const endsMs = Date.parse(row.ends_at);
                const statusLabel = !row.is_active
                  ? "Ditutup"
                  : nowMs < startsMs
                    ? "Terjadwal"
                    : nowMs <= endsMs
                      ? "Berlangsung"
                      : "Selesai";
                const statusClass = !row.is_active
                  ? "bg-slate-100 text-slate-600"
                  : nowMs < startsMs
                    ? "bg-amber-500/10 text-amber-700"
                    : nowMs <= endsMs
                      ? "bg-emerald-500/10 text-emerald-700"
                      : "bg-slate-100 text-slate-600";
                return (
                  <tr
                    key={row.id}
                    className="border-b border-line/60 last:border-0 hover:bg-slate-50/60"
                  >
                    <td className="px-5 py-3">
                      <p className="font-semibold">{row.label}</p>
                      <p className="text-xs text-muted">
                        {row.type === "gerbang"
                          ? `Gerbang • mulai ${fmtTime(row.starts_at)}`
                          : `${row.subjects?.name ?? ""} • ${row.classes?.name ?? ""}`}
                      </p>
                    </td>
                    <td className="px-5 py-3 text-muted">
                      {fmtDate(row.session_date)}
                    </td>
                    <td className="px-5 py-3 text-muted">
                      {fmtTime(row.starts_at)} - {fmtTime(row.ends_at)}
                    </td>
                    <td className="px-5 py-3 font-semibold">
                      {row.attendance_records?.[0]?.count ?? 0}
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${statusClass}`}
                      >
                        {statusLabel}
                      </span>
                    </td>
                    <td className="sticky right-0 bg-white px-5 py-3 shadow-[-8px_0_12px_-8px_rgba(15,23,42,0.25)]">
                      <div className="flex items-center justify-end gap-2">
                        <Link
                          href={`/sesi/${row.id}`}
                          className="flex items-center gap-1.5 rounded-lg bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary transition hover:bg-primary/20"
                        >
                          <QrCode size={14} /> QR
                        </Link>
                        {/* Penutupan sesi hanya dari halaman detail (termasuk penandaan Alfa). */}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
        </>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Buka Sesi Absensi">
        <div className="space-y-4">
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
          <Field label="Jenis Sesi">
            <div className="grid grid-cols-2 gap-2">
              {(["mapel", "gerbang"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setType(t)}
                  className={`rounded-xl border px-3 py-2.5 text-sm font-semibold capitalize transition ${
                    type === t
                      ? "border-primary bg-primary/5 text-primary"
                      : "border-line text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {t === "mapel" ? "Kelas / Mapel" : "Gerbang"}
                </button>
              ))}
            </div>
          </Field>

          {type === "mapel" && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Kelas (bisa lebih dari satu)">
                <div className="max-h-44 overflow-y-auto rounded-xl border border-line">
                  {(classes.data ?? []).map((c) => (
                    <label
                      key={c.id}
                      className="flex min-h-[40px] cursor-pointer items-center gap-2 border-b border-line/60 px-3 py-1.5 text-sm last:border-0 hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={classIds.includes(c.id)}
                        onChange={(e) =>
                          setClassIds(
                            e.target.checked
                              ? [...classIds, c.id]
                              : classIds.filter((id) => id !== c.id)
                          )
                        }
                        className="h-4 w-4"
                      />
                      {c.name}
                    </label>
                  ))}
                  {(classes.data ?? []).length === 0 && (
                    <p className="px-3 py-2 text-xs text-muted">
                      Belum ada kelas.
                    </p>
                  )}
                </div>
                {classIds.length > 1 && (
                  <p className="mt-1 text-xs text-muted">
                    Sesi gabungan {classIds.length} kelas.
                  </p>
                )}
              </Field>
              <Field label="Mata Pelajaran">
                <select
                  className={inputClass}
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                >
                  <option value="">- Pilih -</option>
                  {(subjects.data ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          )}

          <Field label="Label Sesi" hint="Kosongkan untuk label otomatis.">
            <input
              className={inputClass}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={type === "gerbang" ? "Masuk / Pulang" : "Matematika - X IPA 1"}
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Mulai">
              <input
                type="datetime-local"
                className={inputClass}
                value={starts}
                onChange={(e) => setStarts(e.target.value)}
              />
            </Field>
            <Field label="Selesai">
              <input
                type="datetime-local"
                className={inputClass}
                value={ends}
                onChange={(e) => setEnds(e.target.value)}
              />
            </Field>
          </div>

          <button
            onClick={createSession}
            disabled={busy}
            className="w-full rounded-xl bg-primary py-2.5 text-sm font-bold text-white transition hover:bg-primary-dark disabled:opacity-60"
          >
            {busy ? "Membuka..." : "Buka Sesi"}
          </button>
        </div>
      </Modal>
    </div>
  );
}
