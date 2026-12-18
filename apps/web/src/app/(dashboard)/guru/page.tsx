"use client";

import { GraduationCap, Pencil, Plus, Search, UserCheck, UserX } from "lucide-react";
import { useMemo, useState } from "react";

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
import { getFunctionErrorMessage, supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";

interface FormState {
  full_name: string;
  nip: string;
  email: string;
  password: string;
  phone: string;
}

const emptyForm: FormState = {
  full_name: "",
  nip: "",
  email: "",
  password: "",
  phone: "",
};

export default function TeachersPage() {
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Profile | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [confirmToggle, setConfirmToggle] = useState<Profile | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  const teachers = useAsync(async () => {
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("role", "guru")
      .order("full_name");
    if (error) throw new Error(error.message);
    return (data ?? []) as Profile[];
  });

  const filtered = useMemo(() => {
    const rows = teachers.data ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (t) =>
        t.full_name.toLowerCase().includes(q) ||
        (t.nip ?? "").toLowerCase().includes(q)
    );
  }, [teachers.data, search]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setMessage(null);
    setModalOpen(true);
  }

  function openEdit(teacher: Profile) {
    setEditing(teacher);
    setForm({
      full_name: teacher.full_name,
      nip: teacher.nip ?? "",
      email: "",
      password: "",
      phone: teacher.phone ?? "",
    });
    setMessage(null);
    setModalOpen(true);
  }

  async function save() {
    if (!form.full_name.trim()) {
      setMessage({ tone: "error", text: "Nama lengkap wajib diisi" });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      if (editing) {
        const { data: updated, error } = await supabase
          .from("profiles")
          .update({
            full_name: form.full_name.trim(),
            nip: form.nip.trim() || null,
            phone: form.phone.trim() || null,
          })
          .eq("id", editing.id)
          .select("id");
        if (error) throw new Error(friendlyDbError(error.message));
        if (!updated || updated.length === 0) {
          throw new Error(
            "Perubahan guru tidak tersimpan. Mungkin hanya admin yang berhak."
          );
        }
        setMessage({ tone: "success", text: "Data guru diperbarui" });
        teachers.reload();
        setModalOpen(false);
      } else {
        if (!form.email.trim() || form.password.length < 6) {
          throw new Error("Email wajib diisi dan password minimal 6 karakter");
        }
        const { data, error } = await supabase.functions.invoke(
          "admin-create-user",
          {
            body: {
              email: form.email.trim(),
              password: form.password,
              full_name: form.full_name.trim(),
              role: "guru",
              nip: form.nip.trim() || null,
              phone: form.phone.trim() || null,
            },
          }
        );
        const payload = (data as Record<string, unknown> | null) ?? {};
        if (error) {
          throw new Error(
            friendlyDbError(await getFunctionErrorMessage(error, data))
          );
        }
        if (payload.ok !== true) {
          throw new Error(
            friendlyDbError(
              typeof payload.message === "string"
                ? payload.message
                : "Gagal membuat akun"
            )
          );
        }
        setMessage({ tone: "success", text: "Akun guru dibuat" });
        teachers.reload();
        setModalOpen(false);
      }
    } catch (e) {
      setMessage({
        tone: "error",
        text: friendlyDbError(e instanceof Error ? e.message : String(e)),
      });
    } finally {
      setBusy(false);
    }
  }

  function toggleActive(teacher: Profile) {
    if (teacher.is_active) {
      setConfirmToggle(teacher);
      return;
    }
    void doToggle(teacher);
  }

  async function doToggle(teacher: Profile) {
    const { data, error } = await supabase
      .from("profiles")
      .update({ is_active: !teacher.is_active })
      .eq("id", teacher.id)
      .select("id");
    if (error) {
      setMessage({ tone: "error", text: friendlyDbError(error.message) });
      return;
    }
    if (!data || data.length === 0) {
      setMessage({
        tone: "error",
        text: "Status tidak berubah. Mungkin hanya admin yang berhak, atau akun ini sedang milikmu sendiri.",
      });
    } else {
      setMessage({
        tone: "success",
        text: `${teacher.full_name} kini ${teacher.is_active ? "nonaktif" : "aktif"}.`,
      });
    }
    teachers.reload();
  }

  return (
    <div>
      <PageHeader
        title="Guru"
        description="Kelola akun guru dan wali kelas."
        action={
          <button
            onClick={openCreate}
            className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary-dark"
          >
            <Plus size={16} /> Tambah Guru
          </button>
        }
      />

      {message && !modalOpen && (
        <div className="mb-4">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      )}

      <Card className="mb-4 flex items-center gap-3 py-3">
        <Search size={16} className="text-muted" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama atau NIP..."
          className="w-full bg-transparent text-sm outline-none"
        />
      </Card>

      {teachers.loading ? (
        <Spinner />
      ) : teachers.error ? (
        <ErrorNotice
          message={`Gagal memuat guru: ${teachers.error}`}
          onRetry={teachers.reload}
        />
      ) : filtered.length === 0 ? (
        <Card>
          {search.trim() ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <EmptyState
                icon={<GraduationCap size={20} />}
                title="Tidak ditemukan"
                description={`Tidak ada guru yang cocok dengan "${search.trim()}".`}
              />
              <button
                onClick={() => setSearch("")}
                className="rounded-xl border border-line px-4 py-2 text-sm font-semibold hover:bg-slate-50"
              >
                Bersihkan pencarian
              </button>
            </div>
          ) : (
            <EmptyState
              icon={<GraduationCap size={20} />}
              title="Belum ada guru"
              description="Tambahkan guru pertama dengan tombol di atas."
            />
          )}
        </Card>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-5 py-3 font-semibold">Nama</th>
                <th className="px-5 py-3 font-semibold">NIP</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((t) => (
                <tr key={t.id} className="border-b border-line/60 last:border-0 hover:bg-slate-50/60">
                  <td className="px-5 py-3 font-semibold">{t.full_name}</td>
                  <td className="px-5 py-3 text-muted">{t.nip ?? "-"}</td>
                  <td className="px-5 py-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        t.is_active
                          ? "bg-hadir/10 text-hadir"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {t.is_active ? "Aktif" : "Nonaktif"}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex justify-end gap-1">
                      <button
                        onClick={() => openEdit(t)}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 text-muted transition hover:bg-slate-100 hover:text-primary"
                        aria-label={`Ubah ${t.full_name}`}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        onClick={() => toggleActive(t)}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 text-muted transition hover:bg-slate-100 hover:text-alfa"
                        aria-label={`${t.is_active ? "Nonaktifkan" : "Aktifkan"} ${t.full_name}`}
                      >
                        {t.is_active ? <UserX size={15} /> : <UserCheck size={15} />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <ConfirmDialog
        open={!!confirmToggle}
        onClose={() => setConfirmToggle(null)}
        onConfirm={() => {
          const t = confirmToggle;
          setConfirmToggle(null);
          if (t) void doToggle(t);
        }}
        title="Nonaktifkan guru?"
        description={
          <>
            <strong className="text-ink">{confirmToggle?.full_name}</strong>{" "}
            tidak akan bisa login. Jadwal mengajar dan riwayatnya tetap
            tersimpan.
          </>
        }
        confirmLabel="Ya, nonaktifkan"
        danger
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Ubah Guru" : "Tambah Guru"}
      >
        <div className="space-y-4">
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
          <Field label="Nama Lengkap">
            <input
              className={inputClass}
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              placeholder="Nama guru"
            />
          </Field>
          <Field label="NIP">
            <input
              className={inputClass}
              value={form.nip}
              onChange={(e) => setForm({ ...form, nip: e.target.value })}
              placeholder="Nomor induk pegawai"
            />
          </Field>
          {!editing && (
            <>
              <Field label="Email Akun">
                <input
                  type="email"
                  className={inputClass}
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="guru@sekolah.id"
                />
              </Field>
              <Field label="Password Awal" hint="Minimal 6 karakter.">
                <input
                  type="password"
                  autoComplete="new-password"
                  className={inputClass}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="••••••"
                />
              </Field>
            </>
          )}
          <Field label="No. HP (opsional)">
            <input
              className={inputClass}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="08xxxxxxxxxx"
            />
          </Field>
          <button
            onClick={save}
            disabled={busy}
            className="w-full rounded-xl bg-primary py-2.5 text-sm font-bold text-white transition hover:bg-primary-dark disabled:opacity-60"
          >
            {busy ? "Menyimpan..." : editing ? "Simpan Perubahan" : "Buat Akun Guru"}
          </button>
        </div>
      </Modal>
    </div>
  );
}
