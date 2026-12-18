"use client";

import { CalendarRange, CheckCircle2, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import {
  Card,
  EmptyState,
  Field,
  inputClass,
  Modal,
  Notice,
  PageHeader,
  Spinner,
} from "@/components/ui";
import { fmtDate } from "@/lib/format";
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
      const payload = {
        name: form.name.trim(),
        start_date: form.start_date,
        end_date: form.end_date,
      };
      const { error } = editing
        ? await supabase.from("semesters").update(payload).eq("id", editing.id)
        : await supabase.from("semesters").insert(payload);
      if (error) throw new Error(error.message);
      setModalOpen(false);
      semesters.reload();
    } catch (e) {
      setMessage({
        tone: "error",
        text: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setBusy(false);
    }
  }

  async function activate(row: Semester) {
    const { error } = await supabase.rpc("activate_semester", { p_id: row.id });
    if (error) {
      setMessage({ tone: "error", text: error.message });
      return;
    }
    setMessage({
      tone: "success",
      text: `Semester "${row.name}" sekarang aktif. Semester lain otomatis diarsipkan.`,
    });
    semesters.reload();
  }

  async function remove(row: Semester) {
    if (row.is_active) {
      setMessage({ tone: "error", text: "Semester aktif tidak bisa dihapus. Aktifkan semester lain dulu." });
      return;
    }
    if (!window.confirm(`Hapus semester "${row.name}"? Jadwal di dalamnya ikut terhapus.`)) return;
    const { error } = await supabase.from("semesters").delete().eq("id", row.id);
    if (error) setMessage({ tone: "error", text: error.message });
    else semesters.reload();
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
        <Notice tone="error">Gagal memuat semester: {semesters.error}</Notice>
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
                    className="flex items-center gap-1.5 rounded-lg bg-hadir/10 px-3 py-1.5 text-xs font-bold text-hadir transition hover:bg-hadir/20"
                  >
                    <CheckCircle2 size={13} /> Jadikan Aktif
                  </button>
                )}
                <button
                  onClick={() => openEdit(row)}
                  className="rounded-lg p-2 text-muted transition hover:bg-slate-100 hover:text-primary"
                  aria-label="Ubah"
                >
                  <Pencil size={15} />
                </button>
                <button
                  onClick={() => remove(row)}
                  className="rounded-lg p-2 text-muted transition hover:bg-slate-100 hover:text-alfa"
                  aria-label="Hapus"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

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
