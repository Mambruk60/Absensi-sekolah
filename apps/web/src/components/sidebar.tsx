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
import { useState } from "react";

import { useAuth } from "@/lib/auth";
import { roleLabel } from "@/lib/format";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/siswa", label: "Siswa", icon: Users },
  { href: "/guru", label: "Guru", icon: GraduationCap },
  { href: "/kelas", label: "Kelas", icon: School },
  { href: "/mapel", label: "Mata Pelajaran", icon: BookOpen },
  { href: "/jadwal", label: "Jadwal", icon: CalendarDays },
  { href: "/semester", label: "Semester", icon: CalendarRange },
  { href: "/sesi", label: "Sesi Absensi", icon: QrCode },
  { href: "/izin", label: "Izin & Sakit", icon: FileCheck2 },
  { href: "/laporan", label: "Laporan", icon: BarChart3 },
  { href: "/pengaturan", label: "Pengaturan", icon: Settings },
];

function Brand({ onClose }: { onClose?: () => void }) {
  return (
    <div className="flex items-center justify-between px-5 py-5">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-primary-dark text-white">
          <CalendarCheck2 size={20} />
        </div>
        <div>
          <p className="text-sm font-extrabold leading-tight">Absensi Sekolah</p>
          <p className="text-[11px] text-muted">Panel Manajemen</p>
        </div>
      </div>
      {onClose && (
        <button
          onClick={onClose}
          className="rounded-lg p-1 hover:bg-slate-100"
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

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  async function handleSignOut() {
    const error = await signOut();
    if (error) {
      window.alert(`Gagal keluar: ${error}. Coba lagi.`);
      return;
    }
    router.replace("/login");
  }

  const nav = (
    <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 pb-4">
      {NAV.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          onClick={() => setOpen(false)}
          className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
            isActive(href)
              ? "bg-primary text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Icon size={18} />
          {label}
        </Link>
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
      <button
        onClick={handleSignOut}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-line px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
      >
        <LogOut size={16} /> Keluar
      </button>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-line bg-white lg:flex">
        <Brand />
        {nav}
        {identity}
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-slate-900/40"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 flex w-72 flex-col bg-white shadow-xl">
            <Brand onClose={() => setOpen(false)} />
            {nav}
            {identity}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-white px-4 py-3 lg:hidden">
          <button
            onClick={() => setOpen(true)}
            className="rounded-lg p-1.5 hover:bg-slate-100"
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
