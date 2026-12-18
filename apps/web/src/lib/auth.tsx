"use client";

import type { Session } from "@supabase/supabase-js";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { isSupabaseConfigured, supabase } from "./supabase";
import type { Profile } from "./types";

interface AuthState {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  profileLoading: boolean;
  profileError: string | null;
  /** Mengembalikan pesan error bila gagal, null bila berhasil keluar. */
  signOut: () => Promise<string | null>;
}

const AuthContext = createContext<AuthState>({
  session: null,
  profile: null,
  loading: true,
  profileLoading: true,
  profileError: null,
  signOut: async () => null,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [profileLoading, setProfileLoading] = useState(isSupabaseConfigured);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setLoading(false);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user?.id;

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (!active) return;
      if (!userId) {
        setProfile(null);
        setProfileError(null);
        setProfileLoading(false);
        return;
      }
      // Bersihkan profil user sebelumnya agar tidak bocor ke akun berikutnya.
      setProfile(null);
      setProfileError(null);
      setProfileLoading(true);
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .single();
      if (!active) return;
      if (error) {
        setProfile(null);
        setProfileError(error.message);
      } else {
        setProfile((data as Profile) ?? null);
      }
      setProfileLoading(false);
    };
    void run();
    return () => {
      active = false;
    };
  }, [userId]);

  const value = useMemo<AuthState>(
    () => ({
      session,
      profile,
      loading,
      profileLoading,
      profileError,
      signOut: async () => {
        const { error } = await supabase.auth.signOut();
        if (!error) return null;
        const { error: localError } = await supabase.auth.signOut({
          scope: "local",
        });
        return localError?.message ?? error.message;
      },
    }),
    [session, profile, loading, profileLoading, profileError]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
