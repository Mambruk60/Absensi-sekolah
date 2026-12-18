"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { SetupNotice } from "@/components/setup-notice";
import { Sidebar } from "@/components/sidebar";
import { useAuth } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { session, loading, profile, profileLoading, profileError, signOut } =
    useAuth();
  const router = useRouter();
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (!loading && !session) router.replace("/login");
  }, [loading, session, router]);

  async function handleSignOut() {
    setSigningOut(true);
    setSignOutError(null);
    const error = await signOut();
    if (error) {
      setSignOutError(`Gagal keluar: ${error}. Coba lagi.`);
      setSigningOut(false);
      return;
    }
    router.replace("/login");
  }

  const signOutButton = (
    <button
      onClick={handleSignOut}
      disabled={signingOut}
      className="mt-5 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary-dark disabled:opacity-60"
    >
      <LogOut size={15} /> {signingOut ? "Keluar..." : "Keluar"}
    </button>
  );

  if (!isSupabaseConfigured) return <SetupNotice />;

  if (loading || profileLoading || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-primary" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center">
        <div>
          <p className="text-lg font-bold">Profil tidak ditemukan</p>
          <p className="mt-1 max-w-sm text-sm text-muted">
            Akunmu belum terhubung ke data sekolah. Hubungi admin sekolah.
          </p>
          {profileError && (
            <p className="mx-auto mt-3 max-w-sm rounded-xl border border-alfa/20 bg-alfa/5 px-3 py-2 text-xs text-alfa">
              {profileError}
            </p>
          )}
          {signOutError && (
            <p className="mx-auto mt-3 max-w-sm text-xs font-semibold text-alfa">
              {signOutError}
            </p>
          )}
          {signOutButton}
        </div>
      </div>
    );
  }

  if (profile.role === "siswa") {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center">
        <div>
          <p className="text-lg font-bold">Panel ini untuk admin & guru</p>
          <p className="mt-1 text-sm text-muted">
            Siswa menggunakan aplikasi Android untuk absen.
          </p>
          {signOutError && (
            <p className="mx-auto mt-3 max-w-sm text-xs font-semibold text-alfa">
              {signOutError}
            </p>
          )}
          {signOutButton}
        </div>
      </div>
    );
  }

  return <Sidebar>{children}</Sidebar>;
}
