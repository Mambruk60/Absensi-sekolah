"use client";

import {
  BarChart3,
  BookOpen,
  CalendarCheck2,
  CalendarDays,
  CalendarRange,
  FileCheck2,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  School,
  Settings,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useAuth } from "@/lib/auth";
import { roleLabel } from "@/lib/format";
import { supabase } from "@/lib/supabase";

const NAV_GROUPS = [
  {
    label: "Harian",
    items: [
      { href: "/", label: "Dashboard", icon: LayoutDashboard },
      { href: "/sesi", label: "Sesi Absensi", icon: QrCode },
      { href: "/izin", label: "Izin & Sakit", icon: FileCheck2 },
    ],
  },
  {
    label: "Data Sekolah",
    items: [
      { href: "/siswa", label: "Siswa", icon: Users },
      { href: "/guru", label: "Guru", icon: GraduationCap },
      { href: "/kelas", label: "Kelas", icon: School },
      { href: "/mapel", label: "Mata Pelajaran", icon: BookOpen },
      { href: "/jadwal", label: "Jadwal", icon: CalendarDays },
      { href: "/semester", label: "Semester", icon: CalendarRange },
    ],
  },
  {
    label: "Laporan & Sistem",
    items: [
      { href: "/laporan", label: "Laporan", icon: BarChart3 },
      { href: "/pengaturan", label: "Pengaturan", icon: Settings },
    ],
  },
];

function Brand({
  onClose,
  subtitle = "Panel Manajemen",
}: {
  onClose?: () => void;
  subtitle?: string;
}) {
  return (
    <div className="flex items-center justify-between px-5 py-5">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-primary-dark text-white">
          <CalendarCheck2 size={20} />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-extrabold leading-tight">
            Absensi Sekolah
          </p>
          <p className="truncate text-[11px] text-muted">{subtitle}</p>
        </div>
      </div>
      {onClose && (
        <button
          onClick={onClose}
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-1 hover:bg-slate-100"
          aria-label="Tutup menu"
        >
          <X size={18} />
        </button>
      )}
    </div>
  );
}

export function Sidebar({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { profile, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [schoolName, setSchoolName] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    supabase
      .from("schools")
      .select("name")
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (active && data?.name) setSchoolName(data.name as string);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  async function handleSignOut() {
    setSignOutError(null);
    const error = await signOut();
    if (error) {
      setSignOutError(`Gagal keluar: ${error}. Coba lagi.`);
      return;
    }
    router.replace("/login");
  }

  const nav = (
    <nav className="flex flex-1 flex-col gap-4 overflow-y-auto px-3 pb-4">
      {NAV_GROUPS.map((group) => (
        <div key={group.label}>
          <p className="px-3 pb-1.5 text-[11px] font-bold uppercase tracking-wide text-muted">
            {group.label}
          </p>
          <div className="flex flex-col gap-1">
            {group.items.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  isActive(href)
                    ? "bg-primary text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Icon size={18} />
                {label}
              </Link>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );

  const identity = (
    <div className="border-t border-line p-4">
      <p className="truncate text-sm font-semibold">
        {profile?.full_name ?? "..."}
      </p>
      <p className="text-xs text-muted">
        {profile ? roleLabel[profile.role] : "\u00a0"}
      </p>
      {signOutError && (
        <p role="alert" className="mt-2 text-xs font-semibold text-red-700">
          {signOutError}
        </p>
      )}
      <button
        onClick={handleSignOut}
        className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-line px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
      >
        <LogOut size={16} /> Keluar
      </button>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <aside
        id="app-sidebar"
        className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-line bg-white lg:flex"
      >
        <Brand subtitle={schoolName ?? undefined} />
        {nav}
        {identity}
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-slate-900/40"
            onClick={() => setOpen(false)}
          />
          <aside
            id="mobile-nav"
            role="dialog"
            aria-modal="true"
            aria-label="Menu navigasi"
            className="absolute inset-y-0 left-0 flex w-72 flex-col bg-white shadow-xl"
          >
            <Brand onClose={() => setOpen(false)} subtitle={schoolName ?? undefined} />
            {nav}
            {identity}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header
          id="app-mobile-header"
          className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-white px-4 py-3 lg:hidden"
        >
          <button
            onClick={() => setOpen(true)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-1.5 hover:bg-slate-100"
            aria-label="Buka menu"
          >
            <Menu size={20} />
          </button>
          <span className="font-bold">Absensi Sekolah</span>
        </header>
        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
