"use client";

import { format } from "date-fns";
import { id as idLocale } from "date-fns/locale";
import { Clock4, DoorOpen, Expand } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "react-qr-code";

import { Notice, Spinner } from "@/components/ui";
import { fmtTime } from "@/lib/format";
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
  const [now, setNow] = useState(() => new Date());
  const [sessions, setSessions] = useState<GateSession[]>([]);
  const [holiday, setHoliday] = useState<string | null>(null);
  const [token, setToken] = useState("");
  const [countdown, setCountdown] = useState(ROTATE_MS / 1000);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const interval = setInterval(() => {
      setNow(new Date());
      setCountdown((c) => Math.max(c - 1, 0));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const today = format(new Date(), "yyyy-MM-dd");
      const { data: holidayRow } = await supabase
        .from("holidays")
        .select("name")
        .eq("date", today)
        .maybeSingle();
      if (!active) return;
      if (holidayRow) {
        setHoliday(holidayRow.name as string);
        setReady(true);
        return;
      }

      const { error: ensureError } = await supabase.rpc("ensure_sessions_for_date");
      if (ensureError) {
        setError(ensureError.message);
        setReady(true);
        return;
      }

      const { data, error: listError } = await supabase
        .from("attendance_sessions")
        .select("id, label, direction, starts_at, ends_at, is_active")
        .eq("session_date", today)
        .eq("type", "gerbang")
        .order("starts_at");
      if (!active) return;
      if (listError) setError(listError.message);
      setSessions((data ?? []) as GateSession[]);
      setReady(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Pilih sesi yang sedang berjalan; jika tidak ada, sesi terdekat.
  const chosen = useMemo(() => {
    if (sessions.length === 0) return null;
    const t = now.getTime();
    const active = sessions.find(
      (s) => new Date(s.starts_at).getTime() <= t && new Date(s.ends_at).getTime() >= t
    );
    if (active) return active;
    return (
      sessions.find((s) => new Date(s.starts_at).getTime() > t) ??
      sessions[sessions.length - 1]
    );
  }, [sessions, now]);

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
    const { error: rotateError } = await supabase.rpc("rotate_session_token", {
      p_session_id: chosen.id,
      p_token: next,
    });
    if (!rotateError) {
      setToken(next);
      setCountdown(ROTATE_MS / 1000);
    }
  }, [chosen, windowState]);

  useEffect(() => {
    if (!chosen || windowState !== "open") return;
    rotate();
    const interval = setInterval(rotate, ROTATE_MS);
    return () => clearInterval(interval);
  }, [rotate, chosen, windowState]);

  const clock = format(now, "HH:mm:ss");
  const dateLabel = format(now, "EEEE, d MMMM yyyy", { locale: idLocale });

  return (
    <div className="fixed inset-0 z-40 flex flex-col items-center justify-between overflow-y-auto bg-gradient-to-br from-primary to-primary-dark p-6 text-white">
      <header className="flex w-full items-center justify-between">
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
          onClick={() => document.documentElement.requestFullscreen?.()}
          className="rounded-xl bg-white/10 p-2.5 text-white/90 transition hover:bg-white/20"
          aria-label="Layar penuh"
        >
          <Expand size={18} />
        </button>
      </header>

      <main className="flex w-full max-w-xl flex-col items-center gap-5 py-6">
        {!ready ? (
          <Spinner />
        ) : holiday ? (
          <div className="rounded-3xl bg-white p-10 text-center text-slate-800 shadow-2xl">
            <p className="text-3xl font-extrabold">🎉 Libur</p>
            <p className="mt-2 text-lg font-semibold">{holiday}</p>
            <p className="mt-1 text-sm text-muted">Tidak ada absensi hari ini.</p>
          </div>
        ) : error ? (
          <div className="w-full">
            <Notice tone="error">Gagal menyiapkan sesi: {error}</Notice>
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
                <p className="text-center text-sm text-white/70">
                  Scan QR ini dengan aplikasi Absensi Sekolah, lalu ambil selfie.
                </p>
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
      </main>

      <footer className="pb-2 text-center text-xs text-white/50">
        Absensi Sekolah • Kios Gerbang
      </footer>
    </div>
  );
}
