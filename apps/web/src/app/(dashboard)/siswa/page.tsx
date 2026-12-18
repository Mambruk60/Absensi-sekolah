"use client";

import {
  Pencil,
  Plus,
  Search,
  Smartphone,
  UserCheck,
  UserX,
} from "lucide-react";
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
import { useAuth } from "@/lib/auth";
import { friendlyDbError } from "@/lib/format";
import { useAsync } from "@/lib/hooks";
import { getFunctionErrorMessage, supabase } from "@/lib/supabase";
import type { ClassRow, Profile } from "@/lib/types";

type StudentRow = Profile & {
  class_members?: { classes: { id: string; name: string } | null }[];
  devices?: { device_id: string }[];
};

interface FormState {
  full_name: string;
  nis: string;
  email: string;
  password: string;
  phone: string;
  class_id: string;
}

const emptyForm: FormState = {
  full_name: "",
  nis: "",
  email: "",
  password: "",
  phone: "",
  class_id: "",
};

export default function StudentsPage() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StudentRow | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [confirmToggle, setConfirmToggle] = useState<StudentRow | null>(null);
  const [confirmReset, setConfirmReset] = useState<StudentRow | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  const students = useAsync(async () => {
    const { data, error } = await supabase
      .from("profiles")
      .select("*, class_members(classes(id, name)), devices(device_id)")
      .eq("role", "siswa")
      .order("full_name");
    if (error) throw new Error(error.message);
    return (data ?? []) as StudentRow[];
  });

  const classes = useAsync(async () => {
    const { data, error } = await supabase
      .from("classes")
      .select("*")
      .order("name");
    if (error) throw new Error(error.message);
    return (data ?? []) as ClassRow[];
  });

  const filtered = useMemo(() => {
    const rows = students.data ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        (s.nis ?? "").toLowerCase().includes(q)
    );
  }, [students.data, search]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setMessage(null);
    setModalOpen(true);
  }

  function openEdit(student: StudentRow) {
    setEditing(student);
    setForm({
      full_name: student.full_name,
      nis: student.nis ?? "",
      email: "",
      password: "",
      phone: student.phone ?? "",
      class_id: student.class_members?.[0]?.classes?.id ?? "",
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
            nis: form.nis.trim() || null,
            phone: form.phone.trim() || null,
          })
          .eq("id", editing.id)
          .select("id");
        if (error) throw new Error(friendlyDbError(error.message));
        if (!updated || updated.length === 0) {
          throw new Error(
            "Perubahan profil tidak tersimpan. Mungkin hanya admin yang berhak."
          );
        }

        // Ganti hanya keanggotaan utama; keanggotaan lain tidak disentuh.
        const { data: memberships } = await supabase
          .from("class_members")
          .select("id, class_id")
          .eq("student_id", editing.id);
        const primary = memberships?.[0];
        if (primary && primary.class_id !== form.class_id) {
          const { error: deleteError } = await supabase
            .from("class_members")
            .delete()
            .eq("id", primary.id);
          if (deleteError) throw new Error(friendlyDbError(deleteError.message));
          if (form.class_id) {
            const { error: memberError } = await supabase
              .from("class_members")
              .insert({ class_id: form.class_id, student_id: editing.id });
            if (memberError) {
              // Pulihkan keanggotaan lama agar siswa tidak kehilangan kelas.
              await supabase.from("class_members").insert({
                class_id: primary.class_id,
                student_id: editing.id,
              });
              throw new Error(friendlyDbError(memberError.message));
            }
          }
        } else if (!primary && form.class_id) {
          const { error: memberError } = await supabase
            .from("class_members")
            .insert({ class_id: form.class_id, student_id: editing.id });
          if (memberError) throw new Error(friendlyDbError(memberError.message));
        }
        setMessage({ tone: "success", text: "Data siswa diperbarui" });
        students.reload();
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
              role: "siswa",
              nis: form.nis.trim() || null,
              phone: form.phone.trim() || null,
              class_id: form.class_id || null,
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
        setMessage({ tone: "success", text: "Akun siswa dibuat" });
        students.reload();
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

  function toggleActive(student: StudentRow) {
    if (student.is_active) {
      setConfirmToggle(student);
      return;
    }
    void doToggle(student);
  }

  async function doToggle(student: StudentRow) {
    const { data, error } = await supabase
      .from("profiles")
      .update({ is_active: !student.is_active })
      .eq("id", student.id)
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
      students.reload();
      return;
    }
    setMessage({
      tone: "success",
      text: `${student.full_name} kini ${student.is_active ? "nonaktif" : "aktif"}.`,
    });
    students.reload();
  }

  async function doResetDevice(student: StudentRow) {
    const { error } = await supabase
      .from("devices")
      .delete()
      .eq("profile_id", student.id);
    if (error) {
      setMessage({ tone: "error", text: friendlyDbError(error.message) });
      return;
    }
    setMessage({
      tone: "success",
      text: `HP ${student.full_name} berhasil di-reset. Siswa bisa absen dari HP baru.`,
    });
    students.reload();
  }

  return (
    <div>
      <PageHeader
        title="Siswa"
        description="Kelola akun dan penempatan kelas siswa."
        action={
          <button
            onClick={openCreate}
            className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary-dark"
          >
            <Plus size={16} /> Tambah Siswa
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
          placeholder="Cari nama atau NIS..."
          className="w-full bg-transparent text-sm outline-none"
        />
      </Card>

      {students.loading ? (
        <Spinner />
      ) : students.error ? (
        <ErrorNotice
          message={`Gagal memuat siswa: ${students.error}`}
          onRetry={students.reload}
        />
      ) : filtered.length === 0 ? (
        <Card>
          {search.trim() ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <EmptyState
                icon={<UserX size={20} />}
                title="Tidak ditemukan"
                description={`Tidak ada siswa yang cocok dengan "${search.trim()}".`}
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
              icon={<UserX size={20} />}
              title="Belum ada siswa"
              description="Tambahkan siswa pertama dengan tombol di atas."
            />
          )}
        </Card>
      ) : (
        <Card className="overflow-x-auto p-0">
          <p className="px-5 pt-3 text-xs text-muted sm:hidden">
            Geser untuk melihat kolom aksi →
          </p>
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-5 py-3 font-semibold">Nama</th>
                <th className="px-5 py-3 font-semibold">NIS</th>
                <th className="px-5 py-3 font-semibold">Kelas</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="sticky right-0 bg-white px-5 py-3 text-right font-semibold shadow-[-8px_0_12px_-8px_rgba(15,23,42,0.25)]">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => (
                <tr key={s.id} className="border-b border-line/60 last:border-0 hover:bg-slate-50/60">
                  <td className="px-5 py-3 font-semibold">{s.full_name}</td>
                  <td className="px-5 py-3 text-muted">{s.nis ?? "-"}</td>
                  <td className="px-5 py-3">
                    {s.class_members?.[0]?.classes?.name ?? "-"}
                  </td>
                  <td className="px-5 py-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        s.is_active
                          ? "bg-hadir/10 text-hadir"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {s.is_active ? "Aktif" : "Nonaktif"}
                    </span>
                  </td>
                  <td className="sticky right-0 bg-white px-5 py-3 shadow-[-8px_0_12px_-8px_rgba(15,23,42,0.25)]">
                    <div className="flex justify-end gap-1">
                      <button
                        onClick={() => openEdit(s)}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 text-muted transition hover:bg-slate-100 hover:text-primary"
                        aria-label={`Ubah ${s.full_name}`}
                      >
                        <Pencil size={15} />
                      </button>
                      {isAdmin && s.devices && s.devices.length > 0 && (
                        <button
                          onClick={() => setConfirmReset(s)}
                          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 text-muted transition hover:bg-slate-100 hover:text-primary"
                          aria-label={`Reset HP terikat ${s.full_name}`}
                          title="Reset HP terikat"
                        >
                          <Smartphone size={15} />
                        </button>
                      )}
                      <button
                        onClick={() => toggleActive(s)}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 text-muted transition hover:bg-slate-100 hover:text-alfa"
                        aria-label={`${s.is_active ? "Nonaktifkan" : "Aktifkan"} ${s.full_name}`}
                      >
                        {s.is_active ? <UserX size={15} /> : <UserCheck size={15} />}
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
          const s = confirmToggle;
          setConfirmToggle(null);
          if (s) void doToggle(s);
        }}
        title="Nonaktifkan siswa?"
        description={
          <>
            <strong className="text-ink">{confirmToggle?.full_name}</strong>{" "}
            tidak akan bisa login dan absen. Riwayat kehadirannya tetap
            tersimpan.
          </>
        }
        confirmLabel="Ya, nonaktifkan"
        danger
      />
      <ConfirmDialog
        open={!!confirmReset}
        onClose={() => setConfirmReset(null)}
        onConfirm={() => {
          const s = confirmReset;
          setConfirmReset(null);
          if (s) void doResetDevice(s);
        }}
        title="Reset HP terikat?"
        description={
          <>
            HP terdaftar milik{" "}
            <strong className="text-ink">{confirmReset?.full_name}</strong>{" "}
            akan dilepas. Setelah ini siswa bisa absen dari HP baru.
          </>
        }
        confirmLabel="Ya, reset"
        danger
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Ubah Siswa" : "Tambah Siswa"}
      >
        <div className="space-y-4">
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
          {classes.error && (
            <Notice tone="error">
              Gagal memuat daftar kelas: {classes.error}. Simpan dinonaktifkan
              agar pilihan kelas tidak hilang.
            </Notice>
          )}
          <Field label="Nama Lengkap">
            <input
              className={inputClass}
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              placeholder="Nama siswa"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="NIS">
              <input
                className={inputClass}
                value={form.nis}
                onChange={(e) => setForm({ ...form, nis: e.target.value })}
                placeholder="Nomor induk"
              />
            </Field>
            <Field label="Kelas">
              <select
                className={inputClass}
                value={form.class_id}
                onChange={(e) => setForm({ ...form, class_id: e.target.value })}
              >
                <option value="">- Tanpa kelas -</option>
                {(classes.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {!editing && (
            <>
              <Field label="Email Akun">
                <input
                  type="email"
                  className={inputClass}
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="siswa@sekolah.id"
                />
              </Field>
              <Field label="Password Awal" hint="Minimal 6 karakter, minta siswa menggantinya nanti.">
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
            disabled={busy || !!classes.error}
            className="w-full rounded-xl bg-primary py-2.5 text-sm font-bold text-white transition hover:bg-primary-dark disabled:opacity-60"
          >
            {busy ? "Menyimpan..." : editing ? "Simpan Perubahan" : "Buat Akun Siswa"}
          </button>
        </div>
      </Modal>
    </div>
  );
}
