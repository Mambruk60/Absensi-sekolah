"use client";

import { Clock4, DoorOpen, Expand } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "react-qr-code";

import { Notice, Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import {
  fmtTime,
  jakartaClockHms,
  jakartaDateKey,
  jakartaFullDayLabel,
} from "@/lib/format";
import { supabase } from "@/lib/supabase";

const ROTATE_MS = 30_000;

interface GateSession {
  id: string;
  label: string;
  direction: string | null;
  starts_at: string;
  ends_at: string;
  is_active: boolean;
}

/**
 * Kios gerbang: tampilan QR layar penuh untuk gerbang sekolah.
 * Sesi hari ini disiapkan otomatis; token QR berganti tiap 30 detik.
 */
export default function GateKioskPage() {
  const { profile } = useAuth();
  const isStaff = profile?.role === "admin" || profile?.role === "guru";
  const [now, setNow] = useState(() => new Date());
  const [sessions, setSessions] = useState<GateSession[]>([]);
  const [holiday, setHoliday] = useState<string | null>(null);
  const [tokenState, setTokenState] = useState({
    sessionId: "",
    token: "",
    shortCode: "",
  });
  const [countdown, setCountdown] = useState(ROTATE_MS / 1000);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempts, setAttempts] = useState<[string, number][]>([]);

  useEffect(() => {
    const interval = setInterval(() => {
      setNow(new Date());
      setCountdown((c) => Math.max(c - 1, 0));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const loadSessions = useCallback(async () => {
    const today = jakartaDateKey();
    const { data: holidayRow } = await supabase
      .from("holidays")
      .select("name")
      .eq("date", today)
      .maybeSingle();
    setHoliday(holidayRow ? (holidayRow.name as string) : null);
    if (holidayRow) {
      setSessions([]);
      setReady(true);
      return;
    }

    // Tanggal dikirim eksplisit dalam zona waktu sekolah (bukan default UTC DB).
    let ensureErrorMessage: string | null = null;
    if (isStaff) {
      const { error: ensureError } = await supabase.rpc(
        "ensure_sessions_for_date",
        { p_date: today }
      );
      if (ensureError) ensureErrorMessage = ensureError.message;
    }

    const { data, error: listError } = await supabase
      .from("attendance_sessions")
      .select("id, label, direction, starts_at, ends_at, is_active")
      .eq("session_date", today)
      .eq("type", "gerbang")
      .order("starts_at");
    // Sesi yang tetap terdaftar ditampilkan walau ensure gagal sesaat.
    setError(listError?.message ?? ensureErrorMessage);
    setSessions((data ?? []) as GateSession[]);
    setReady(true);

    // Ringkasan penolakan absen hari ini (diagnosa gerbang).
    const { data: attemptRows } = await supabase
      .from("attendance_attempts")
      .select("code")
      .gte("created_at", new Date(`${today}T00:00:00+07:00`).toISOString())
      .limit(500);
    const counts = new Map<string, number>();
    for (const a of attemptRows ?? []) {
      const code = a.code as string;
      counts.set(code, (counts.get(code) ?? 0) + 1);
    }
    setAttempts([...counts.entries()].sort((a, b) => b[1] - a[1]));
  }, [isStaff]);

  useEffect(() => {
    const refresh = () => {
      void loadSessions();
    };
    const initial = window.setTimeout(refresh, 0);
    const interval = setInterval(refresh, 30_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(initial);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loadSessions, profile, isStaff]);

  // Latar (sidebar & header mobile) dibuat inert agar tidak terjangkau
  // keyboard saat kios layar penuh tampil.
  useEffect(() => {
    const targets = ["app-sidebar", "app-mobile-header"]
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    targets.forEach((el) => {
      (el as HTMLElement & { inert?: boolean }).inert = true;
    });
    return () => {
      targets.forEach((el) => {
        (el as HTMLElement & { inert?: boolean }).inert = false;
      });
    };
  }, []);

  // Pilih sesi AKTIF yang sedang berjalan; jika tidak ada, sesi aktif terdekat.
  const chosen = useMemo(() => {
    const activeSessions = sessions.filter((s) => s.is_active);
    if (activeSessions.length === 0) return null;
    const t = now.getTime();
    const active = activeSessions.find(
      (s) => new Date(s.starts_at).getTime() <= t && new Date(s.ends_at).getTime() >= t
    );
    if (active) return active;
    return (
      activeSessions.find((s) => new Date(s.starts_at).getTime() > t) ??
      activeSessions[activeSessions.length - 1]
    );
  }, [sessions, now]);

  // Token milik sesi sebelumnya tidak boleh tampil sesaat di sesi baru.
  const chosenId = chosen?.id;
  const token = tokenState.sessionId === chosenId ? tokenState.token : "";
  const shortCode = tokenState.sessionId === chosenId ? tokenState.shortCode : "";

  const windowState = useMemo(() => {
    if (!chosen) return "closed" as const;
    const t = now.getTime();
    if (t < new Date(chosen.starts_at).getTime()) return "upcoming" as const;
    if (t > new Date(chosen.ends_at).getTime()) return "ended" as const;
    return "open" as const;
  }, [chosen, now]);

  const rotate = useCallback(async () => {
    if (!chosen || windowState !== "open") return;
    const next = `${chosen.id.replaceAll("-", "").slice(0, 8)}-${crypto.randomUUID()}`;
    const { data: code, error: rotateError } = await supabase.rpc(
      "rotate_session_token",
      {
        p_session_id: chosen.id,
        p_token: next,
      }
    );
    if (!rotateError) {
      setTokenState({
        sessionId: chosen.id,
        token: next,
        shortCode: typeof code === "string" ? code : "",
      });
      setCountdown(ROTATE_MS / 1000);
    }
  }, [chosen, windowState]);

  useEffect(() => {
    if (!chosen || windowState !== "open") return;
    const initial = window.setTimeout(() => {
      void rotate();
    }, 0);
    const interval = setInterval(() => {
      void rotate();
    }, ROTATE_MS);
    return () => {
      clearTimeout(initial);
      clearInterval(interval);
    };
  }, [rotate, chosen, windowState]);

  const clock = jakartaClockHms(now);
  const dateLabel = jakartaFullDayLabel(now);

  return (
    <div className="fixed inset-0 z-40 flex flex-col items-center justify-between overflow-y-auto bg-gradient-to-br from-primary to-primary-dark p-6 text-white">
      <h1 className="sr-only">Kios Gerbang Absensi</h1>
      <div className="flex w-full items-center justify-between">
        <Link
          href="/sesi"
          className="rounded-xl bg-white/10 px-4 py-2 text-sm font-semibold text-white/90 transition hover:bg-white/20"
        >
          ← Kembali
        </Link>
        <div className="text-right">
          <p className="text-sm font-semibold text-white/80">{dateLabel}</p>
          <p className="font-mono text-3xl font-extrabold tabular-nums">{clock}</p>
        </div>
        <button
          onClick={() => {
            void (async () => {
              try {
                await document.documentElement.requestFullscreen?.();
              } catch {
                // Browser menolak fullscreen - abaikan.
              }
            })();
          }}
          className="rounded-xl bg-white/10 p-2.5 text-white/90 transition hover:bg-white/20"
          aria-label="Layar penuh"
        >
          <Expand size={18} />
        </button>
      </div>

      <div className="flex w-full max-w-xl flex-col items-center gap-5 py-6">
        {!ready ? (
          <Spinner />
        ) : holiday ? (
          <div className="rounded-3xl bg-white p-10 text-center text-slate-800 shadow-2xl">
            <p className="text-3xl font-extrabold">Libur</p>
            <p className="mt-2 text-lg font-semibold">{holiday}</p>
            <p className="mt-1 text-sm text-muted">Tidak ada absensi hari ini.</p>
          </div>
        ) : error && !chosen ? (
          <div className="w-full">
            <Notice tone="error">Gagal menyiapkan sesi: {error}</Notice>
            <button
              onClick={loadSessions}
              className="mt-4 w-full rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-primary"
            >
              Coba Lagi
            </button>
          </div>
        ) : !chosen ? (
          <div className="rounded-3xl bg-white p-10 text-center text-slate-800 shadow-2xl">
            <p className="text-xl font-bold">Belum ada sesi gerbang</p>
            <p className="mt-1 text-sm text-muted">
              Sesi dibuat otomatis saat jadwal sekolah tersedia.
            </p>
          </div>
        ) : (
          <>
            {error && (
              <div className="w-full">
                <Notice tone="error">
                  Peringatan: {error} — daftar sesi tetap ditampilkan.
                </Notice>
              </div>
            )}
            <div className="flex items-center gap-2 rounded-full bg-white/15 px-5 py-2 backdrop-blur">
              <DoorOpen size={16} />
              <span className="text-sm font-bold">
                Gerbang {chosen.label} • {fmtTime(chosen.starts_at)} -{" "}
                {fmtTime(chosen.ends_at)}
              </span>
            </div>

            {windowState === "open" ? (
              <>
                <div className="rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
                  {token ? (
                    <QRCode value={token} size={300} />
                  ) : (
                    <div className="flex h-[300px] w-[300px] items-center justify-center">
                      <Spinner className="py-0" />
                    </div>
                  )}
                </div>
                {shortCode && (
                  <div className="rounded-2xl bg-white/10 px-5 py-3 text-center">
                    <p className="text-xs font-semibold uppercase tracking-wide text-white/75">
                      Kode cadangan (jika proyektor mati)
                    </p>
                    <p className="font-mono text-3xl font-extrabold tracking-[0.3em] tabular-nums">
                      {shortCode}
                    </p>
                  </div>
                )}
                <div className="flex w-full max-w-sm items-center gap-3 text-white/80">
                  <Clock4 size={15} />
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/20">
                    <div
                      className="h-full rounded-full bg-accent transition-all duration-1000"
                      style={{ width: `${(countdown / (ROTATE_MS / 1000)) * 100}%` }}
                    />
                  </div>
                  <span className="w-16 text-right text-sm font-semibold tabular-nums">
                    {countdown} dtk
                  </span>
                </div>
                <p className="text-center text-sm text-white/95">
                  Scan QR ini dengan aplikasi Absensi Sekolah, lalu ambil selfie.
                </p>
                {attempts.length > 0 && (
                  <div className="w-full max-w-sm rounded-xl bg-white/10 px-4 py-2.5 text-center text-xs text-white/85">
                    <span className="font-bold">Penolakan hari ini: </span>
                    {attempts
                      .slice(0, 5)
                      .map(([code, count]) => `${code} ${count}`)
                      .join(" · ")}
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-3xl bg-white p-10 text-center text-slate-800 shadow-2xl">
                <p className="text-xl font-bold">
                  {windowState === "upcoming" ? "Belum dibuka" : "Sesi telah berakhir"}
                </p>
                <p className="mt-1 text-sm text-muted">
                  {windowState === "upcoming"
                    ? `Gerbang ${chosen.label} dibuka pukul ${fmtTime(chosen.starts_at)}`
                    : "QR akan aktif kembali saat sesi berikutnya dibuka."}
                </p>
              </div>
            )}
          </>
        )}
      </div>

      <div className="pb-2 text-center text-xs text-white/85">
        Absensi Sekolah • Kios Gerbang
      </div>
    </div>
  );
}
