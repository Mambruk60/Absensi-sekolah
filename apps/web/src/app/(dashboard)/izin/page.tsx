"use client";

import { Check, ExternalLink, FileCheck2, X } from "lucide-react";
import { useState } from "react";

import {
  Card,
  ErrorNotice,
  ConfirmDialog,
  EmptyState,
  Notice,
  PageHeader,
  Spinner,
  StatusBadge,
} from "@/components/ui";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { useAsync } from "@/lib/hooks";
import { supabase } from "@/lib/supabase";
import type { LeaveRequest } from "@/lib/types";

type LeaveRow = LeaveRequest & {
  profiles?: { full_name: string; nis: string | null; school_id: string | null } | null;
};

const FILTERS = [
  { value: "all", label: "Semua" },
  { value: "pending", label: "Menunggu" },
  { value: "approved", label: "Disetujui" },
  { value: "rejected", label: "Ditolak" },
] as const;

export default function LeavePage() {
  const [filter, setFilter] = useState<string>("pending");
  const [message, setMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmReject, setConfirmReject] = useState<LeaveRow | null>(null);
  const [undoReject, setUndoReject] = useState<LeaveRow | null>(null);

  // Filter status di server agar pengajuan pending lama tidak tertutup
  // 100 baris terbaru berstatus lain.
  const leaves = useAsync(async () => {
    let query = supabase
      .from("leave_requests")
      .select("*, profiles!leave_requests_student_id_fkey(full_name, nis, school_id)")
      .order("created_at", { ascending: false });
    if (filter !== "all") query = query.eq("status", filter);
    const { data, error } = await query.limit(100);
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as LeaveRow[];
  }, [filter]);

  const filtered = leaves.data ?? [];

  async function doReview(
    row: LeaveRow,
    status: "approved" | "rejected"
  ): Promise<boolean> {
    if (busyId) return false;
    setBusyId(row.id);
    setMessage(null);
    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) {
        setMessage("Sesi login tidak ditemukan. Silakan login ulang.");
        return false;
      }
      const { data: updated, error } = await supabase
        .from("leave_requests")
        .update({
          status,
          reviewed_by: userData.user.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq("id", row.id)
        .eq("status", "pending")
        .select("id");
      if (error) {
        setMessage(error.message);
        return false;
      }
      if (!updated || updated.length === 0) {
        setMessage(
          "Pengajuan ini sudah diputuskan (mungkin oleh staf lain). Memuat ulang..."
        );
        leaves.reload();
        return false;
      }
      if (status === "rejected") setUndoReject(row);
      else setUndoReject(null);
      leaves.reload();
      return true;
    } finally {
      setBusyId(null);
    }
  }

  async function undoRejection(row: LeaveRow) {
    const { data, error } = await supabase
      .from("leave_requests")
      .update({ status: "pending", reviewed_by: null, reviewed_at: null })
      .eq("id", row.id)
      .eq("status", "rejected")
      .select("id");
    if (error || !data || data.length === 0) {
      setMessage("Urungkan gagal. Muat ulang halaman.");
      leaves.reload();
      return;
    }
    setUndoReject(null);
    leaves.reload();
  }

  async function openAttachment(row: LeaveRow) {
    const path = row.attachment_path;
    if (!path) return;
    const segments = path.split("/");
    const schoolId = row.profiles?.school_id;
    if (
      !schoolId ||
      segments[0] !== schoolId ||
      segments[1] !== row.student_id
    ) {
      setMessage("Lampiran tidak valid untuk pengajuan ini.");
      return;
    }
    const { data, error } = await supabase.storage
      .from("leave-attachments")
      .createSignedUrl(path, 120);
    if (error || !data?.signedUrl) {
      setMessage(error?.message ?? "Gagal membuka lampiran");
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  return (
    <div>
      <PageHeader
        title="Izin & Sakit"
        description="Tinjau pengajuan izin atau sakit dari siswa."
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            onClick={() => setFilter(f.value)}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${
              filter === f.value
                ? "bg-primary text-white"
                : "border border-line bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {message && (
        <div className="mb-4">
          <Notice tone="error">{message}</Notice>
        </div>
      )}

      {undoReject && (
        <div className="mb-4">
          <Notice tone="success">
            <span className="flex flex-wrap items-center gap-3">
              <span>
                Pengajuan {undoReject.profiles?.full_name ?? "siswa"} ditolak.
              </span>
              <button
                onClick={() => void undoRejection(undoReject)}
                className="rounded-lg bg-white/80 px-2.5 py-1 text-xs font-bold underline"
              >
                Urungkan
              </button>
            </span>
          </Notice>
        </div>
      )}

      {leaves.loading ? (
        <Spinner />
      ) : leaves.error ? (
        <ErrorNotice
          message={`Gagal memuat izin: ${leaves.error}`}
          onRetry={leaves.reload}
        />
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FileCheck2 size={20} />}
            title="Tidak ada pengajuan"
            description="Pengajuan izin/sakit siswa akan muncul di sini."
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((row) => (
            <Card key={row.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-bold">
                      {row.profiles?.full_name ?? "Siswa"}
                    </p>
                    <span className="text-xs text-muted">
                      {row.profiles?.nis ?? ""}
                    </span>
                    <StatusBadge status={row.status} />
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    {row.type === "sakit" ? "Sakit" : "Izin"} •{" "}
                    {fmtDate(row.start_date)} - {fmtDate(row.end_date)}
                  </p>
                  {row.reason && (
                    <p className="mt-2 max-w-xl text-sm">{row.reason}</p>
                  )}
                  <p className="mt-1 text-xs text-muted">
                    Diajukan {fmtDateTime(row.created_at)}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {row.attachment_path && (
                    <button
                      onClick={() => openAttachment(row)}
                      aria-label={`Lihat surat keterangan ${row.profiles?.full_name ?? "siswa"}`}
                      className="flex min-h-[44px] items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-bold text-slate-600 transition hover:bg-slate-50"
                    >
                      <ExternalLink size={13} /> Surat
                    </button>
                  )}
                  {row.status === "pending" && (
                    <>
                      <button
                        onClick={() => void doReview(row, "approved")}
                        disabled={busyId !== null}
                        aria-label={`Setujui pengajuan ${row.profiles?.full_name ?? "siswa"}`}
                        className="flex min-h-[44px] items-center gap-1.5 rounded-lg bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-500/20 disabled:opacity-50"
                      >
                        <Check size={13} /> Setujui
                      </button>
                      <button
                        onClick={() => setConfirmReject(row)}
                        disabled={busyId !== null}
                        aria-label={`Tolak pengajuan ${row.profiles?.full_name ?? "siswa"}`}
                        className="flex min-h-[44px] items-center gap-1.5 rounded-lg bg-red-500/10 px-3 py-1.5 text-xs font-bold text-red-700 transition hover:bg-red-500/20 disabled:opacity-50"
                      >
                        <X size={13} /> Tolak
                      </button>
                    </>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!confirmReject}
        onClose={() => setConfirmReject(null)}
        onConfirm={() => {
          const row = confirmReject;
          setConfirmReject(null);
          if (row) void doReview(row, "rejected");
        }}
        title="Tolak pengajuan?"
        description={
          <>
            Pengajuan {confirmReject?.type === "sakit" ? "sakit" : "izin"}{" "}
            <strong className="text-ink">
              {confirmReject?.profiles?.full_name ?? "siswa"}
            </strong>{" "}
            ({fmtDate(confirmReject?.start_date)} –{" "}
            {fmtDate(confirmReject?.end_date)}) akan ditolak. Keputusan ini
            bisa diurungkan sesaat setelahnya.
          </>
        }
        confirmLabel="Ya, tolak"
        danger
      />
    </div>
  );
}
