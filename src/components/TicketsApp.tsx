"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import useSWR from "swr";
import { Board } from "./Board";
import { Icon } from "./Icon";
import { NewTicketDialog } from "./NewTicketDialog";
import { useUser } from "./Shell";
import { TicketDrawer } from "./TicketDrawer";
import { TicketTable } from "./TicketTable";
import { useToast } from "./Toast";
import { patchTicket } from "./ticketActions";
import { errorMessage, fetcher } from "@/lib/client/api";
import { useAssignable, useCategories } from "@/lib/client/lookups";
import { PRIORITIES, STATUSES, isStaff, type Status, type TicketSummary } from "@/lib/types";

const FILTER_KEYS = ["q", "category", "priority", "status", "assignee", "createdBy"] as const;

export function TicketsApp() {
  const user = useUser();
  const staff = isStaff(user);
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const toast = useToast();
  const categories = useCategories();
  const people = useAssignable(staff);

  const view = sp.get("view") === "board" ? "board" : "table";
  const ticketParam = Number(sp.get("ticket"));
  const selectedId = Number.isInteger(ticketParam) && ticketParam > 0 ? ticketParam : null;

  const setParams = useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(changes)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [sp, router, pathname],
  );

  // Search box: type freely, update the URL shortly after.
  const urlQ = sp.get("q") ?? "";
  const [q, setQ] = useState(urlQ);
  useEffect(() => setQ(urlQ), [urlQ]);
  useEffect(() => {
    if (q === urlQ) return;
    const id = setTimeout(() => setParams({ q: q.trim() || null }), 300);
    return () => clearTimeout(id);
  }, [q, urlQ, setParams]);

  const apiQuery = useMemo(() => {
    const p = new URLSearchParams();
    for (const k of FILTER_KEYS) {
      const v = sp.get(k);
      if (v) p.set(k, v);
    }
    return p.toString();
  }, [sp]);

  const { data, error, isLoading } = useSWR<{ tickets: TicketSummary[] }>(`/api/tickets${apiQuery ? `?${apiQuery}` : ""}`, fetcher, { refreshInterval: 30000, keepPreviousData: true });

  // Board drops show the new column at once; the server confirms a moment later.
  const [pending, setPending] = useState<Record<number, Status>>({});
  const tickets = useMemo(() => (data?.tickets ?? []).map((t) => (pending[t.id] ? { ...t, status: pending[t.id] } : t)), [data, pending]);

  async function move(id: number, status: Status) {
    setPending((p) => ({ ...p, [id]: status }));
    try {
      await patchTicket(id, { status });
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setPending((p) => {
        const { [id]: _drop, ...rest } = p;
        return rest;
      });
    }
  }

  const [creating, setCreating] = useState(false);
  const open = (id: number | null) => setParams({ ticket: id ? String(id) : null });
  const hasFilter = FILTER_KEYS.some((k) => sp.get(k));

  const title = sp.get("assignee") === "me" ? "Assigned to me" : sp.get("createdBy") === "me" ? "Created by me" : sp.get("status") === "Done" ? "Closed tickets" : staff ? "All tickets" : "My tickets";

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">{title}</h1>
          <p className="page-sub">{isLoading ? "Loading…" : `${tickets.length} ${tickets.length === 1 ? "ticket" : "tickets"}`}</p>
        </div>
        <button className="btn btn-primary" onClick={() => setCreating(true)}><Icon name="plus" /> New ticket</button>
      </div>

      <div className="toolbar">
        <div className="row-wrap">
          <div className="seg" role="group" aria-label="View">
            <button className={view === "board" ? "seg-btn active" : "seg-btn"} aria-pressed={view === "board"} onClick={() => setParams({ view: "board" })}><Icon name="board" size={15} /> Board</button>
            <button className={view === "table" ? "seg-btn active" : "seg-btn"} aria-pressed={view === "table"} onClick={() => setParams({ view: null })}><Icon name="list" size={15} /> Table</button>
          </div>
          <div className="search">
            <span className="search-icon"><Icon name="search" size={15} /></span>
            <input className="input" type="search" placeholder="Search tickets" aria-label="Search tickets" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        <div className="filters">
          <select className="select" aria-label="Category" value={sp.get("category") ?? ""} onChange={(e) => setParams({ category: e.target.value || null })}>
            <option value="">All categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className="select" aria-label="Priority" value={sp.get("priority") ?? ""} onChange={(e) => setParams({ priority: e.target.value || null })}>
            <option value="">All priorities</option>
            {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
          </select>
          <select className="select" aria-label="Status" value={sp.get("status") ?? ""} onChange={(e) => setParams({ status: e.target.value || null })}>
            <option value="">All statuses</option>
            {STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
          {staff && (
            <select className="select" aria-label="Assignee" value={sp.get("assignee") ?? ""} onChange={(e) => setParams({ assignee: e.target.value || null })}>
              <option value="">Everyone</option>
              <option value="me">Me</option>
              <option value="none">Unassigned</option>
              {people.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          )}
          {hasFilter && <button className="btn btn-sm btn-ghost" onClick={() => { setQ(""); setParams({ q: null, category: null, priority: null, status: null, assignee: null, createdBy: null }); }}>Clear filters</button>}
        </div>
      </div>

      <div className="content-row">
        <div className="content-main">
          {error && !data ? (
            <div className="empty"><p className="form-error">{error.message}</p></div>
          ) : tickets.length === 0 && !isLoading ? (
            <div className="empty">{hasFilter ? "No tickets match these filters." : "No tickets yet. Create the first one."}</div>
          ) : view === "board" ? (
            <Board tickets={tickets} selectedId={selectedId} canMove={staff} onOpen={open} onMove={move} />
          ) : (
            <TicketTable tickets={tickets} selectedId={selectedId} canEdit={staff} onOpen={open} />
          )}
        </div>
        {selectedId && <TicketDrawer key={selectedId} id={selectedId} onClose={() => open(null)} onOpen={open} />}
      </div>

      <NewTicketDialog open={creating} staff={staff} onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); open(id); }} />
    </>
  );
}
