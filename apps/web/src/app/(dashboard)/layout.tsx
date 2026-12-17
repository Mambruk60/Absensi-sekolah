"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { SetupNotice } from "@/components/setup-notice";
import { Sidebar } from "@/components/sidebar";
import { useAuth } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { session, loading, profile } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !session) router.replace("/login");
  }, [loading, session, router]);

  if (!isSupabaseConfigured) return <SetupNotice />;

  if (loading || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-primary" />
      </div>
    );
  }

  if (profile?.role === "siswa") {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center">
        <div>
          <p className="text-lg font-bold">Panel ini untuk admin & guru</p>
          <p className="mt-1 text-sm text-muted">
            Siswa menggunakan aplikasi Android untuk absen.
          </p>
        </div>
      </div>
    );
  }

  return <Sidebar>{children}</Sidebar>;
}
