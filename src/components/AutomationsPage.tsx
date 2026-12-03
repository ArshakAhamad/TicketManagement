"use client";

import { useState } from "react";
import useSWR, { mutate } from "swr";
import { RoleGuard } from "./AdminGuard";
import { useToast } from "./Toast";
import { api, errorMessage, fetcher } from "@/lib/client/api";
import { useAssignable, useCategories } from "@/lib/client/lookups";
import type { AutomationRule } from "@/lib/types";

const EXPLAIN: Record<string, string> = {};

export function AutomationsPage() {
  return (
    <RoleGuard roles={["admin"]}>
      <Inner />
    </RoleGuard>
  );
}

function Inner() {
  const toast = useToast();
  const { data } = useSWR<{ rules: AutomationRule[] }>("/api/automations", fetcher);
  const { data: cat } = useSWR<{ categories: { id: number; name: string; defaultAssigneeId: number | null }[] }>("/api/categories", fetcher);
  const people = useAssignable(true);
  useCategories();
  const [name, setName] = useState("");

  async function toggle(rule: AutomationRule) {
    try {
      await api("/api/automations", { method: "PATCH", json: { code: rule.code, isEnabled: !rule.isEnabled } });
      await mutate("/api/automations");
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }
  async function setOwner(id: number, value: string) {
    try {
      await api(`/api/categories/${id}`, { method: "PATCH", json: { defaultAssigneeId: value ? Number(value) : null } });
      await mutate("/api/categories");
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }
  async function addCategory(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/api/categories", { method: "POST", json: { name } });
      setName("");
      await mutate("/api/categories");
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Automations</h1>
          <p className="page-sub">Three built-in rules. Turn each on or off.</p>
        </div>
      </div>

      <section className="panel">
        {(data?.rules ?? []).map((r) => (
          <div className="rule" key={r.code}>
            <span className="grow">{r.name}{EXPLAIN[r.code] ? <span className="muted"> · {EXPLAIN[r.code]}</span> : null}</span>
            <label className="switch">
              <input type="checkbox" checked={r.isEnabled} onChange={() => toggle(r)} aria-label={r.name} />
              <span className={r.isEnabled ? "rule-state" : "rule-state off"}>{r.isEnabled ? "On" : "Off"}</span>
            </label>
          </div>
        ))}
      </section>

      <section className="panel">
        <h2>Who owns each category</h2>
        <p className="muted">When a new ticket has a category and no assignee, it goes to the owner below.</p>
        <div className="data-wrap">
          <table className="data-table">
            <thead><tr><th>Category</th><th>Owner</th></tr></thead>
            <tbody>
              {(cat?.categories ?? []).map((c) => (
                <tr key={c.id}>
                  <td>{c.name}</td>
                  <td>
                    <select className="select" aria-label={`Owner of ${c.name}`} value={c.defaultAssigneeId ?? ""} onChange={(e) => setOwner(c.id, e.target.value)}>
                      <option value="">Nobody</option>
                      {people.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <form className="add-row" onSubmit={addCategory}>
          <input className="input" placeholder="New category name" aria-label="New category name" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn" disabled={!name.trim()}>Add category</button>
        </form>
      </section>
    </>
  );
}
