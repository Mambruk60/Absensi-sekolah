"use client";

import { Crosshair, MapPin, Save, Settings } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import {
  Card,
  ErrorNotice,
  Field,
  inputClass,
  Notice,
  PageHeader,
  Spinner,
} from "@/components/ui";
import { friendlyDbError } from "@/lib/format";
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
  const [initialForm, setInitialForm] = useState<SchoolForm | null>(null);
  const [coordError, setCoordError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const isDirty =
    initialForm !== null &&
    JSON.stringify(form) !== JSON.stringify(initialForm);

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
    const next: SchoolForm = {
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
    };
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setForm(next);
      setInitialForm(next);
    });
    return () => {
      active = false;
    };
  }, [school.data]);

  function validateCoordPair() {
    const lat = form.latitude.trim();
    const lon = form.longitude.trim();
    if (lat === "" && lon === "") {
      setCoordError(null);
      return;
    }
    if (lat === "" || lon === "") {
      setCoordError(
        "Latitude dan longitude harus diisi keduanya atau dikosongkan keduanya."
      );
      return;
    }
    const la = Number(lat);
    const lo = Number(lon);
    if (
      !Number.isFinite(la) ||
      la < -90 ||
      la > 90 ||
      !Number.isFinite(lo) ||
      lo < -180 ||
      lo > 180
    ) {
      setCoordError(
        "Format koordinat salah. Gunakan titik sebagai pemisah desimal, contoh -6.200000."
      );
      return;
    }
    setCoordError(null);
  }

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
      if (!form.name.trim()) throw new Error("Nama sekolah wajib diisi");

      const latText = form.latitude.trim();
      const lonText = form.longitude.trim();
      if ((latText === "") !== (lonText === "")) {
        throw new Error(
          "Latitude dan longitude harus diisi keduanya atau dikosongkan keduanya."
        );
      }
      let latitude: number | null = null;
      let longitude: number | null = null;
      if (latText !== "") {
        latitude = Number(latText);
        longitude = Number(lonText);
        if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
          throw new Error(
            "Latitude tidak valid. Gunakan angka desimal dengan titik, misalnya -6.200000."
          );
        }
        if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
          throw new Error(
            "Longitude tidak valid. Gunakan angka desimal dengan titik, misalnya 106.816666."
          );
        }
      }

      const radius = Number(form.radius_m);
      if (!Number.isInteger(radius) || radius <= 0) {
        throw new Error("Radius geofence harus bilangan bulat lebih dari 0 meter.");
      }

      const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
      const timeFields: [string, string][] = [
        ["Gerbang dibuka", form.checkin_start],
        ["Batas terlambat", form.checkin_late],
        ["Absen masuk ditutup", form.checkin_close],
        ["Absen pulang mulai", form.checkout_start],
        ["Gerbang pulang ditutup", form.checkout_end],
      ];
      for (const [label, value] of timeFields) {
        if (!TIME_RE.test(value.trim())) {
          throw new Error(`Jam "${label}" belum diisi dengan benar (HH:MM).`);
        }
      }
      if (
        !(
          form.checkin_start < form.checkin_late &&
          form.checkin_late < form.checkin_close
        )
      ) {
        throw new Error(
          "Urutan jam masuk salah: gerbang dibuka < batas terlambat < absen masuk ditutup."
        );
      }
      if (!(form.checkout_start < form.checkout_end)) {
        throw new Error(
          "Urutan jam pulang salah: absen pulang mulai harus sebelum gerbang pulang ditutup."
        );
      }

      const { data: updated, error } = await supabase
        .from("schools")
        .update({
          name: form.name.trim(),
          address: form.address.trim() || null,
          latitude,
          longitude,
          radius_m: radius,
          checkin_start: `${form.checkin_start.trim()}:00`,
          checkin_late: `${form.checkin_late.trim()}:00`,
          checkin_close: `${form.checkin_close.trim()}:00`,
          checkout_start: `${form.checkout_start.trim()}:00`,
          checkout_end: `${form.checkout_end.trim()}:00`,
        })
        .eq("id", school.data.id)
        .select("id");
      if (error) throw new Error(friendlyDbError(error.message));
      if (!updated || updated.length === 0) {
        throw new Error(
          "Pengaturan tidak tersimpan. Mungkin hanya admin sekolah yang berhak."
        );
      }
      setMessage({ tone: "success", text: "Pengaturan tersimpan" });
      school.reload();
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
        title="Pengaturan"
        description="Lokasi sekolah, radius geofence, dan jam absensi."
      />

      {school.loading ? (
        <Spinner />
      ) : school.error ? (
        <ErrorNotice
          message={`Gagal memuat pengaturan: ${school.error}`}
          onRetry={school.reload}
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="space-y-4">
            <h2 className="flex items-center gap-2 text-sm font-bold">
              <Settings size={16} className="text-primary" /> Identitas Sekolah
            </h2>
            <Field label="Nama Sekolah *">
              <input
                required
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
              <Field
                label="Latitude"
                hint="Titik sebagai pemisah desimal, contoh -6.200000"
              >
                <input
                  className={inputClass}
                  value={form.latitude}
                  onChange={(e) => setForm({ ...form, latitude: e.target.value })}
                  onBlur={validateCoordPair}
                  placeholder="-6.200000"
                  aria-invalid={coordError ? true : undefined}
                />
              </Field>
              <Field
                label="Longitude"
                hint="Titik sebagai pemisah desimal, contoh 106.816666"
              >
                <input
                  className={inputClass}
                  value={form.longitude}
                  onChange={(e) => setForm({ ...form, longitude: e.target.value })}
                  onBlur={validateCoordPair}
                  placeholder="106.816666"
                  aria-invalid={coordError ? true : undefined}
                />
              </Field>
            </div>
            {coordError && (
              <p role="alert" className="text-xs font-semibold text-red-700">
                {coordError}
              </p>
            )}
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
          </Card>

          <Card className="space-y-3 lg:col-span-2">
            <h2 className="text-sm font-bold">Panduan singkat</h2>
            <ol className="list-decimal space-y-2 pl-5 text-sm text-muted">
              <li>
                Buat lalu aktifkan semester di halaman{" "}
                <Link href="/semester" className="font-semibold text-primary underline">
                  Semester
                </Link>
                .
              </li>
              <li>
                Isi jadwal pelajaran per kelas di halaman{" "}
                <Link href="/jadwal" className="font-semibold text-primary underline">
                  Jadwal
                </Link>
                .
              </li>
              <li>
                Sesi harian dan per mapel dibuat otomatis. Tandai hari libur
                di tab Kalender pada halaman{" "}
                <Link href="/sesi" className="font-semibold text-primary underline">
                  Sesi Absensi
                </Link>
                .
              </li>
              <li>
                Tampilkan QR gerbang lewat{" "}
                <Link href="/gerbang" className="font-semibold text-primary underline">
                  Kios Gerbang
                </Link>{" "}
                setiap pagi.
              </li>
            </ol>
          </Card>
        </div>
      )}

      {isDirty && (
        <div
          className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 backdrop-blur lg:left-64"
          role="region"
          aria-label="Bar simpan perubahan"
        >
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
            <p className="text-sm font-semibold">Perubahan belum disimpan</p>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  if (initialForm) setForm(initialForm);
                  setCoordError(null);
                  setMessage(null);
                }}
                disabled={busy}
                className="min-h-[44px] rounded-xl border border-line px-4 py-2 text-sm font-semibold transition hover:bg-slate-50 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                onClick={() => void save()}
                disabled={busy}
                className="flex min-h-[44px] items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-white transition hover:bg-primary-dark disabled:opacity-60"
              >
                <Save size={15} /> {busy ? "Menyimpan..." : "Simpan Pengaturan"}
              </button>
            </div>
          </div>
        </div>
      )}
      {isDirty && <div className="h-20" />}
    </div>
  );
}
