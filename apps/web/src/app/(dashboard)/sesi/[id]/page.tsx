"use client";

import {
  ArrowLeft,
  ArrowLeftRight,
  CheckCircle2,
  Clock4,
  Maximize2,
  Minimize2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Square,
  UserPlus,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import QRCode from "react-qr-code";

import { Card, ConfirmDialog, Modal, Notice, Spinner, StatusBadge } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { fmtDate, fmtTime, friendlyDbError, jakartaWallTimeToDate } from "@/lib/format";
import { useAsync } from "@/lib/hooks";
import { supabase } from "@/lib/supabase";
import type { AttendanceSession } from "@/lib/types";

interface RecordRow {
  id: string;
  student_id: string;
  status: string;
  method: string;
  checked_at: string;
  distance_m: number | null;
  profiles?: { full_name: string; nis: string | null } | null;
}

interface MemberRow {
  student_id: string;
  profiles?: { full_name: string; nis: string | null } | null;
}

const TOKEN_ROTATE_MS = 30_000;

type SessionWithSchedule = AttendanceSession & {
  schedules?: { start_time: string; end_time: string } | null;
};

/** Semua kelas pada sesi (array baru, atau fallback kelas utama). */
function sessionClassIdsOf(
  row: { class_ids?: string[] | null; class_id: string | null } | null | undefined
): string[] {
  if (!row) return [];
  return row.class_ids && row.class_ids.length > 0
    ? row.class_ids
    : row.class_id
      ? [row.class_id]
      : [];
}

/** Instan mulai terjadwal dari jadwal pelajaran (dalam TZ sekolah). */
function scheduledStartMsOf(s: SessionWithSchedule): number {
  if (s.schedule_id && s.schedules?.start_time) {
    return jakartaWallTimeToDate(
      `${s.session_date}T${s.schedules.start_time.slice(0, 5)}`
    ).getTime();
  }
  return Date.parse(s.starts_at);
}

/** Sesi mapel terjadwal dianggap "sudah dimulai" bila guru menekan Mulai
 *  (starts_at bergeser dari jadwal). Sesi manual tidak mengenal status ini. */
function isSessionStarted(s: SessionWithSchedule): boolean {
  if (!s.schedule_id) return false;
  return Date.parse(s.starts_at) !== scheduledStartMsOf(s);
}

export default function SessionDetailPage() {
  const { profile } = useAuth();
  const params = useParams<{ id: string }>();
  const sessionId = params.id;

  const [token, setToken] = useState<string>("");
  const [shortCode, setShortCode] = useState<string>("");
  const [countdown, setCountdown] = useState(TOKEN_ROTATE_MS / 1000);
  const [clockMs, setClockMs] = useState(0);
  const [projector, setProjector] = useState(false);
  const [tick, setTick] = useState(0);
  const [manualStudent, setManualStudent] = useState("");
  const [manualStatus, setManualStatus] = useState("hadir");
  const [manualBusy, setManualBusy] = useState(false);
  const [manualMessage, setManualMessage] =
    useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [manualQuery, setManualQuery] = useState("");
  const manualSearchRef = useRef<HTMLInputElement>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkList, setBulkList] = useState<{ id: string; full_name: string; nis: string | null }[]>([]);
  const [bulkSelected, setBulkSelected] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState("hadir");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMessage, setBulkMessage] = useState<string | null>(null);
  const [rotateError, setRotateError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [closePlan, setClosePlan] = useState<{ missing: number; total: number; izinCount: number } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionNotice, setActionNotice] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [correcting, setCorrecting] = useState<RecordRow | null>(null);
  const [correctionStatus, setCorrectionStatus] = useState("hadir");
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionBusy, setCorrectionBusy] = useState(false);
  const [studentTotal, setStudentTotal] = useState<number | null>(null);

  const studentList = useAsync(async () => {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, full_name, nis")
      .eq("role", "siswa")
      .eq("is_active", true)
      .order("full_name");
    if (error) throw new Error(error.message);
    return (data ?? []) as { id: string; full_name: string; nis: string | null }[];
  }, []);

  async function markManual() {
    if (!manualStudent) {
      setManualMessage({ tone: "error", text: "Pilih siswa dulu" });
      return;
    }
    setManualBusy(true);
    setManualMessage(null);
    const { data: userData } = await supabase.auth.getUser();
    const { error } = await supabase.from("attendance_records").insert({
      session_id: sessionId,
      student_id: manualStudent,
      status: manualStatus,
      method: "manual",
      marked_by: userData.user?.id,
      notes: "Dicatat manual oleh staf",
    });
    setManualBusy(false);
    if (error) {
      setManualMessage({
        tone: "error",
        text:
          error.code === "23505"
            ? "Siswa ini sudah punya catatan di sesi ini"
            : error.message,
      });
      return;
    }
    setManualMessage({ tone: "success", text: "Kehadiran tersimpan" });
    setManualStudent("");
    setManualQuery("");
    records.reload();
    manualSearchRef.current?.focus();
  }

  const session = useAsync(async () => {
    const { data, error } = await supabase
      .from("attendance_sessions")
      .select("*, classes(name), subjects(name), schedules(start_time, end_time)")
      .eq("id", sessionId)
      .single();
    if (error) throw new Error(error.message);
    return data as AttendanceSession & {
      classes?: { name: string } | null;
      subjects?: { name: string } | null;
      schedules?: { start_time: string; end_time: string } | null;
    };
  }, [sessionId]);

  const records = useAsync(async () => {
    const { data, error } = await supabase
      .from("attendance_records")
      .select("id, student_id, status, method, checked_at, distance_m, profiles(full_name, nis)")
      .eq("session_id", sessionId)
      .order("checked_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as RecordRow[];
  }, [sessionId, tick]);

  const members = useAsync(async () => {
    const ids = sessionClassIdsOf(session.data);
    if (ids.length === 0) return [] as MemberRow[];
    const { data, error } = await supabase
      .from("class_members")
      .select("student_id, profiles(full_name, nis)")
      .in("class_id", ids)
      .order("student_id");
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as MemberRow[];
  }, [session.data?.class_id, session.data?.class_ids]);

  // Token QR: dibuat ulang tiap 30 detik HANYA selama sesi aktif & dalam
  // jendela waktu. Lewat RPC agar token lama disimpan sebagai prev_token.
  const rotateToken = useCallback(async () => {
    const current = session.data;
    if (!sessionId || !current?.is_active) return;
    const now = Date.now();
    if (
      now < new Date(current.starts_at).getTime() ||
      now > new Date(current.ends_at).getTime()
    ) {
      return;
    }
    // Sesi terjadwal: QR baru berputar setelah guru menekan Mulai Sesi.
    if (isSessionStarted(current as SessionWithSchedule) === false &&
        (current as SessionWithSchedule).schedule_id) {
      return;
    }
    const next = `${sessionId.replaceAll("-", "").slice(0, 8)}-${crypto.randomUUID()}`;
    const { data: code, error } = await supabase.rpc("rotate_session_token", {
      p_session_id: sessionId,
      p_token: next,
    });
    if (error) {
      // Jangan reset countdown: kode yang tampil sudah tidak segar.
      setRotateError(error.message);
      return;
    }
    setRotateError(null);
    setToken(next);
    setShortCode(typeof code === "string" ? code : "");
    setCountdown(TOKEN_ROTATE_MS / 1000);
  }, [sessionId, session.data]);

  useEffect(() => {
    const initial = window.setTimeout(() => {
      void rotateToken();
    }, 0);
    const interval = setInterval(() => {
      void rotateToken();
    }, TOKEN_ROTATE_MS);
    return () => {
      clearTimeout(initial);
      clearInterval(interval);
    };
  }, [rotateToken]);

  useEffect(() => {
    const tickClock = () => {
      setClockMs(Date.now());
      setCountdown((c) => Math.max(c - 1, 0));
    };
    const initial = window.setTimeout(tickClock, 0);
    const interval = setInterval(tickClock, 1000);
    return () => {
      clearTimeout(initial);
      clearInterval(interval);
    };
  }, []);

  // Refresh monitoring tiap 15 detik (fallback bila realtime mati).
  useEffect(() => {
    const interval = setInterval(() => setTick((t) => t + 1), 15_000);
    return () => clearInterval(interval);
  }, []);

  const presentIds = useMemo(
    () => new Set((records.data ?? []).map((r) => r.student_id)),
    [records.data]
  );

  async function startSession() {
    const row = session.data as SessionWithSchedule | undefined;
    if (!row || actionBusy) return;
    const now = new Date();
    const scheduledMs = scheduledStartMsOf(row);
    if (now.getTime() < scheduledMs - 15 * 60_000) {
      setCloseError(
        "Sesi belum bisa dimulai. Paling cepat 15 menit sebelum jadwal."
      );
      return;
    }
    // Geser jendela: mulai = sekarang, selesai diperpanjang sebesar
    // keterlambatan agar durasi pelajaran utuh.
    const delayMs = Math.max(0, now.getTime() - scheduledMs);
    const newEnds = new Date(Date.parse(row.ends_at) + delayMs);
    setActionBusy(true);
    setCloseError(null);
    const { data, error } = await supabase
      .from("attendance_sessions")
      .update({
        starts_at: now.toISOString(),
        ends_at: newEnds.toISOString(),
      })
      .eq("id", row.id)
      .eq("is_active", true)
      .select("id");
    setActionBusy(false);
    if (error) {
      setCloseError(friendlyDbError(error.message));
      return;
    }
    if (!data || data.length === 0) {
      setCloseError(
        "Sesi tidak bisa dimulai. Hanya guru pengampu atau admin yang berhak."
      );
      return;
    }
    session.reload();
  }

  async function extendSession() {
    const row = session.data;
    if (!row || actionBusy) return;
    const newEnds = new Date(Date.parse(row.ends_at) + 10 * 60_000);
    setActionBusy(true);
    setCloseError(null);
    const { data, error } = await supabase
      .from("attendance_sessions")
      .update({ ends_at: newEnds.toISOString() })
      .eq("id", row.id)
      .eq("is_active", true)
      .select("id");
    setActionBusy(false);
    if (error) {
      setCloseError(friendlyDbError(error.message));
      return;
    }
    if (!data || data.length === 0) {
      setCloseError(
        "Sesi tidak bisa diperpanjang. Hanya guru pengampu atau admin yang berhak."
      );
      return;
    }
    session.reload();
  }

  /** Peta student_id -> jenis izin ("izin"/"sakit") dari pengajuan DISETUJUI
   *  yang mencakup tanggal sesi. Tanpa studentIds: semua pengajuan tanggal itu. */
  async function fetchApprovedLeaveMap(
    date: string,
    studentIds?: string[]
  ): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    const chunks =
      studentIds && studentIds.length > 0
        ? Array.from(
            { length: Math.ceil(studentIds.length / 200) },
            (_, i) => studentIds.slice(i * 200, i * 200 + 200)
          )
        : [undefined];
    for (const chunk of chunks) {
      let query = supabase
        .from("leave_requests")
        .select("student_id, type")
        .eq("status", "approved")
        .lte("start_date", date)
        .gte("end_date", date);
      if (chunk) query = query.in("student_id", chunk);
      const { data, error } = await query;
      if (error) throw new Error(friendlyDbError(error.message));
      for (const row of data ?? []) {
        map.set(row.student_id as string, row.type as string);
      }
    }
    return map;
  }

  async function takeoverSession() {
    const row = session.data;
    if (!row || actionBusy || !profile) return;
    setActionBusy(true);
    setActionNotice(null);
    const { data, error } = await supabase.rpc("takeover_session", {
      p_session_id: row.id,
      p_teacher_id: profile.id,
    });
    setActionBusy(false);
    if (error) {
      setActionNotice({ tone: "error", text: friendlyDbError(error.message) });
      return;
    }
    if (data === false) {
      setActionNotice({
        tone: "error",
        text: "Tidak bisa mengambil alih: sesi sudah ditutup atau kamu bukan staf sekolah ini.",
      });
      return;
    }
    setActionNotice({
      tone: "success",
      text: "Kamu sekarang guru pengampu sesi ini dan bisa memulainya.",
    });
    session.reload();
  }

  async function correctRecord() {
    const rec = correcting;
    if (!rec || correctionBusy) return;
    if (!correctionReason.trim()) {
      setActionNotice({ tone: "error", text: "Alasan koreksi wajib diisi." });
      return;
    }
    setCorrectionBusy(true);
    setActionNotice(null);
    const { data, error } = await supabase
      .from("attendance_records")
      .update({
        status: correctionStatus,
        notes: `Koreksi: ${correctionReason.trim()}`,
      })
      .eq("id", rec.id)
      .select("id");
    setCorrectionBusy(false);
    if (error) {
      setActionNotice({ tone: "error", text: friendlyDbError(error.message) });
      return;
    }
    if (!data || data.length === 0) {
      setActionNotice({
        tone: "error",
        text: "Koreksi tidak tersimpan. Hanya staf sekolah yang berhak.",
      });
      return;
    }
    setActionNotice({
      tone: "success",
      text: "Status kehadiran dikoreksi (perubahan tercatat di audit log).",
    });
    setCorrecting(null);
    setCorrectionReason("");
    records.reload();
  }

  function openBulk() {
    const row = session.data;
    if (!row) return;
    const all =
      row.type === "mapel" && members.data
        ? members.data.map((m) => ({
            id: m.student_id,
            full_name: m.profiles?.full_name ?? "Siswa",
            nis: m.profiles?.nis ?? null,
          }))
        : (studentList.data ?? []);
    setBulkList(all.filter((s) => !presentIds.has(s.id)));
    setBulkSelected(new Set());
    setBulkStatus("hadir");
    setBulkMessage(null);
    setBulkOpen(true);
  }

  async function applyBulk() {
    if (bulkSelected.size === 0) {
      setBulkMessage("Pilih minimal satu siswa.");
      return;
    }
    setBulkBusy(true);
    setBulkMessage(null);
    const { data: userData } = await supabase.auth.getUser();
    const rows = [...bulkSelected].map((id) => ({
      session_id: sessionId,
      student_id: id,
      status: bulkStatus,
      method: "manual",
      marked_by: userData.user?.id,
      notes: "Ditandai massal oleh staf",
    }));
    const { error } = await supabase
      .from("attendance_records")
      .upsert(rows, {
        onConflict: "session_id,student_id",
        ignoreDuplicates: true,
      });
    setBulkBusy(false);
    if (error) {
      setBulkMessage(friendlyDbError(error.message));
      return;
    }
    setBulkOpen(false);
    setActionNotice({
      tone: "success",
      text: `${rows.length} kehadiran tersimpan (yang sudah ada dilewati).`,
    });
    records.reload();
  }

  async function prepareClose() {
    const row = session.data;
    if (!row || closing) return;
    setClosing(true);
    setCloseError(null);
    try {
      const { data: freshRecords, error: recError } = await supabase
        .from("attendance_records")
        .select("student_id")
        .eq("session_id", row.id);
      if (recError) throw new Error(recError.message);
      const freshPresent = new Set(
        (freshRecords ?? []).map((r) => r.student_id as string)
      );
      let missing = 0;
      let total = 0;
      let izinCount = 0;
      const classIds = sessionClassIdsOf(row);
      if (row.type === "mapel" && classIds.length > 0) {
        const { data: freshMembers, error: memError } = await supabase
          .from("class_members")
          .select("student_id")
          .in("class_id", classIds);
        if (memError) throw new Error(memError.message);
        total = freshMembers?.length ?? 0;
        const missingIds = (freshMembers ?? [])
          .map((m) => m.student_id as string)
          .filter((id) => !freshPresent.has(id));
        missing = missingIds.length;
        const leaveMap = await fetchApprovedLeaveMap(
          row.session_date,
          missingIds
        );
        izinCount = leaveMap.size;
      } else if (row.type === "gerbang") {
        const leaveMap = await fetchApprovedLeaveMap(row.session_date);
        izinCount = [...leaveMap.keys()].filter(
          (id) => !freshPresent.has(id)
        ).length;
      }
      setClosePlan({ missing, total, izinCount });
    } catch (e) {
      setCloseError(e instanceof Error ? e.message : String(e));
    } finally {
      setClosing(false);
    }
  }

  async function doClose() {
    const row = session.data;
    if (!row || closing) return;
    setClosing(true);
    setCloseError(null);
    try {
      // Data segar langsung dari server, bukan state yang mungkin basi.
      const { data: freshRecords, error: recError } = await supabase
        .from("attendance_records")
        .select("student_id")
        .eq("session_id", row.id);
      if (recError) throw new Error(recError.message);
      const freshPresent = new Set(
        (freshRecords ?? []).map((r) => r.student_id as string)
      );

      const { data: userData } = await supabase.auth.getUser();
      const baseRecord = (studentId: string) => ({
        session_id: row.id,
        student_id: studentId,
        method: "manual",
        marked_by: userData.user?.id,
      });

      const closeClassIds = sessionClassIdsOf(row);
      if (row.type === "mapel" && closeClassIds.length > 0) {
        const { data: freshMembers, error: memError } = await supabase
          .from("class_members")
          .select("student_id")
          .in("class_id", closeClassIds);
        if (memError) throw new Error(memError.message);
        const missingIds = (freshMembers ?? [])
          .map((m) => m.student_id as string)
          .filter((id) => !freshPresent.has(id));

        // Pengajuan izin/sakit yang disetujui dicatat sebagai izin,
        // sisanya baru menjadi Alfa.
        const leaveMap = await fetchApprovedLeaveMap(
          row.session_date,
          missingIds
        );
        const izinRows = missingIds
          .filter((id) => leaveMap.has(id))
          .map((id) => ({
            ...baseRecord(id),
            status: leaveMap.get(id) as string,
            notes: "Izin disetujui — dicatat otomatis saat sesi ditutup",
          }));
        if (izinRows.length > 0) {
          const { error: izinError } = await supabase
            .from("attendance_records")
            .insert(izinRows);
          if (izinError) {
            throw new Error(
              `Gagal mencatat izin: ${izinError.message}. Sesi TIDAK ditutup.`
            );
          }
        }

        const alfaRows = missingIds
          .filter((id) => !leaveMap.has(id))
          .map((id) => ({
            ...baseRecord(id),
            status: "alfa",
            notes: "Ditutup sesi tanpa absen",
          }));
        if (alfaRows.length > 0) {
          const { error: alfaError } = await supabase
            .from("attendance_records")
            .insert(alfaRows);
          if (alfaError) {
            throw new Error(
              `Gagal menandai Alfa: ${alfaError.message}. Sesi TIDAK ditutup.`
            );
          }
        }
      } else if (row.type === "gerbang") {
        // Catat izin siswa berizin hari ini yang belum punya catatan.
        const leaveMap = await fetchApprovedLeaveMap(row.session_date);
        const izinRows = [...leaveMap.entries()]
          .filter(([studentId]) => !freshPresent.has(studentId))
          .map(([studentId, type]) => ({
            ...baseRecord(studentId),
            status: type,
            notes: "Izin disetujui — dicatat otomatis saat sesi ditutup",
          }));
        if (izinRows.length > 0) {
          const { error: izinError } = await supabase
            .from("attendance_records")
            .insert(izinRows);
          if (izinError) {
            throw new Error(
              `Gagal mencatat izin: ${izinError.message}. Sesi TIDAK ditutup.`
            );
          }
        }
      }

      const { data: updated, error: updateError } = await supabase
        .from("attendance_sessions")
        .update({ is_active: false })
        .eq("id", row.id)
        .eq("is_active", true)
        .select("id");
      if (updateError) throw new Error(updateError.message);
      if (!updated || updated.length === 0) {
        throw new Error(
          "Sesi tidak tertutup (mungkin sudah ditutup dari tab lain). Memuat ulang..."
        );
      }
      setClosePlan(null);
    } catch (e) {
      setCloseError(e instanceof Error ? e.message : String(e));
    } finally {
      setClosing(false);
      session.reload();
      records.reload();
    }
  }

  // Total siswa aktif sebagai penyebut sesi gerbang (tidak punya kelas).
  useEffect(() => {
    if (session.data?.type !== "gerbang") return;
    let active = true;
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "siswa")
      .eq("is_active", true)
      .then(({ count }) => {
        if (active) setStudentTotal(count ?? 0);
      });
    return () => {
      active = false;
    };
  }, [session.data?.id, session.data?.type]);

  // Mode proyektor: latar dibuat inert dan Esc untuk keluar.
  useEffect(() => {
    if (!projector) return;
    const targets = ["app-sidebar", "app-mobile-header"]
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    targets.forEach((el) => {
      (el as HTMLElement & { inert?: boolean }).inert = true;
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setProjector(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      targets.forEach((el) => {
        (el as HTMLElement & { inert?: boolean }).inert = false;
      });
    };
  }, [projector]);

  if (session.loading) return <Spinner />;
  if (session.error || !session.data) {
    return <Notice tone="error">Sesi tidak ditemukan: {session.error}</Notice>;
  }

  const row = session.data;
  const total = members.data?.length ?? 0;
  // "Hadir" hanya status hadir/terlambat; Alfa/izin/sakit tidak dihitung hadir.
  const attendedIds = new Set(
    (records.data ?? [])
      .filter((r) => r.status === "hadir" || r.status === "terlambat")
      .map((r) => r.student_id)
  );
  const memberIds = new Set((members.data ?? []).map((m) => m.student_id));
  const attendedCount =
    total > 0
      ? [...attendedIds].filter((id) => memberIds.has(id)).length
      : attendedIds.size;
  const presentMemberCount =
    total > 0
      ? [...presentIds].filter((id) => memberIds.has(id)).length
      : presentIds.size;
  const belumAbsen =
    total > 0
      ? Math.max(total - presentMemberCount, 0)
      : studentTotal !== null
        ? Math.max(studentTotal - presentIds.size, 0)
        : 0;
  // Untuk sesi mapel, tandai manual hanya boleh untuk anggota kelas itu.
  const manualOptions =
    row.type === "mapel" && members.data
      ? members.data.map((m) => ({
          id: m.student_id,
          full_name: m.profiles?.full_name ?? "Siswa",
          nis: m.profiles?.nis ?? null,
        }))
      : (studentList.data ?? []);
  const filteredManualOptions = manualOptions.filter(
    (s) =>
      s.full_name.toLowerCase().includes(manualQuery.trim().toLowerCase()) ||
      (s.nis ?? "").toLowerCase().includes(manualQuery.trim().toLowerCase())
  );
  const rowWithSchedule = row as SessionWithSchedule;
  const scheduledStartMs = scheduledStartMsOf(rowWithSchedule);
  const sessionStarted = isSessionStarted(rowWithSchedule);
  const needsStart =
    row.is_active &&
    row.type === "mapel" &&
    !!row.schedule_id &&
    !sessionStarted;
  const canStart = clockMs > 0 && clockMs >= scheduledStartMs - 15 * 60_000;
  const windowEnded = clockMs > 0 && clockMs > Date.parse(row.ends_at);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/sesi"
            className="mb-1 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-primary"
          >
            <ArrowLeft size={16} /> Semua sesi
          </Link>
          <h1 className="text-xl font-extrabold sm:text-2xl">{row.label}</h1>
          <p className="mt-1 text-sm text-muted">
            {sessionClassIdsOf(row).length > 1
              ? `Gabungan ${sessionClassIdsOf(row).length} kelas • `
              : ""}
            {fmtDate(row.session_date)} • {fmtTime(row.starts_at)} -{" "}
            {fmtTime(row.ends_at)} •{" "}
            {!row.is_active ? (
              <span className="font-semibold text-muted">Sesi ditutup</span>
            ) : needsStart ? (
              <span className="font-semibold text-amber-700">
                Terjadwal • mulai {fmtTime(row.starts_at)}
              </span>
            ) : windowEnded ? (
              <span className="font-semibold text-muted">Jendela berakhir</span>
            ) : (
              <span className="font-semibold text-emerald-700">Berlangsung</span>
            )}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => {
              records.reload();
              setTick((t) => t + 1);
            }}
            className="flex items-center gap-2 rounded-xl border border-line bg-white px-4 py-2 text-sm font-semibold transition hover:bg-slate-50"
          >
            <RefreshCw size={15} /> Refresh
          </button>
          {row.type === "mapel" && row.is_active && sessionStarted && (
            <button
              onClick={() => void extendSession()}
              disabled={actionBusy}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-line bg-white px-4 py-2 text-sm font-semibold transition hover:bg-slate-50 disabled:opacity-60"
            >
              <Plus size={15} /> {actionBusy ? "Memproses..." : "+10 menit"}
            </button>
          )}
          {row.is_active && (
            <button
              onClick={() => void prepareClose()}
              disabled={closing}
              className="flex items-center gap-2 rounded-xl bg-alfa px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
            >
              <Square size={14} /> {closing ? "Menutup..." : "Tutup Sesi"}
            </button>
          )}
        </div>
      </div>

      {closeError && <Notice tone="error">{closeError}</Notice>}
      {actionNotice && (
        <Notice tone={actionNotice.tone}>{actionNotice.text}</Notice>
      )}
      {rotateError && row.is_active && (
        <Notice tone="error">
          QR gagal diperbarui: {rotateError}. Kode di layar mungkin sudah tidak
          berlaku — jangan tunjukkan ke siswa sebelum berganti.
        </Notice>
      )}

      <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
        <Card className="text-center">
          <h2 className="text-sm font-bold">QR Absensi</h2>
          {!row.is_active ? (
            <div className="py-10">
              <p className="font-bold text-muted">Sesi telah ditutup</p>
              <p className="mt-1 text-xs text-muted">
                QR tidak lagi ditampilkan. Buka sesi baru untuk absensi
                berikutnya.
              </p>
            </div>
          ) : needsStart ? (
            <div className="py-8">
              <p className="font-bold">Sesi belum dimulai</p>
              <p className="mx-auto mt-1 max-w-xs text-xs text-muted">
                Terjadwal pukul {fmtTime(row.starts_at)}. Tekan Mulai Sesi
                saat pelajaran benar-benar dimulai — jendela absen akan
                bergeser ke waktu aktual dengan durasi yang sama.
              </p>
              <button
                onClick={() => void startSession()}
                disabled={!canStart || actionBusy}
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-white transition hover:bg-primary-dark disabled:opacity-60"
              >
                <Play size={16} />{" "}
                {actionBusy
                  ? "Memulai..."
                  : canStart
                    ? "Mulai Sesi"
                    : "Belum waktunya mulai"}
              </button>
              {!canStart && (
                <p className="mt-2 text-xs text-muted">
                  Bisa dimulai pukul{" "}
                  {fmtTime(new Date(scheduledStartMs - 15 * 60_000).toISOString())}{" "}
                  (15 menit sebelum jadwal).
                </p>
              )}
              <button
                onClick={() => void takeoverSession()}
                disabled={actionBusy || !profile}
                className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-line bg-white px-5 py-2.5 text-sm font-semibold transition hover:bg-slate-50 disabled:opacity-60"
              >
                <ArrowLeftRight size={16} /> Ambil Alih Sesi
              </button>
              <p className="mt-2 text-xs text-muted">
                Guru pengganti? Ambil alih lalu tekan Mulai Sesi.
              </p>
            </div>
          ) : (
            <>
              <p className="mt-1 text-xs text-muted">
                Tampilkan di proyektor. Kode berganti otomatis tiap 30 detik.
              </p>
              <div className="mt-4 flex justify-center">
                <div className="rounded-2xl border border-line bg-white p-4">
                  {token ? (
                    <QRCode value={token} size={220} />
                  ) : (
                    <div className="flex h-[220px] w-[220px] items-center justify-center">
                      <Spinner className="py-0" />
                    </div>
                  )}
                </div>
              </div>
              <div className="mt-3 flex items-center justify-center gap-2 text-xs text-muted">
                <Clock4 size={13} /> Kode baru dalam {countdown} detik
              </div>
              {shortCode && (
                <p className="mt-1 text-xs text-muted">
                  Kode cadangan:{" "}
                  <span className="font-mono text-base font-extrabold tracking-[0.25em] text-ink">
                    {shortCode}
                  </span>
                </p>
              )}
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-1000"
                  style={{ width: `${(countdown / (TOKEN_ROTATE_MS / 1000)) * 100}%` }}
                />
              </div>
              <button
                onClick={() => setProjector(true)}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-sm font-bold text-white transition hover:bg-primary-dark"
              >
                <Maximize2 size={15} /> Mode Proyektor
              </button>
            </>
          )}
        </Card>

        <Card className="p-0">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="flex items-center gap-2 text-sm font-bold">
              <Users size={16} className="text-primary" /> Kehadiran
            </h2>
            <span className="text-xs font-semibold text-muted">
              {total > 0
                ? `${attendedCount}/${total} hadir`
                : studentTotal !== null
                  ? `${attendedCount}/${studentTotal} hadir`
                  : `${records.data?.length ?? 0} catatan`}
            </span>
          </div>

          {records.loading ? (
            <Spinner />
          ) : (records.data ?? []).length === 0 ? (
            <p className="p-5 text-sm text-muted">Belum ada yang absen.</p>
          ) : (
            <ul className="divide-y divide-line/60">
              {(records.data ?? []).map((r) => (
                <li key={r.id} className="flex items-center justify-between px-5 py-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                      {(r.profiles?.full_name ?? "?")
                        .split(" ")
                        .slice(0, 2)
                        .map((w) => w[0])
                        .join("")}
                    </div>
                    <div>
                      <p className="text-sm font-semibold">
                        {r.profiles?.full_name ?? "Siswa"}
                      </p>
                      <p className="text-xs text-muted">
                        {r.profiles?.nis ?? "-"} • {fmtTime(r.checked_at)}
                        {r.method === "manual" ? " • manual" : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <StatusBadge status={r.status} />
                    <button
                      onClick={() => {
                        setCorrecting(r);
                        setCorrectionStatus(r.status);
                        setCorrectionReason("");
                      }}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-1.5 text-muted transition hover:bg-slate-100 hover:text-primary"
                      aria-label={`Koreksi kehadiran ${r.profiles?.full_name ?? "siswa"}`}
                    >
                      <Pencil size={14} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {(total > 0 || studentTotal !== null) && (
            <div className="border-t border-line px-5 py-3 text-xs text-muted">
              <CheckCircle2 size={13} className="mr-1 inline text-emerald-600" />
              {belumAbsen} siswa belum tercatat
            </div>
          )}
        </Card>
      </div>

      <Card className="mt-5">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold">
            <UserPlus size={16} className="text-primary" /> Tandai Manual
          </h2>
          <button
            onClick={openBulk}
            disabled={!row.is_active}
            className="rounded-lg border border-line px-3 py-1.5 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
          >
            Tandai Massal (yang belum absen)
          </button>
        </div>
        <p className="mb-3 text-xs text-muted">
          Untuk siswa yang HP-nya mati, tidak dibawa, atau GPS bermasalah.
          {!row.is_active && " Sesi sudah ditutup — penandaan dinonaktifkan."}
        </p>
        {manualMessage && (
          <div className="mb-3">
            <Notice tone={manualMessage.tone}>{manualMessage.text}</Notice>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="manual-search" className="sr-only">
            Cari siswa
          </label>
          <input
            id="manual-search"
            ref={manualSearchRef}
            value={manualQuery}
            onChange={(e) => setManualQuery(e.target.value)}
            placeholder="Cari nama atau NIS..."
            disabled={!row.is_active}
            className="min-w-[200px] flex-1 rounded-xl border border-line px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-50"
          />
          <label htmlFor="manual-siswa" className="sr-only">
            Pilih siswa
          </label>
          <select
            id="manual-siswa"
            value={manualStudent}
            onChange={(e) => setManualStudent(e.target.value)}
            disabled={!row.is_active}
            className="min-w-[220px] flex-1 rounded-xl border border-line px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-50"
          >
            <option value="">- Pilih siswa -</option>
            {filteredManualOptions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name}
                {s.nis ? ` (${s.nis})` : ""}
              </option>
            ))}
          </select>
          <select
            value={manualStatus}
            onChange={(e) => setManualStatus(e.target.value)}
            className="rounded-xl border border-line px-3 py-2 text-sm outline-none focus:border-primary"
          >
            <option value="hadir">Hadir</option>
            <option value="terlambat">Terlambat</option>
            <option value="izin">Izin</option>
            <option value="sakit">Sakit</option>
            <option value="alfa">Alfa</option>
          </select>
          <button
            onClick={markManual}
            disabled={manualBusy || !row.is_active || !manualStudent}
            className="min-h-[44px] rounded-xl bg-primary px-4 py-2 text-sm font-bold text-white transition hover:bg-primary-dark disabled:opacity-60"
          >
            {manualBusy ? "Menyimpan..." : "Simpan"}
          </button>
        </div>
      </Card>

      <Modal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Tandai Massal"
      >
        <div className="space-y-4">
          <p className="text-sm text-muted">
            {bulkList.length} siswa belum punya catatan di sesi ini. Centang
            yang ingin ditandai sekaligus.
          </p>
          {bulkMessage && <Notice tone="error">{bulkMessage}</Notice>}
          <div className="max-h-64 overflow-y-auto rounded-xl border border-line">
            {bulkList.length === 0 ? (
              <p className="p-4 text-sm text-muted">Semua sudah tercatat. 🎉</p>
            ) : (
              bulkList.map((s) => (
                <label
                  key={s.id}
                  className="flex min-h-[44px] cursor-pointer items-center gap-3 border-b border-line/60 px-3 py-2 text-sm last:border-0 hover:bg-slate-50"
                >
                  <input
                    type="checkbox"
                    checked={bulkSelected.has(s.id)}
                    onChange={(e) => {
                      const next = new Set(bulkSelected);
                      if (e.target.checked) next.add(s.id);
                      else next.delete(s.id);
                      setBulkSelected(next);
                    }}
                    className="h-4 w-4"
                  />
                  <span className="flex-1">{s.full_name}</span>
                  <span className="text-xs text-muted">{s.nis ?? ""}</span>
                </label>
              ))
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() =>
                setBulkSelected(
                  bulkSelected.size === bulkList.length
                    ? new Set()
                    : new Set(bulkList.map((s) => s.id))
                )
              }
              className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold hover:bg-slate-50"
            >
              {bulkSelected.size === bulkList.length ? "Batal pilih semua" : "Pilih semua"}
            </button>
            <span className="text-xs text-muted">
              {bulkSelected.size} dipilih
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="bulk-status" className="text-sm font-semibold">
              Status
            </label>
            <select
              id="bulk-status"
              value={bulkStatus}
              onChange={(e) => setBulkStatus(e.target.value)}
              className="rounded-xl border border-line px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
            >
              <option value="hadir">Hadir</option>
              <option value="terlambat">Terlambat</option>
              <option value="izin">Izin</option>
              <option value="sakit">Sakit</option>
              <option value="alfa">Alfa</option>
            </select>
            <button
              onClick={() => void applyBulk()}
              disabled={bulkBusy || bulkSelected.size === 0}
              className="ml-auto rounded-xl bg-primary px-4 py-2 text-sm font-bold text-white transition hover:bg-primary-dark disabled:opacity-60"
            >
              {bulkBusy ? "Menyimpan..." : `Tandai ${bulkSelected.size} siswa`}
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={!!correcting}
        onClose={() => setCorrecting(null)}
        title="Koreksi Kehadiran"
      >
        <div className="space-y-4">
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
            {correcting?.profiles?.full_name ?? "Siswa"} • status saat ini{" "}
            <StatusBadge status={correcting?.status ?? "-"} />
          </p>
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold">
              Status Baru
            </span>
            <select
              value={correctionStatus}
              onChange={(e) => setCorrectionStatus(e.target.value)}
              className="w-full rounded-xl border border-line px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
            >
              <option value="hadir">Hadir</option>
              <option value="terlambat">Terlambat</option>
              <option value="izin">Izin</option>
              <option value="sakit">Sakit</option>
              <option value="alfa">Alfa</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold">
              Alasan Koreksi *
            </span>
            <textarea
              rows={3}
              value={correctionReason}
              onChange={(e) => setCorrectionReason(e.target.value)}
              placeholder="Contoh: salah scan, seharusnya izin dari wali kelas"
              className="w-full rounded-xl border border-line px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/20"
            />
          </label>
          <button
            onClick={() => void correctRecord()}
            disabled={correctionBusy}
            className="w-full rounded-xl bg-primary py-2.5 text-sm font-bold text-white transition hover:bg-primary-dark disabled:opacity-60"
          >
            {correctionBusy ? "Menyimpan..." : "Simpan Koreksi"}
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!closePlan}
        onClose={() => setClosePlan(null)}
        onConfirm={() => void doClose()}
        busy={closing}
        title="Tutup sesi?"
        description={
          row.type === "mapel" ? (
            <>
              <strong className="text-ink">
                {closePlan?.missing} dari {closePlan?.total} siswa
              </strong>{" "}
              yang belum tercatat akan ditandai{" "}
              <strong className="text-ink">Alfa</strong>
              {closePlan && closePlan.izinCount > 0
                ? `, kecuali ${closePlan.izinCount} siswa dengan izin/sakit disetujui (dicatat sebagai izin)`
                : ""}
              . Tindakan ini menutup sesi untuk selamanya.
            </>
          ) : (
            <>
              Sesi gerbang ditutup
              {closePlan && closePlan.izinCount > 0
                ? `; ${closePlan.izinCount} siswa berizin hari ini yang belum absen akan dicatat sebagai izin`
                : ""}
              . Siswa lain yang belum scan tidak ditandai Alfa.
            </>
          )
        }
        confirmLabel="Ya, tutup sesi"
        danger
      />

      {projector && row.is_active && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-white p-8">
          <button
            onClick={() => setProjector(false)}
            className="absolute right-6 top-6 rounded-xl border border-line p-2 text-muted hover:bg-slate-50"
            aria-label="Keluar mode proyektor"
          >
            <Minimize2 size={20} />
          </button>
          <div>
            <h2 className="text-center text-2xl font-extrabold">{row.label}</h2>
            <p className="mt-1 text-center text-sm text-muted">
              Scan QR dengan aplikasi Absensi Sekolah
            </p>
          </div>
          <div className="rounded-3xl border-4 border-primary/20 bg-white p-8">
            {token ? <QRCode value={token} size={360} /> : <Spinner className="py-0" />}
          </div>
          <div className="flex items-center gap-2 text-sm text-muted">
            <Clock4 size={15} /> Kode berganti dalam {countdown} detik • Tekan
            Esc untuk keluar
          </div>
        </div>
      )}
    </div>
  );
}
