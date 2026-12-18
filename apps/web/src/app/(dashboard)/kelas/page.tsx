"use client";

import { Pencil, Plus, School, Trash2, Users } from "lucide-react";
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
import type { ClassRow, Profile } from "@/lib/types";

type ClassWithMeta = ClassRow & {
  profiles?: { full_name: string } | null;
  class_members?: { count: number }[];
  member_total?: number;
};

interface FormState {
  name: string;
  grade: string;
  academic_year: string;
  homeroom_teacher_id: string;
}

const emptyForm: FormState = {
  name: "",
  grade: "10",
  academic_year: "2026/2027",
  homeroom_teacher_id: "",
};

export default function ClassesPage() {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ClassWithMeta | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<ClassWithMeta | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  const classes = useAsync(async () => {
    const { data, error } = await supabase
      .from("classes")
      .select(
        "*, profiles!classes_homeroom_teacher_id_fkey(full_name), class_members(count)"
      )
      .order("name");
    if (error) throw new Error(error.message);
    return (data ?? []) as ClassWithMeta[];
  });

  const teachers = useAsync(async () => {
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("role", "guru")
      .order("full_name");
    if (error) throw new Error(error.message);
    return (data ?? []) as Profile[];
  });

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setMessage(null);
    setModalOpen(true);
  }

  function openEdit(row: ClassWithMeta) {
    setEditing(row);
    setForm({
      name: row.name,
      grade: row.grade == null ? "" : String(row.grade),
      academic_year: row.academic_year,
      homeroom_teacher_id: row.homeroom_teacher_id ?? "",
    });
    setMessage(null);
    setModalOpen(true);
  }

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      if (!form.name.trim()) throw new Error("Nama kelas wajib diisi");
      const payload = {
        name: form.name.trim(),
        grade: form.grade ? Number(form.grade) : null,
        academic_year: form.academic_year.trim() || "2026/2027",
        homeroom_teacher_id: form.homeroom_teacher_id || null,
      };
      const { data: saved, error } = editing
        ? await supabase
            .from("classes")
            .update(payload)
            .eq("id", editing.id)
            .select("id")
        : await supabase.from("classes").insert(payload).select("id");
      if (error) throw new Error(friendlyDbError(error.message));
      if (editing && (!saved || saved.length === 0)) {
        throw new Error(
          "Perubahan kelas tidak tersimpan. Mungkin hanya admin yang berhak."
        );
      }
      setMessage({ tone: "success", text: editing ? "Kelas diperbarui" : "Kelas dibuat" });
      classes.reload();
      setModalOpen(false);
    } catch (e) {
      setMessage({
        tone: "error",
        text: friendlyDbError(e instanceof Error ? e.message : String(e)),
      });
    } finally {
      setBusy(false);
    }
  }

  async function doRemove(row: ClassWithMeta) {
    const { data: deleted, error } = await supabase
      .from("classes")
      .delete()
      .eq("id", row.id)
      .select("id");
    if (error) {
      setMessage({ tone: "error", text: friendlyDbError(error.message) });
      return;
    }
    if (!deleted || deleted.length === 0) {
      setMessage({
        tone: "error",
        text: "Kelas tidak terhapus. Mungkin hanya admin yang berhak.",
      });
      return;
    }
    classes.reload();
  }

  return (
    <div>
      <PageHeader
        title="Kelas"
        description="Kelola kelas, wali kelas, dan tahun ajaran."
        action={
          <button
            onClick={openCreate}
            className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary-dark"
          >
            <Plus size={16} /> Tambah Kelas
          </button>
        }
      />

      {message && !modalOpen && (
        <div className="mb-4">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      )}

      {classes.loading ? (
        <Spinner />
      ) : classes.error ? (
        <ErrorNotice
          message={`Gagal memuat kelas: ${classes.error}`}
          onRetry={classes.reload}
        />
      ) : (classes.data ?? []).length === 0 ? (
        <Card>
          <EmptyState
            icon={<School size={20} />}
            title="Belum ada kelas"
            description="Buat kelas pertama untuk mulai menempatkan siswa."
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(classes.data ?? []).map((row) => (
            <Card key={row.id}>
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-lg font-extrabold">{row.name}</p>
                  <p className="text-xs text-muted">
                    Tahun Ajaran {row.academic_year}
                  </p>
                </div>
                <div className="flex gap-1">
                  <button
                    onClick={() => openEdit(row)}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 text-muted hover:bg-slate-100 hover:text-primary"
                    aria-label={`Ubah kelas ${row.name}`}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    onClick={() => setConfirmDelete(row)}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 text-muted hover:bg-slate-100 hover:text-alfa"
                    aria-label={`Hapus kelas ${row.name}`}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
              <div className="mt-4 flex items-center gap-4 text-sm text-muted">
                <span className="flex items-center gap-1.5">
                  <Users size={14} />
                  {row.class_members?.[0]?.count ?? 0} siswa
                </span>
                <span className="truncate">
                  Wali: {row.profiles?.full_name ?? "-"}
                </span>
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
        title="Hapus kelas?"
        description={
          <>
            Kelas{" "}
            <strong className="text-ink">{confirmDelete?.name}</strong> (
            {confirmDelete?.class_members?.[0]?.count ?? 0} siswa) akan
            dihapus dan anggotanya akan lepas dari kelas. Riwayat sesi yang
            sudah berjalan tetap tersimpan.
          </>
        }
        confirmLabel="Ya, hapus kelas"
        danger
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Ubah Kelas" : "Tambah Kelas"}
      >
        <div className="space-y-4">
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
          {teachers.error && (
            <Notice tone="error">
              Gagal memuat daftar guru: {teachers.error}
            </Notice>
          )}
          <Field label="Nama Kelas">
            <input
              className={inputClass}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="X IPA 1"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tingkat">
              <select
                className={inputClass}
                value={form.grade}
                onChange={(e) => setForm({ ...form, grade: e.target.value })}
              >
                <option value="">-</option>
                <option value="10">10</option>
                <option value="11">11</option>
                <option value="12">12</option>
                {form.grade &&
                  !["10", "11", "12"].includes(form.grade) && (
                    <option value={form.grade}>{form.grade}</option>
                  )}
              </select>
            </Field>
            <Field label="Tahun Ajaran">
              <input
                className={inputClass}
                value={form.academic_year}
                onChange={(e) =>
                  setForm({ ...form, academic_year: e.target.value })
                }
                placeholder="2026/2027"
              />
            </Field>
          </div>
          <Field label="Wali Kelas">
            <select
              className={inputClass}
              value={form.homeroom_teacher_id}
              onChange={(e) =>
                setForm({ ...form, homeroom_teacher_id: e.target.value })
              }
            >
              <option value="">- Belum ditentukan -</option>
              {(teachers.data ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.full_name}
                  {t.is_active ? "" : " (nonaktif)"}
                </option>
              ))}
            </select>
          </Field>
          <button
            onClick={save}
            disabled={busy}
            className="w-full rounded-xl bg-primary py-2.5 text-sm font-bold text-white transition hover:bg-primary-dark disabled:opacity-60"
          >
            {busy ? "Menyimpan..." : editing ? "Simpan Perubahan" : "Buat Kelas"}
          </button>
        </div>
      </Modal>
    </div>
  );
}
