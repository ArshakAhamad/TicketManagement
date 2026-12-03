"use client";

import { useState } from "react";
import useSWR, { mutate } from "swr";
import { RoleGuard } from "./AdminGuard";
import { useUser } from "./Shell";
import { useToast } from "./Toast";
import { api, errorMessage, fetcher } from "@/lib/client/api";
import { ROLES, type Role, type UserFull } from "@/lib/types";

export function UsersPage() {
  return (
    <RoleGuard roles={["admin"]}>
      <Inner />
    </RoleGuard>
  );
}

function Inner() {
  const me = useUser();
  const toast = useToast();
  const { data } = useSWR<{ users: UserFull[] }>("/api/users", fetcher);
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "agent" as Role });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function patch(id: number, body: Record<string, unknown>) {
    try {
      await api(`/api/users/${id}`, { method: "PATCH", json: body });
      await mutate("/api/users");
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/users", { method: "POST", json: form });
      setForm({ name: "", email: "", password: "", role: "agent" });
      await mutate("/api/users");
      toast("User added.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Users and roles</h1>
          <p className="page-sub">Admins manage everything. Agents work on tickets. Requesters only raise and follow their own.</p>
        </div>
      </div>

      <section className="panel">
        <h2>Add a user</h2>
        <form onSubmit={add} className="form-grid">
          <label className="field"><span className="field-label">Name</span><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
          <label className="field"><span className="field-label">Email</span><input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></label>
          <label className="field"><span className="field-label">Temporary password (8+ characters)</span><input className="input" type="text" autoComplete="off" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={8} /></label>
          <label className="field">
            <span className="field-label">Role</span>
            <select className="select" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
              {ROLES.map((r) => <option key={r}>{r}</option>)}
            </select>
          </label>
          {error && <p className="form-error span-2" role="alert">{error}</p>}
          <div className="span-2"><button className="btn btn-primary" disabled={busy}>{busy ? "Adding…" : "Add user"}</button></div>
        </form>
      </section>

      <section className="panel">
        <h2>Everyone</h2>
        <div className="data-wrap">
          <table className="data-table">
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Active</th><th>New password</th></tr></thead>
            <tbody>
              {(data?.users ?? []).map((u) => (
                <tr key={u.id}>
                  <td><span className="row"><span className="avatar">{u.initials}</span>{u.name}{u.id === me.id && <span className="muted">(you)</span>}</span></td>
                  <td className="muted">{u.email}</td>
                  <td>
                    <select className="select" aria-label={`Role for ${u.name}`} value={u.role} onChange={(e) => patch(u.id, { role: e.target.value })}>
                      {ROLES.map((r) => <option key={r}>{r}</option>)}
                    </select>
                  </td>
                  <td>
                    <label className="switch">
                      <input type="checkbox" checked={u.isActive} onChange={(e) => patch(u.id, { isActive: e.target.checked })} aria-label={`${u.name} is active`} />
                      {u.isActive ? "Active" : "Disabled"}
                    </label>
                  </td>
                  <td><ResetPassword onSave={(password) => patch(u.id, { password })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function ResetPassword({ onSave }: { onSave: (p: string) => Promise<void> }) {
  const [value, setValue] = useState("");
  return (
    <form
      className="row"
      onSubmit={async (e) => {
        e.preventDefault();
        await onSave(value);
        setValue("");
      }}
    >
      <input className="input" style={{ width: 160 }} type="text" autoComplete="off" placeholder="8+ characters" aria-label="New password" value={value} onChange={(e) => setValue(e.target.value)} />
      <button className="btn btn-sm" disabled={value.length < 8}>Set</button>
    </form>
  );
}
