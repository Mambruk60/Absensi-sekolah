"use client";

import { CalendarDays, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import {
  Card,
  ErrorNotice,
  ConfirmDialog,
  EmptyState,
  Field,
  inputClass,
  Modal,
  Notice,
  PageHeader,
  Spinner,
} from "@/components/ui";
import { friendlyDbError } from "@/lib/format";
import { useAsync } from "@/lib/hooks";
import { supabase } from "@/lib/supabase";
import type { ClassRow, Profile, Subject } from "@/lib/types";

interface Semester {
  id: string;
  name: string;
  is_active: boolean;
}

interface ScheduleRow {
  id: string;
  semester_id: string;
  class_id: string;
  subject_id: string;
  teacher_id: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  subjects?: { name: string } | null;
  profiles?: { full_name: string } | null;
}

const DAYS = [
  { value: 1, label: "Senin" },
  { value: 2, label: "Selasa" },
  { value: 3, label: "Rabu" },
  { value: 4, label: "Kamis" },
  { value: 5, label: "Jumat" },
  { value: 6, label: "Sabtu" },
  { value: 7, label: "Minggu" },
];

const emptyForm = {
  class_id: "",
  subject_id: "",
  teacher_id: "",
  day_of_week: "1",
  start_time: "07:00",
  end_time: "08:30",
};

export default function SchedulePage() {
  const [classFilter, setClassFilter] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ScheduleRow | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<ScheduleRow | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  const activeSemester = useAsync(async () => {
    const { data, error } = await supabase
      .from("semesters")
      .select("*")
      .eq("is_active", true)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data as Semester | null;
  });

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

  const teachers = useAsync(async () => {
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("role", "guru")
      .eq("is_active", true)
      .order("full_name");
    if (error) throw new Error(error.message);
    return (data ?? []) as Profile[];
  });

  const schedules = useAsync(async () => {
    const semesterId = activeSemester.data?.id;
    if (!semesterId) return [] as ScheduleRow[];
    let query = supabase
      .from("schedules")
      .select("*, subjects(name), profiles!schedules_teacher_id_fkey(full_name)")
      .eq("semester_id", semesterId);
    if (classFilter) query = query.eq("class_id", classFilter);
    const { data, error } = await query
      .order("day_of_week")
      .order("start_time");
    if (error) throw new Error(error.message);
    return (data ?? []) as ScheduleRow[];
  }, [activeSemester.data?.id, classFilter]);

  function openCreate(day?: number) {
    setEditing(null);
    setForm({
      ...emptyForm,
      class_id: classFilter || (classes.data ?? [])[0]?.id || "",
      day_of_week: String(day ?? 1),
    });
    setMessage(null);
    setModalOpen(true);
  }

  function openEdit(row: ScheduleRow) {
    setEditing(row);
    setForm({
      class_id: row.class_id,
      subject_id: row.subject_id,
      teacher_id: row.teacher_id ?? "",
      day_of_week: String(row.day_of_week),
      start_time: row.start_time.slice(0, 5),
      end_time: row.end_time.slice(0, 5),
    });
    setMessage(null);
    setModalOpen(true);
  }

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      const semesterId = activeSemester.data?.id;
      if (!semesterId) throw new Error("Aktifkan semester dulu di halaman Semester");
      if (!form.class_id || !form.subject_id) {
        throw new Error("Pilih kelas dan mata pelajaran");
      }
      const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
      if (!TIME_RE.test(form.start_time) || !TIME_RE.test(form.end_time)) {
        throw new Error("Jam mulai/selesai belum diisi dengan benar (HH:MM).");
      }
      if (form.end_time <= form.start_time) {
        throw new Error("Jam selesai harus setelah jam mulai");
      }

      // Cek bentrok untuk kelas/guru yang sama pada hari yang sama.
      const { data: sameDay, error: overlapError } = await supabase
        .from("schedules")
        .select("id, class_id, teacher_id, start_time, end_time")
        .eq("semester_id", semesterId)
        .eq("day_of_week", Number(form.day_of_week));
      if (overlapError) throw new Error(friendlyDbError(overlapError.message));
      const overlaps = (sameDay ?? []).filter(
        (r) =>
          r.id !== editing?.id &&
          (r.class_id === form.class_id ||
            (!!form.teacher_id && r.teacher_id === form.teacher_id)) &&
          r.start_time.slice(0, 5) < form.end_time &&
          form.start_time < r.end_time.slice(0, 5)
      );
      if (overlaps.length > 0) {
        throw new Error(
          "Jadwal bentrok dengan jadwal lain untuk kelas/guru yang sama pada jam tersebut."
        );
      }

      const payload = {
        class_id: form.class_id,
        subject_id: form.subject_id,
        teacher_id: form.teacher_id || null,
        day_of_week: Number(form.day_of_week),
        start_time: form.start_time,
        end_time: form.end_time,
      };
      const { data: saved, error } = editing
        ? await supabase
            .from("schedules")
            .update(payload)
            .eq("id", editing.id)
            .select("id")
        : await supabase
            .from("schedules")
            .insert({ ...payload, semester_id: semesterId })
            .select("id");
      if (error) throw new Error(friendlyDbError(error.message));
      if (editing && (!saved || saved.length === 0)) {
        throw new Error(
          "Perubahan jadwal tidak tersimpan. Mungkin hanya admin yang berhak."
        );
      }
      setModalOpen(false);
      schedules.reload();
    } catch (e) {
      setMessage({
        tone: "error",
        text: friendlyDbError(e instanceof Error ? e.message : String(e)),
      });
    } finally {
      setBusy(false);
    }
  }

  async function doRemove(row: ScheduleRow) {
    const { data: deleted, error } = await supabase
      .from("schedules")
      .delete()
      .eq("id", row.id)
      .select("id");
    if (error) {
      setMessage({ tone: "error", text: friendlyDbError(error.message) });
    } else if (!deleted || deleted.length === 0) {
      setMessage({
        tone: "error",
        text: "Jadwal tidak terhapus. Mungkin hanya admin yang berhak.",
      });
    } else {
      schedules.reload();
    }
  }

  const className = (id: string) =>
    (classes.data ?? []).find((c) => c.id === id)?.name ?? "-";

  return (
    <div>
      <PageHeader
        title="Jadwal Pelajaran"
        description={
          activeSemester.data
            ? `Jadwal untuk semester aktif: ${activeSemester.data.name}`
            : "Belum ada semester aktif."
        }
        action={
          <button
            onClick={() => openCreate()}
            disabled={
              activeSemester.loading ||
              !!activeSemester.error ||
              !!classes.error ||
              !!subjects.error ||
              !!teachers.error
            }
            className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary-dark disabled:opacity-50"
          >
            <Plus size={16} /> Tambah Jadwal
          </button>
        }
      />

      {message && !modalOpen && (
        <div className="mb-4">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      )}

      {(classes.error || subjects.error || teachers.error) && (
        <div className="mb-4">
          <Notice tone="error">
            Data pendukung gagal dimuat
            {classes.error ? `: kelas (${classes.error})` : ""}
            {subjects.error ? `: mapel (${subjects.error})` : ""}
            {teachers.error ? `: guru (${teachers.error})` : ""}. Tambah jadwal
            dinonaktifkan sampai data termuat.
          </Notice>
        </div>
      )}

      {activeSemester.loading ? (
        <Spinner />
      ) : activeSemester.error ? (
        <Card>
          <Notice tone="error">
            Gagal memuat semester aktif: {activeSemester.error}
          </Notice>
          <div className="flex justify-center pb-2 pt-4">
            <button
              onClick={() => activeSemester.reload()}
              className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-dark"
            >
              Coba Lagi
            </button>
          </div>
        </Card>
      ) : !activeSemester.data ? (
        <Card>
          <EmptyState
            icon={<CalendarDays size={20} />}
            title="Belum ada semester aktif"
            description="Buat semester lalu aktifkan agar jadwal bisa diisi."
          />
          <div className="flex justify-center pb-2">
            <Link
              href="/semester"
              className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-dark"
            >
              Buka Halaman Semester
            </Link>
          </div>
        </Card>
      ) : (
        <>
          <Card className="mb-4 flex items-center gap-3 py-3">
            <label htmlFor="jadwal-kelas" className="text-sm font-semibold text-muted">
              Kelas:
            </label>
            <select
              id="jadwal-kelas"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
            >
              <option value="">Semua kelas</option>
              {(classes.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Card>

          {schedules.loading ? (
            <Spinner />
          ) : schedules.error ? (
            <ErrorNotice
              message={`Gagal memuat jadwal: ${schedules.error}`}
              onRetry={schedules.reload}
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {DAYS.map((day) => {
                const rows = (schedules.data ?? []).filter(
                  (r) => r.day_of_week === day.value
                );
                return (
                  <Card key={day.value} className="pb-3">
                    <div className="mb-3 flex items-center justify-between">
                      <h2 className="text-sm font-bold">{day.label}</h2>
                      <button
                        onClick={() => openCreate(day.value)}
                        className="rounded-lg p-1.5 text-muted hover:bg-slate-100 hover:text-primary"
                        aria-label={`Tambah jadwal ${day.label}`}
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                    {rows.length === 0 ? (
                      <p className="pb-2 text-xs text-muted">Tidak ada jadwal</p>
                    ) : (
                      <ul className="space-y-2">
                        {rows.map((row) => (
                          <li
                            key={row.id}
                            className="flex items-start justify-between gap-2 rounded-xl border border-line/70 px-3 py-2"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold">
                                {row.subjects?.name ?? "-"}
                              </p>
                              <p className="text-xs text-muted">
                                {row.start_time.slice(0, 5)}-{row.end_time.slice(0, 5)} •{" "}
                                {className(row.class_id)}
                              </p>
                              <p className="truncate text-xs text-muted">
                                {row.profiles?.full_name ?? "Tanpa guru"}
                              </p>
                            </div>
                            <div className="flex shrink-0 flex-col">
                              <button
                                onClick={() => openEdit(row)}
                                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-1.5 text-muted hover:bg-slate-100 hover:text-primary"
                                aria-label={`Ubah jadwal ${row.subjects?.name ?? ""}`}
                              >
                                <Pencil size={13} />
                              </button>
                              <button
                                onClick={() => setConfirmDelete(row)}
                                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-1.5 text-muted hover:bg-slate-100 hover:text-alfa"
                                aria-label={`Hapus jadwal ${row.subjects?.name ?? ""}`}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => {
          const row = confirmDelete;
          setConfirmDelete(null);
          if (row) void doRemove(row);
        }}
        title="Hapus jadwal?"
        description={
          <>
            Jadwal{" "}
            <strong className="text-ink">
              {confirmDelete?.subjects?.name ?? "mapel"}
            </strong>{" "}
            ({confirmDelete?.start_time.slice(0, 5)}–
            {confirmDelete?.end_time.slice(0, 5)}) akan dihapus dari jadwal
            semester ini.
          </>
        }
        confirmLabel="Ya, hapus jadwal"
        danger
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Ubah Jadwal" : "Tambah Jadwal"}
      >
        <div className="space-y-4">
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Kelas">
              <select
                className={inputClass}
                value={form.class_id}
                onChange={(e) => setForm({ ...form, class_id: e.target.value })}
              >
                <option value="">- Pilih -</option>
                {(classes.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Hari">
              <select
                className={inputClass}
                value={form.day_of_week}
                onChange={(e) => setForm({ ...form, day_of_week: e.target.value })}
              >
                {DAYS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Mata Pelajaran">
            <select
              className={inputClass}
              value={form.subject_id}
              onChange={(e) => setForm({ ...form, subject_id: e.target.value })}
            >
              <option value="">- Pilih -</option>
              {(subjects.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Guru Pengajar">
            <select
              className={inputClass}
              value={form.teacher_id}
              onChange={(e) => setForm({ ...form, teacher_id: e.target.value })}
            >
              <option value="">- Belum ditentukan -</option>
              {(teachers.data ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.full_name}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Jam Mulai">
              <input
                type="time"
                className={inputClass}
                value={form.start_time}
                onChange={(e) => setForm({ ...form, start_time: e.target.value })}
              />
            </Field>
            <Field label="Jam Selesai">
              <input
                type="time"
                className={inputClass}
                value={form.end_time}
                onChange={(e) => setForm({ ...form, end_time: e.target.value })}
              />
            </Field>
          </div>
          <button
            onClick={save}
            disabled={busy}
            className="w-full rounded-xl bg-primary py-2.5 text-sm font-bold text-white transition hover:bg-primary-dark disabled:opacity-60"
          >
            {busy ? "Menyimpan..." : editing ? "Simpan Perubahan" : "Tambah Jadwal"}
          </button>
        </div>
      </Modal>
    </div>
  );
}
