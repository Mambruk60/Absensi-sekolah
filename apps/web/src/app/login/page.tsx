"use client";

import { CalendarCheck2, Loader2, Lock, Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { SetupNotice } from "@/components/setup-notice";
import { useAuth } from "@/lib/auth";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();
  const { session, loading } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && session) router.replace("/");
  }, [loading, session, router]);

  if (!isSupabaseConfigured) return <SetupNotice />;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: authError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (authError) {
      const raw = authError.message;
      setError(
        raw.includes("Invalid login credentials")
          ? "Email atau kata sandi salah."
          : raw.includes("Email not confirmed")
            ? "Email belum dikonfirmasi. Hubungi admin sekolah."
            : raw.includes("Too many requests")
              ? "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi."
              : raw
      );
      setBusy(false);
      return;
    }
    setBusy(false);
    router.replace("/");
  }

  const inputClass =
    "w-full rounded-xl border border-line bg-white py-2.5 pl-10 pr-3.5 text-sm outline-none transition placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/20";

  return (
    <div className="flex min-h-screen">
      <div className="hidden flex-1 flex-col justify-between bg-gradient-to-br from-primary to-primary-dark p-10 text-white lg:flex">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15">
            <CalendarCheck2 size={22} />
          </div>
          <span className="text-lg font-extrabold">Absensi Sekolah</span>
        </div>
        <div className="max-w-md">
          <h1 className="text-3xl font-extrabold leading-tight">
            Kelola kehadiran sekolah dengan mudah.
          </h1>
          <p className="mt-3 text-sm text-white/95">
            Sesi absensi QR, rekap otomatis, izin siswa, dan laporan dalam satu
            panel.
          </p>
        </div>
        <p className="text-xs text-white/85">
          Panel manajemen untuk admin & guru.
        </p>
      </div>

      <div className="flex flex-1 items-center justify-center p-6">
        <form onSubmit={onSubmit} className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-primary-dark text-white">
              <CalendarCheck2 size={20} />
            </div>
            <span className="font-extrabold">Absensi Sekolah</span>
          </div>

          <h2 className="text-2xl font-extrabold">Masuk</h2>
          <p className="mt-1 text-sm text-muted">
            Gunakan akun admin atau guru.
          </p>

          {error && (
            <div className="mt-4 rounded-xl border border-alfa/20 bg-alfa/5 px-3.5 py-2.5 text-sm text-alfa">
              {error}
            </div>
          )}

          <label className="mt-6 block">
            <span className="mb-1.5 block text-sm font-semibold">Email</span>
            <div className="relative">
              <Mail
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
              />
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@sekolah.id"
                className={inputClass}
              />
            </div>
          </label>

          <label className="mt-4 block">
            <span className="mb-1.5 block text-sm font-semibold">Password</span>
            <div className="relative">
              <Lock
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
              />
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className={inputClass}
              />
            </div>
          </label>

          <button
            type="submit"
            disabled={busy}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-sm font-bold text-white transition hover:bg-primary-dark disabled:opacity-60"
          >
            {busy && <Loader2 size={16} className="animate-spin" />}
            Masuk
          </button>

          <p className="mt-4 text-center text-sm text-muted">
            Lupa kata sandi? Hubungi admin sekolah untuk diatur ulang.
          </p>
        </form>
      </div>
    </div>
  );
}
