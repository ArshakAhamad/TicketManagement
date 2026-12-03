"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { RoleGuard } from "./AdminGuard";
import { fetcher } from "@/lib/client/api";
import { fmtDuration } from "@/lib/format";
import type { TimeReport } from "@/lib/types";

const iso = (d: Date) => d.toISOString().slice(0, 10);

export function ReportsPage() {
  return (
    <RoleGuard roles={["admin", "agent"]}>
      <Inner />
    </RoleGuard>
  );
}

function Inner() {
  const [to, setTo] = useState(() => iso(new Date()));
  const [from, setFrom] = useState(() => iso(new Date(Date.now() - 29 * 86400000)));
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to;
  const { data, error } = useSWR<{ report: TimeReport }>(valid ? `/api/reports/time?from=${from}&to=${to}` : null, fetcher, { keepPreviousData: true });
  const r = data?.report;
  const maxPerson = Math.max(1, ...(r?.byPerson.map((p) => p.seconds) ?? [1]));

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Time reports</h1>
          <p className="page-sub">Where the time went, for the dates you pick.</p>
        </div>
        <div className="row-wrap">
          <label className="field"><span className="field-label">From</span><input className="input input-sm" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="field"><span className="field-label">To</span><input className="input input-sm" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
      </div>
      {!valid && <p className="form-error">Pick a start date that is on or before the end date.</p>}
      {error && <p className="form-error">{error.message}</p>}

      {r && (
        <>
          <div className="grid-2">
            <section className="panel">
              <h2>Time logged by person</h2>
              {r.byPerson.length === 0 ? <p className="muted">No time logged in this period.</p> : (
                <table className="data-table">
                  <thead><tr><th>Person</th><th>Share</th><th className="num">Logged</th></tr></thead>
                  <tbody>
                    {r.byPerson.map((p) => (
                      <tr key={p.userId}>
                        <td>{p.name}</td>
                        <td><span className="bar-cell"><span className="bar-track"><span className="bar-fill" style={{ width: `${(p.seconds / maxPerson) * 100}%`, background: "var(--accent)" }} /></span></span></td>
                        <td className="num">{fmtDuration(p.seconds)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
            <section className="panel">
              <h2>By category</h2>
              {r.byCategory.length === 0 ? <p className="muted">Nothing to show.</p> : (
                <table className="data-table">
                  <thead><tr><th>Category</th><th className="num">Closed</th><th className="num">Avg to close</th><th className="num">Logged</th></tr></thead>
                  <tbody>
                    {r.byCategory.map((c) => (
                      <tr key={c.category}>
                        <td>{c.category}</td>
                        <td className="num">{c.ticketsClosed}</td>
                        <td className="num">{c.avgCloseSeconds === null ? "—" : fmtDuration(c.avgCloseSeconds)}</td>
                        <td className="num">{fmtDuration(c.loggedSeconds)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>
          <section className="panel">
            <h2>Tickets with the most time</h2>
            {r.topTickets.length === 0 ? <p className="muted">No time logged in this period.</p> : (
              <table className="data-table">
                <thead><tr><th>Ticket</th><th>Title</th><th className="num">Logged</th></tr></thead>
                <tbody>
                  {r.topTickets.map((t) => (
                    <tr key={t.id}>
                      <td><Link href={`/?ticket=${t.id}`}>{t.code}</Link></td>
                      <td>{t.title}</td>
                      <td className="num">{fmtDuration(t.seconds)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </>
  );
}
