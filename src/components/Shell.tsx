"use client";

import { createContext, useContext, type ReactNode } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/client/api";
import type { SessionUser } from "@/lib/types";
import { Sidebar } from "./Sidebar";

const UserContext = createContext<SessionUser | null>(null);
export function useUser(): SessionUser {
  const u = useContext(UserContext);
  if (!u) throw new Error("useUser used outside Shell");
  return u;
}

export function Shell({ children }: { children: ReactNode }) {
  const { data, error } = useSWR<{ user: SessionUser }>("/api/auth/me", fetcher, { revalidateOnFocus: false });

  if (error) {
    return (
      <div className="boot">
        <div className="boot-card">
          <strong>Cannot load your account</strong>
          <span className="muted">{error.message}</span>
          <button className="btn" onClick={() => window.location.reload()}>Try again</button>
        </div>
      </div>
    );
  }
  if (!data) return <div className="boot">Loading…</div>;

  return (
    <UserContext.Provider value={data.user}>
      <div className="app">
        <Sidebar user={data.user} />
        <main className="main">{children}</main>
      </div>
    </UserContext.Provider>
  );
}
