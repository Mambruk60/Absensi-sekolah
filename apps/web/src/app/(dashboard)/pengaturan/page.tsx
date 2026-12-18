"use client";

import { Crosshair, MapPin, Save, Settings } from "lucide-react";
import { useEffect, useState } from "react";

import {
  Card,
  Field,
  inputClass,
  Notice,
  PageHeader,
  Spinner,
} from "@/components/ui";
import { useAsync } from "@/lib/hooks";
import { supabase } from "@/lib/supabase";
import type { School } from "@/lib/types";

interface SchoolForm {
  name: string;
  address: string;
  latitude: string;
  longitude: string;
  radius_m: string;
  checkin_start: string;
  checkin_late: string;
  checkin_close: string;
  checkout_start: string;
  checkout_end: string;
}

const emptyForm: SchoolForm = {
  name: "",
  address: "",
  latitude: "",
  longitude: "",
  radius_m: "150",
  checkin_start: "06:30",
  checkin_late: "07:15",
  checkin_close: "09:00",
  checkout_start: "13:00",
  checkout_end: "17:00",
};

export default function SettingsPage() {
  const [form, setForm] = useState<SchoolForm>(emptyForm);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const school = useAsync(async () => {
    const { data, error } = await supabase
      .from("schools")
      .select("*")
      .limit(1)
      .single();
    if (error) throw new Error(error.message);
    return data as School;
  });

  useEffect(() => {
    const s = school.data;
    if (!s) return;
    setForm({
      name: s.name ?? "",
      address: s.address ?? "",
      latitude: s.latitude != null ? String(s.latitude) : "",
      longitude: s.longitude != null ? String(s.longitude) : "",
      radius_m: String(s.radius_m ?? 150),
      checkin_start: (s.checkin_start ?? "06:30").slice(0, 5),
      checkin_late: (s.checkin_late ?? "07:15").slice(0, 5),
      checkin_close: (s.checkin_close ?? "09:00").slice(0, 5),
      checkout_start: (s.checkout_start ?? "13:00").slice(0, 5),
      checkout_end: (s.checkout_end ?? "17:00").slice(0, 5),
    });
  }, [school.data]);

  function useMyLocation() {
    if (!navigator.geolocation) {
      setMessage({ tone: "error", text: "Browser tidak mendukung lokasi" });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        setForm((f) => ({
          ...f,
          latitude: pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6),
        })),
      () =>
        setMessage({ tone: "error", text: "Gagal mengambil lokasi. Izinkan akses lokasi." })
    );
  }

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      if (!school.data) throw new Error("Data sekolah tidak ditemukan");
      const { error } = await supabase
        .from("schools")
        .update({
          name: form.name.trim(),
          address: form.address.trim() || null,
          latitude: form.latitude ? Number(form.latitude) : null,
          longitude: form.longitude ? Number(form.longitude) : null,
          radius_m: Number(form.radius_m) || 150,
          checkin_start: `${form.checkin_start}:00`,
          checkin_late: `${form.checkin_late}:00`,
          checkin_close: `${form.checkin_close}:00`,
          checkout_start: `${form.checkout_start}:00`,
          checkout_end: `${form.checkout_end}:00`,
        })
        .eq("id", school.data.id);
      if (error) throw new Error(error.message);
      setMessage({ tone: "success", text: "Pengaturan tersimpan" });
      school.reload();
    } catch (e) {
      setMessage({
        tone: "error",
        text: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Pengaturan"
        description="Lokasi sekolah, radius geofence, dan jam absensi."
      />

      {school.loading ? (
        <Spinner />
      ) : school.error ? (
        <Notice tone="error">Gagal memuat pengaturan: {school.error}</Notice>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="space-y-4">
            <h2 className="flex items-center gap-2 text-sm font-bold">
              <Settings size={16} className="text-primary" /> Identitas Sekolah
            </h2>
            <Field label="Nama Sekolah">
              <input
                className={inputClass}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
            <Field label="Alamat">
              <textarea
                className={inputClass}
                rows={2}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Latitude">
                <input
                  className={inputClass}
                  value={form.latitude}
                  onChange={(e) => setForm({ ...form, latitude: e.target.value })}
                  placeholder="-6.200000"
                />
              </Field>
              <Field label="Longitude">
                <input
                  className={inputClass}
                  value={form.longitude}
                  onChange={(e) => setForm({ ...form, longitude: e.target.value })}
                  placeholder="106.816666"
                />
              </Field>
            </div>
            <button
              onClick={useMyLocation}
              className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
            >
              <Crosshair size={14} /> Gunakan Lokasi Saya
            </button>
            <Field label="Radius Geofence (meter)" hint="Absen hanya valid di dalam radius ini dari lokasi sekolah.">
              <input
                type="number"
                className={inputClass}
                value={form.radius_m}
                onChange={(e) => setForm({ ...form, radius_m: e.target.value })}
              />
            </Field>
          </Card>

          <Card className="space-y-4">
            <h2 className="flex items-center gap-2 text-sm font-bold">
              <MapPin size={16} className="text-primary" /> Jam Absensi
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Gerbang Dibuka">
                <input
                  type="time"
                  className={inputClass}
                  value={form.checkin_start}
                  onChange={(e) => setForm({ ...form, checkin_start: e.target.value })}
                />
              </Field>
              <Field label="Batas Terlambat">
                <input
                  type="time"
                  className={inputClass}
                  value={form.checkin_late}
                  onChange={(e) => setForm({ ...form, checkin_late: e.target.value })}
                />
              </Field>
              <Field label="Absen Masuk Ditutup">
                <input
                  type="time"
                  className={inputClass}
                  value={form.checkin_close}
                  onChange={(e) => setForm({ ...form, checkin_close: e.target.value })}
                />
              </Field>
              <Field label="Absen Pulang Mulai">
                <input
                  type="time"
                  className={inputClass}
                  value={form.checkout_start}
                  onChange={(e) => setForm({ ...form, checkout_start: e.target.value })}
                />
              </Field>
              <Field label="Gerbang Pulang Ditutup">
                <input
                  type="time"
                  className={inputClass}
                  value={form.checkout_end}
                  onChange={(e) => setForm({ ...form, checkout_end: e.target.value })}
                />
              </Field>
            </div>

            {message && <Notice tone={message.tone}>{message.text}</Notice>}

            <button
              onClick={save}
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-sm font-bold text-white transition hover:bg-primary-dark disabled:opacity-60"
            >
              <Save size={15} /> {busy ? "Menyimpan..." : "Simpan Pengaturan"}
            </button>
          </Card>
        </div>
      )}
    </div>
  );
}
