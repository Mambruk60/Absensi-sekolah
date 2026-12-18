"use client";

import { CalendarRange, CheckCircle2, Pencil, Plus, Trash2 } from "lucide-react";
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
import { fmtDate, friendlyDbError, jakartaDateKey } from "@/lib/format";
import { useAsync } from "@/lib/hooks";
import { supabase } from "@/lib/supabase";

interface Semester {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
}

const emptyForm = { name: "", start_date: "", end_date: "" };

export default function SemesterPage() {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Semester | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Semester | null>(null);
  const [pendingActivate, setPendingActivate] = useState<Semester | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  const semesters = useAsync(async () => {
    const { data, error } = await supabase
      .from("semesters")
      .select("*")
      .order("start_date", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []) as Semester[];
  });

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setMessage(null);
    setModalOpen(true);
  }

  function openEdit(row: Semester) {
    setEditing(row);
    setForm({ name: row.name, start_date: row.start_date, end_date: row.end_date });
    setMessage(null);
    setModalOpen(true);
  }

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      if (!form.name.trim() || !form.start_date || !form.end_date) {
        throw new Error("Nama dan tanggal wajib diisi");
      }
      if (form.end_date < form.start_date) {
        throw new Error("Tanggal selesai harus setelah tanggal mulai.");
      }
      const payload = {
        name: form.name.trim(),
        start_date: form.start_date,
        end_date: form.end_date,
      };
      const { data: saved, error } = editing
        ? await supabase
            .from("semesters")
            .update(payload)
            .eq("id", editing.id)
            .select("id")
        : await supabase.from("semesters").insert(payload).select("id");
      if (error) throw new Error(friendlyDbError(error.message));
      if (editing && (!saved || saved.length === 0)) {
        throw new Error(
          "Perubahan semester tidak tersimpan. Mungkin hanya admin yang berhak."
        );
      }
      setModalOpen(false);
      semesters.reload();
    } catch (e) {
      setMessage({
        tone: "error",
        text: friendlyDbError(e instanceof Error ? e.message : String(e)),
      });
    } finally {
      setBusy(false);
    }
  }

  function activate(row: Semester) {
    const today = jakartaDateKey();
    if (today < row.start_date || today > row.end_date) {
      setPendingActivate(row);
      return;
    }
    void doActivate(row);
  }

  async function doActivate(row: Semester) {
    setActivatingId(row.id);
    setMessage(null);
    const { error } = await supabase.rpc("activate_semester", { p_id: row.id });
    setActivatingId(null);
    if (error) {
      setMessage({ tone: "error", text: friendlyDbError(error.message) });
      return;
    }
    setMessage({
      tone: "success",
      text: `Semester "${row.name}" sekarang aktif. Semester lain otomatis diarsipkan.`,
    });
    semesters.reload();
  }

  function remove(row: Semester) {
    if (row.is_active) {
      setMessage({ tone: "error", text: "Semester aktif tidak bisa dihapus. Aktifkan semester lain dulu." });
      return;
    }
    setConfirmDelete(row);
  }

  async function doRemove(row: Semester) {
    const { data: deleted, error } = await supabase
      .from("semesters")
      .delete()
      .eq("id", row.id)
      .select("id");
    if (error) {
      setMessage({ tone: "error", text: friendlyDbError(error.message) });
    } else if (!deleted || deleted.length === 0) {
      setMessage({
        tone: "error",
        text: "Semester tidak terhapus. Mungkin hanya admin yang berhak.",
      });
    } else {
      semesters.reload();
    }
  }

  return (
    <div>
      <PageHeader
        title="Semester"
        description="Semester aktif dipakai untuk jadwal dan pembuatan sesi absensi otomatis."
        action={
          <button
            onClick={openCreate}
            className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary-dark"
          >
            <Plus size={16} /> Tambah Semester
          </button>
        }
      />

      {message && (
        <div className="mb-4">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      )}

      {semesters.loading ? (
        <Spinner />
      ) : semesters.error ? (
        <ErrorNotice
          message={`Gagal memuat semester: ${semesters.error}`}
          onRetry={semesters.reload}
        />
      ) : (semesters.data ?? []).length === 0 ? (
        <Card>
          <EmptyState
            icon={<CalendarRange size={20} />}
            title="Belum ada semester"
            description="Buat semester (mis. 2026/2027 Ganjil) lalu jadikan aktif."
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {(semesters.data ?? []).map((row) => (
            <Card key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                    row.is_active ? "bg-hadir/10 text-hadir" : "bg-slate-100 text-muted"
                  }`}
                >
                  <CalendarRange size={18} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <p className="font-bold">{row.name}</p>
                    {row.is_active && (
                      <span className="rounded-full bg-hadir/10 px-2.5 py-0.5 text-xs font-bold text-hadir">
                        Aktif
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted">
                    {fmtDate(row.start_date)} - {fmtDate(row.end_date)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {!row.is_active && (
                  <button
                    onClick={() => activate(row)}
                    disabled={activatingId !== null}
                    className="flex items-center gap-1.5 rounded-lg bg-hadir/10 px-3 py-1.5 text-xs font-bold text-hadir transition hover:bg-hadir/20 disabled:opacity-50"
                  >
                    <CheckCircle2 size={13} />{" "}
                    {activatingId === row.id ? "Mengaktifkan..." : "Jadikan Aktif"}
                  </button>
                )}
                <button
                  onClick={() => openEdit(row)}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 text-muted transition hover:bg-slate-100 hover:text-primary"
                  aria-label={`Ubah semester ${row.name}`}
                >
                  <Pencil size={15} />
                </button>
                <button
                  onClick={() => remove(row)}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 text-muted transition hover:bg-slate-100 hover:text-alfa"
                  aria-label={`Hapus semester ${row.name}`}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => {
          const row = confirmDelete;
          setConfirmDelete(null);
          if (row) void doRemove(row);
        }}
        title="Hapus semester?"
        description={
          <>
            Semester{" "}
            <strong className="text-ink">{confirmDelete?.name}</strong> akan
            dihapus. Seluruh jadwal di dalamnya ikut terhapus.
          </>
        }
        confirmLabel="Ya, hapus semester"
        danger
      />
      <ConfirmDialog
        open={!!pendingActivate}
        onClose={() => setPendingActivate(null)}
        onConfirm={() => {
          const row = pendingActivate;
          setPendingActivate(null);
          if (row) void doActivate(row);
        }}
        title="Semester di luar rentang hari ini"
        description={
          <>
            Semester{" "}
            <strong className="text-ink">{pendingActivate?.name}</strong> (
            {pendingActivate?.start_date} s.d. {pendingActivate?.end_date})
            tidak mencakup hari ini ({jakartaDateKey()}). Sesi mapel hanya
            dibuat untuk tanggal di dalam rentang semester.
          </>
        }
        confirmLabel="Ya, tetap aktifkan"
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Ubah Semester" : "Tambah Semester"}
      >
        <div className="space-y-4">
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
          <Field label="Nama Semester">
            <input
              className={inputClass}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="2026/2027 - Ganjil"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Mulai">
              <input
                type="date"
                className={inputClass}
                value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
              />
            </Field>
            <Field label="Selesai">
              <input
                type="date"
                className={inputClass}
                value={form.end_date}
                onChange={(e) => setForm({ ...form, end_date: e.target.value })}
              />
            </Field>
          </div>
          <button
            onClick={save}
            disabled={busy}
            className="w-full rounded-xl bg-primary py-2.5 text-sm font-bold text-white transition hover:bg-primary-dark disabled:opacity-60"
          >
            {busy ? "Menyimpan..." : editing ? "Simpan Perubahan" : "Tambah Semester"}
          </button>
        </div>
      </Modal>
    </div>
  );
}
