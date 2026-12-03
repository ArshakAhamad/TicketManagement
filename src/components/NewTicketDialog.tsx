"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { useToast } from "./Toast";
import { api, errorMessage, refreshTickets } from "@/lib/client/api";
import { useAssignable, useCategories } from "@/lib/client/lookups";
import { PRIORITIES, type Priority } from "@/lib/types";

export function NewTicketDialog({ open, staff, onClose, onCreated }: { open: boolean; staff: boolean; onClose: () => void; onCreated: (id: number) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const toast = useToast();
  const categories = useCategories();
  const people = useAssignable(staff);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<Priority>("Medium");
  const [categoryId, setCategoryId] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  function reset() {
    setTitle("");
    setDescription("");
    setPriority("Medium");
    setCategoryId("");
    setAssigneeId("");
    setDueDate("");
    setError("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await api<{ id: number }>("/api/tickets", {
        method: "POST",
        json: {
          title,
          description: description || null,
          priority,
          categoryId: categoryId ? Number(categoryId) : null,
          assigneeId: staff && assigneeId ? Number(assigneeId) : null,
          dueDate: dueDate || null,
        },
      });
      await refreshTickets();
      toast("Ticket created.");
      reset();
      onCreated(res.id);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="new-ticket-title" onClose={onClose} onCancel={onClose}>
      <form onSubmit={submit}>
        <div className="dialog-head">
          <h2 id="new-ticket-title">New ticket</h2>
          <button type="button" className="btn btn-ghost btn-icon" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="dialog-body">
          <label className="field">
            <span className="field-label">Title</span>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={250} />
          </label>
          <label className="field">
            <span className="field-label">Description</span>
            <textarea className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <div className="form-grid">
            <label className="field">
              <span className="field-label">Category</span>
              <select className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">None</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Priority</span>
              <select className="select" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
                {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
              </select>
            </label>
            {staff && (
              <label className="field">
                <span className="field-label">Assignee</span>
                <select className="select" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
                  <option value="">Automatic (by category)</option>
                  {people.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </label>
            )}
            <label className="field">
              <span className="field-label">Due date</span>
              <input className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </label>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>
        <div className="dialog-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy || !title.trim()}>{busy ? "Creating…" : "Create ticket"}</button>
        </div>
      </form>
    </dialog>
  );
}
