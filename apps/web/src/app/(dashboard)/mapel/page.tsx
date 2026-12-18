"use client";

import { BookOpen, Pencil, Plus, Trash2 } from "lucide-react";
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
import type { Subject } from "@/lib/types";

interface FormState {
  name: string;
  code: string;
}

const emptyForm: FormState = { name: "", code: "" };

export default function SubjectsPage() {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Subject | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Subject | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  const subjects = useAsync(async () => {
    const { data, error } = await supabase
      .from("subjects")
      .select("*")
      .order("name");
    if (error) throw new Error(error.message);
    return (data ?? []) as Subject[];
  });

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setMessage(null);
    setModalOpen(true);
  }

  function openEdit(row: Subject) {
    setEditing(row);
    setForm({ name: row.name, code: row.code ?? "" });
    setMessage(null);
    setModalOpen(true);
  }

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      if (!form.name.trim()) throw new Error("Nama mata pelajaran wajib diisi");
      const payload = { name: form.name.trim(), code: form.code.trim() || null };
      const { data: saved, error } = editing
        ? await supabase
            .from("subjects")
            .update(payload)
            .eq("id", editing.id)
            .select("id")
        : await supabase.from("subjects").insert(payload).select("id");
      if (error) throw new Error(friendlyDbError(error.message));
      if (editing && (!saved || saved.length === 0)) {
        throw new Error(
          "Perubahan mapel tidak tersimpan. Mungkin hanya admin yang berhak."
        );
      }
      subjects.reload();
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

  async function doRemove(row: Subject) {
    const { data: deleted, error } = await supabase
      .from("subjects")
      .delete()
      .eq("id", row.id)
      .select("id");
    if (error) {
      setMessage({ tone: "error", text: friendlyDbError(error.message) });
    } else if (!deleted || deleted.length === 0) {
      setMessage({
        tone: "error",
        text: "Mapel tidak terhapus. Mungkin hanya admin yang berhak.",
      });
    } else {
      subjects.reload();
    }
  }

  return (
    <div>
      <PageHeader
        title="Mata Pelajaran"
        description="Daftar mata pelajaran sekolah."
        action={
          <button
            onClick={openCreate}
            className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary-dark"
          >
            <Plus size={16} /> Tambah Mapel
          </button>
        }
      />

      {message && !modalOpen && (
        <div className="mb-4">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      )}

      {subjects.loading ? (
        <Spinner />
      ) : subjects.error ? (
        <ErrorNotice
          message={`Gagal memuat mapel: ${subjects.error}`}
          onRetry={subjects.reload}
        />
      ) : (subjects.data ?? []).length === 0 ? (
        <Card>
          <EmptyState
            icon={<BookOpen size={20} />}
            title="Belum ada mata pelajaran"
            description="Tambahkan mapel untuk dipakai di sesi absensi."
          />
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {(subjects.data ?? []).map((row) => (
            <Card key={row.id} className="flex items-center justify-between py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <BookOpen size={18} />
                </div>
                <div>
                  <p className="font-bold">{row.name}</p>
                  <p className="text-xs text-muted">{row.code ?? "-"}</p>
                </div>
              </div>
              <div className="flex gap-1">
                <button
                  onClick={() => openEdit(row)}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 text-muted hover:bg-slate-100 hover:text-primary"
                  aria-label={`Ubah mapel ${row.name}`}
                >
                  <Pencil size={15} />
                </button>
                <button
                  onClick={() => setConfirmDelete(row)}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 text-muted hover:bg-slate-100 hover:text-alfa"
                  aria-label={`Hapus mapel ${row.name}`}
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
        title="Hapus mata pelajaran?"
        description={
          <>
            Mata pelajaran{" "}
            <strong className="text-ink">{confirmDelete?.name}</strong> akan
            dihapus. Penugasan guru untuk mapel ini ikut terhapus, dan sesi
            absensi yang sudah berjalan akan terlepas dari mata pelajarannya.
          </>
        }
        confirmLabel="Ya, hapus mapel"
        danger
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Ubah Mapel" : "Tambah Mapel"}
      >
        <div className="space-y-4">
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
          <Field label="Nama Mata Pelajaran">
            <input
              className={inputClass}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Matematika"
            />
          </Field>
          <Field label="Kode (opsional)">
            <input
              className={inputClass}
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              placeholder="MTK"
            />
          </Field>
          <button
            onClick={save}
            disabled={busy}
            className="w-full rounded-xl bg-primary py-2.5 text-sm font-bold text-white transition hover:bg-primary-dark disabled:opacity-60"
          >
            {busy ? "Menyimpan..." : editing ? "Simpan Perubahan" : "Tambah Mapel"}
          </button>
        </div>
      </Modal>
    </div>
  );
}
