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
  EmptyState,
  Field,
  inputClass,
  Modal,
  Notice,
  PageHeader,
  Spinner,
} from "@/components/ui";
import { useAsync } from "@/lib/hooks";
import { supabase } from "@/lib/supabase";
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
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StudentRow | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [busy, setBusy] = useState(false);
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
    setBusy(true);
    setMessage(null);
    try {
      if (editing) {
        const { error } = await supabase
          .from("profiles")
          .update({
            full_name: form.full_name.trim(),
            nis: form.nis.trim() || null,
            phone: form.phone.trim() || null,
          })
          .eq("id", editing.id);
        if (error) throw new Error(error.message);

        await supabase.from("class_members").delete().eq("student_id", editing.id);
        if (form.class_id) {
          const { error: memberError } = await supabase
            .from("class_members")
            .insert({ class_id: form.class_id, student_id: editing.id });
          if (memberError) throw new Error(memberError.message);
        }
        setMessage({ tone: "success", text: "Data siswa diperbarui" });
        students.reload();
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
        if (error) throw new Error(String(payload.message ?? error.message));
        if (payload.ok !== true) {
          throw new Error(String(payload.message ?? "Gagal membuat akun"));
        }
        setMessage({ tone: "success", text: "Akun siswa dibuat" });
        students.reload();
        setModalOpen(false);
      }
    } catch (e) {
      setMessage({
        tone: "error",
        text: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(student: StudentRow) {
    const { error } = await supabase
      .from("profiles")
      .update({ is_active: !student.is_active })
      .eq("id", student.id);
    if (!error) students.reload();
  }

  async function resetDevice(student: StudentRow) {
    if (
      !window.confirm(
        `Reset HP terikat untuk ${student.full_name}? Setelah ini siswa bisa absen dari HP baru.`
      )
    ) {
      return;
    }
    const { error } = await supabase
      .from("devices")
      .delete()
      .eq("profile_id", student.id);
    if (error) {
      window.alert(error.message);
      return;
    }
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
        <Notice tone="error">Gagal memuat siswa: {students.error}</Notice>
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<UserX size={20} />}
            title="Belum ada siswa"
            description="Tambahkan siswa pertama dengan tombol di atas."
          />
        </Card>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-5 py-3 font-semibold">Nama</th>
                <th className="px-5 py-3 font-semibold">NIS</th>
                <th className="px-5 py-3 font-semibold">Kelas</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 text-right font-semibold">Aksi</th>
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
                  <td className="px-5 py-3">
                    <div className="flex justify-end gap-1">
                      <button
                        onClick={() => openEdit(s)}
                        className="rounded-lg p-2 text-muted transition hover:bg-slate-100 hover:text-primary"
                        aria-label="Ubah"
                      >
                        <Pencil size={15} />
                      </button>
                      {s.devices && s.devices.length > 0 && (
                        <button
                          onClick={() => resetDevice(s)}
                          className="rounded-lg p-2 text-muted transition hover:bg-slate-100 hover:text-primary"
                          aria-label="Reset perangkat"
                          title="Reset HP terikat"
                        >
                          <Smartphone size={15} />
                        </button>
                      )}
                      <button
                        onClick={() => toggleActive(s)}
                        className="rounded-lg p-2 text-muted transition hover:bg-slate-100 hover:text-alfa"
                        aria-label="Aktifkan/nonaktifkan"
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Ubah Siswa" : "Tambah Siswa"}
      >
        <div className="space-y-4">
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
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
                  type="text"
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
            {busy ? "Menyimpan..." : editing ? "Simpan Perubahan" : "Buat Akun Siswa"}
          </button>
        </div>
      </Modal>
    </div>
  );
}
