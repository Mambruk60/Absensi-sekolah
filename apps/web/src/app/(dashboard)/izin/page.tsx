"use client";

import { Check, ExternalLink, FileCheck2, X } from "lucide-react";
import { useMemo, useState } from "react";

import {
  Card,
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
  profiles?: { full_name: string; nis: string | null } | null;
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

  const leaves = useAsync(async () => {
    const { data, error } = await supabase
      .from("leave_requests")
      .select("*, profiles!leave_requests_student_id_fkey(full_name, nis)")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as LeaveRow[];
  });

  const filtered = useMemo(() => {
    const rows = leaves.data ?? [];
    return filter === "all" ? rows : rows.filter((r) => r.status === filter);
  }, [leaves.data, filter]);

  async function review(row: LeaveRow, status: "approved" | "rejected") {
    const { data: userData } = await supabase.auth.getUser();
    const { error } = await supabase
      .from("leave_requests")
      .update({
        status,
        reviewed_by: userData.user?.id ?? null,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", row.id);
    if (error) {
      setMessage(error.message);
      return;
    }
    leaves.reload();
  }

  async function openAttachment(path: string) {
    const { data, error } = await supabase.storage
      .from("leave-attachments")
      .createSignedUrl(path, 120);
    if (error || !data?.signedUrl) {
      setMessage(error?.message ?? "Gagal membuka lampiran");
      return;
    }
    window.open(data.signedUrl, "_blank");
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

      {leaves.loading ? (
        <Spinner />
      ) : leaves.error ? (
        <Notice tone="error">Gagal memuat izin: {leaves.error}</Notice>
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
                      onClick={() => openAttachment(row.attachment_path!)}
                      className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-bold text-slate-600 transition hover:bg-slate-50"
                    >
                      <ExternalLink size={13} /> Surat
                    </button>
                  )}
                  {row.status === "pending" && (
                    <>
                      <button
                        onClick={() => review(row, "approved")}
                        className="flex items-center gap-1.5 rounded-lg bg-hadir/10 px-3 py-1.5 text-xs font-bold text-hadir transition hover:bg-hadir/20"
                      >
                        <Check size={13} /> Setujui
                      </button>
                      <button
                        onClick={() => review(row, "rejected")}
                        className="flex items-center gap-1.5 rounded-lg bg-alfa/10 px-3 py-1.5 text-xs font-bold text-alfa transition hover:bg-alfa/20"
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
    </div>
  );
}
