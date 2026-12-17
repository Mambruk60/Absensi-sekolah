"use client";

import { Database } from "lucide-react";

import { Card } from "./ui";

/** Ditampilkan saat NEXT_PUBLIC_SUPABASE_* belum diisi. */
export function SetupNotice() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <Card className="max-w-xl">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Database size={22} />
        </div>
        <h1 className="text-lg font-extrabold">Supabase belum dikonfigurasi</h1>
        <p className="mt-1 text-sm text-muted">
          Isi environment variable berikut di{" "}
          <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
            apps/web/.env.local
          </code>{" "}
          lalu restart server:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-xl bg-slate-900 p-4 text-xs text-slate-100">
          {`NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>`}
        </pre>
        <p className="mt-3 text-xs text-muted">
          Jalankan juga migrasi SQL di folder{" "}
          <code className="rounded bg-slate-100 px-1.5 py-0.5">supabase/migrations</code>{" "}
          pada project Supabase-mu.
        </p>
      </Card>
    </div>
  );
}
