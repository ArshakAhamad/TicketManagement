"use client";

import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { Icon } from "./Icon";
import { useUser } from "./Shell";
import { useToast } from "./Toast";
import { createSubtask, patchTicket, type TicketPatch } from "./ticketActions";
import { api, errorMessage, fetcher, refreshTickets, refreshTimer } from "@/lib/client/api";
import { useNow } from "@/lib/client/hooks";
import { useAssignable, useCategories } from "@/lib/client/lookups";
import { STATUS_DOT } from "@/lib/client/palette";
import { fmtClock, fmtDuration } from "@/lib/format";
import { PRIORITIES, STATUSES, isStaff, type RunningTimer, type TicketDetail } from "@/lib/types";

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const size = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

export function TicketDrawer({ id, onClose, onOpen }: { id: number; onClose: () => void; onOpen: (id: number) => void }) {
  const user = useUser();
  const staff = isStaff(user);
  const toast = useToast();
  const { data, error, mutate } = useSWR<{ ticket: TicketDetail; __fetchedAt: number }>(`/api/tickets/${id}`, fetcher, { refreshInterval: 30000 });
  const { data: timerData } = useSWR<{ timer: RunningTimer | null; __fetchedAt: number }>(staff ? "/api/timer" : null, fetcher);
  const categories = useCategories();
  const people = useAssignable(staff);
  const t = data?.ticket;

  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [subTitle, setSubTitle] = useState("");
  const [comment, setComment] = useState("");
  const [minutes, setMinutes] = useState("");
  const [note, setNote] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  // Reset the editable fields whenever a different ticket arrives or the server copy changes.
  useEffect(() => {
    if (t) {
      setTitle(t.title);
      setDesc(t.description ?? "");
    }
  }, [t?.id, t?.title, t?.description]); // eslint-disable-line react-hooks/exhaustive-deps

  const timer = timerData?.timer ?? null;
  const runningHere = !!timer && timer.ticketId === id;
  const now = useNow(runningHere);

  async function run<R>(fn: () => Promise<R>, ok?: string): Promise<R | undefined> {
    try {
      const r = await fn();
      if (ok) toast(ok);
      return r;
    } catch (err) {
      toast(errorMessage(err), "error");
      return undefined;
    }
  }

  const withTicket = async (fn: () => Promise<{ ticket: TicketDetail }>) => {
    const r = await run(fn);
    if (r) {
      await mutate({ ticket: r.ticket, __fetchedAt: Date.now() }, { revalidate: false });
      await refreshTickets();
    }
    return r;
  };

  const update = (patch: TicketPatch) => run(() => patchTicket(id, patch));

  if (error) {
    return (
      <aside className="drawer" aria-label="Ticket">
        <div className="drawer-head"><span>Ticket</span><button className="btn btn-ghost btn-icon" aria-label="Close" onClick={onClose}><Icon name="close" /></button></div>
        <p className="form-error">{error.message}</p>
      </aside>
    );
  }
  if (!t) return <aside className="drawer" aria-label="Ticket"><p className="muted">Loading…</p></aside>;

  const edit = t.canEdit;
  const elapsed = runningHere && timer && timerData ? timer.elapsedSeconds + Math.max(0, Math.floor((now - timerData.__fetchedAt) / 1000)) : 0;
  const maxStatus = Math.max(1, ...t.statusDurations.map((s) => s.seconds));
  const isSubtask = t.parentId !== null;

  return (
    <aside className="drawer" aria-label={`Ticket ${t.code}`}>
      <div className="drawer-head">
        <span>
          {t.parent ? (
            <>
              <button className="btn btn-ghost btn-sm" style={{ padding: "0 6px", minHeight: 28 }} onClick={() => onOpen(t.parent!.id)}>{t.parent.code}</button> / {t.code}
            </>
          ) : (
            t.code
          )}
        </span>
        <button className="btn btn-ghost btn-icon" aria-label="Close ticket" onClick={onClose}><Icon name="close" /></button>
      </div>

      <textarea
        className="drawer-title"
        rows={2}
        aria-label="Title"
        value={title}
        disabled={!edit}
        maxLength={250}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
        onBlur={() => {
          const v = title.trim();
          if (!v) setTitle(t.title);
          else if (v !== t.title) update({ title: v });
        }}
      />

      <div className="section">
        <div className="status-btns" role="group" aria-label="Status">
          {STATUSES.map((s) => (
            <button key={s} type="button" disabled={!edit} className={s === t.status ? "status-btn active" : "status-btn"} aria-pressed={s === t.status} onClick={() => s !== t.status && update({ status: s })}>
              {s}
            </button>
          ))}
        </div>
        {t.status === "Done" && (
          <p className="auto-note"><Icon name="bolt" size={14} /> Done. Time spent in Done is not counted, and any running timer on this ticket was stopped.</p>
        )}
      </div>

      <div className="fg">
        <label className="fg-item">
          <span className="field-label">Priority</span>
          <select className="select" disabled={!edit} value={t.priority} onChange={(e) => update({ priority: e.target.value as typeof t.priority })}>
            {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
          </select>
        </label>
        <label className="fg-item">
          <span className="field-label">Category</span>
          <select className="select" disabled={!edit} value={t.category?.id ?? ""} onChange={(e) => update({ categoryId: e.target.value ? Number(e.target.value) : null })}>
            <option value="">None</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="fg-item">
          <span className="field-label">Assignee</span>
          <select className="select" disabled={!edit || !staff} value={t.assignee?.id ?? ""} onChange={(e) => update({ assigneeId: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Unassigned</option>
            {t.assignee && !people.some((p) => p.id === t.assignee!.id) && <option value={t.assignee.id}>{t.assignee.name}</option>}
            {people.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </label>
        <label className="fg-item">
          <span className="field-label">Due date</span>
          <input className="input" type="date" disabled={!edit} value={t.dueDate ?? ""} onChange={(e) => update({ dueDate: e.target.value || null })} />
        </label>
        <div className="fg-item">
          <span className="field-label">Requested by</span>
          <span>{t.requester.name}</span>
        </div>
        <div className="fg-item">
          <span className="field-label">Created</span>
          <span>{when(t.createdAt)}</span>
        </div>
      </div>

      {!isSubtask && (
        <section className="section">
          <h3 className="section-title">
            <span>Subtasks</span>
            {t.subtaskCount > 0 && <span className="muted" style={{ textTransform: "none", letterSpacing: 0 }}>{t.subtaskDone} of {t.subtaskCount} done</span>}
          </h3>
          <div>
            {t.subtasks.map((s) => {
              const done = s.status === "Done";
              return (
                <div key={s.id} className={done ? "subtask-row done" : "subtask-row"}>
                  <button type="button" className="check" aria-pressed={done} aria-label={`Mark ${s.title} ${done ? "not done" : "done"}`} disabled={!edit} onClick={() => run(() => patchTicket(s.id, { status: done ? "Open" : "Done" }))}>
                    <span><Icon name="check" size={13} /></span>
                  </button>
                  <button type="button" className="st-title" onClick={() => onOpen(s.id)}>{s.title}</button>
                  {s.assignee && <span className="avatar avatar-sm" title={s.assignee.name}>{s.assignee.initials}</span>}
                </div>
              );
            })}
          </div>
          {edit && (
            <form
              className="add-row"
              onSubmit={async (e) => {
                e.preventDefault();
                const v = subTitle.trim();
                if (!v) return;
                await run(() => createSubtask(id, v));
                setSubTitle("");
              }}
            >
              <input className="input input-sm" placeholder="Add subtask" aria-label="Add subtask" value={subTitle} onChange={(e) => setSubTitle(e.target.value)} />
              <button className="btn btn-sm" disabled={!subTitle.trim()}>Add</button>
            </form>
          )}
        </section>
      )}

      <section className="section section-box">
        <h3 className="section-title"><span>Time tracking</span></h3>
        <div className="time-top">
          <span className="timer-clock" aria-live="off">{runningHere ? fmtClock(elapsed) : fmtDuration(t.loggedSeconds)}</span>
          {staff && edit && (
            runningHere ? (
              <button className="btn btn-dark" onClick={async () => { await run(() => api("/api/timer", { method: "DELETE" })); await Promise.all([refreshTimer(), refreshTickets()]); }}>
                <Icon name="stop" /> Stop timer
              </button>
            ) : (
              <button
                className="btn btn-primary"
                disabled={t.status === "Done"}
                title={t.status === "Done" ? "Reopen the ticket to start a timer" : timer ? `This will stop the timer on ${timer.ticketCode}` : undefined}
                onClick={async () => { await run(() => api("/api/timer", { method: "POST", json: { ticketId: id } })); await Promise.all([refreshTimer(), refreshTickets()]); }}
              >
                <Icon name="play" /> Start timer
              </button>
            )
          )}
        </div>
        {t.subtaskCount > 0 && <p className="muted">All subtasks together: {fmtDuration(t.loggedTotalSeconds)}</p>}

        <div className="section">
          <span className="field-label">Time in each status</span>
          {t.statusDurations.map((s) => (
            <div className="bar-row" key={s.status}>
              <span>{s.status}</span>
              <span className="bar-track"><span className="bar-fill" style={{ width: `${(s.seconds / maxStatus) * 100}%`, background: STATUS_DOT[s.status] }} /></span>
              <span className="num" style={{ textAlign: "right" }}>{s.status === "Done" ? "not counted" : fmtDuration(s.seconds)}</span>
            </div>
          ))}
          <div className="total-row"><span>Total time open</span><strong className="num">{fmtDuration(t.openSeconds)}</strong></div>
        </div>

        {staff && edit && (
          <form
            className="add-row"
            onSubmit={async (e) => {
              e.preventDefault();
              const m = Number(minutes);
              if (!Number.isInteger(m) || m < 1) return toast("Enter whole minutes, for example 30.", "error");
              const r = await withTicket(() => api("/api/tickets/" + id + "/time", { method: "POST", json: { minutes: m, note: note || null } }));
              if (r) { setMinutes(""); setNote(""); }
            }}
          >
            <input className="input input-sm" style={{ width: 90 }} inputMode="numeric" placeholder="Minutes" aria-label="Minutes worked" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
            <input className="input input-sm" placeholder="Note (optional)" aria-label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
            <button className="btn btn-sm" disabled={!minutes}>Add time</button>
          </form>
        )}

        {t.timeEntries.length > 0 && (
          <div className="entries">
            {t.timeEntries.map((en) => (
              <div className="entry" key={en.id}>
                <span className="avatar avatar-sm" title={en.user.name}>{en.user.initials}</span>
                <span className="entry-main">
                  {en.running ? "Running now" : fmtDuration(en.seconds)} · {en.source === "timer" ? "timer" : "added by hand"}
                  <span className="muted"> · {when(en.startedAt)}{en.note ? ` · ${en.note}` : ""}</span>
                </span>
                {!en.running && (en.user.id === user.id || user.role === "admin") && (
                  <button className="btn btn-ghost btn-sm btn-icon" aria-label="Delete time entry" onClick={async () => { if (confirm("Delete this time entry?")) { await run(() => api(`/api/time-entries/${en.id}`, { method: "DELETE" })); await mutate(); await refreshTickets(); } }}>
                    <Icon name="trash" size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="section">
        <h3 className="section-title"><span>Description</span></h3>
        <textarea
          className="textarea"
          aria-label="Description"
          placeholder={edit ? "Add details" : "No description"}
          disabled={!edit}
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          onBlur={() => { if (desc !== (t.description ?? "")) update({ description: desc || null }); }}
        />
      </section>

      <section className="section">
        <h3 className="section-title">
          <span>Attachments</span>
          <button className="btn btn-sm" onClick={() => fileRef.current?.click()}><Icon name="paperclip" size={14} /> Add file</button>
        </h3>
        <input
          ref={fileRef}
          type="file"
          className="sr-only"
          tabIndex={-1}
          aria-label="Choose a file to attach"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            const fd = new FormData();
            fd.append("file", file);
            await withTicket(() => api("/api/tickets/" + id + "/attachments", { method: "POST", body: fd }));
          }}
        />
        <div className="row-wrap">
          {t.attachments.length === 0 && <span className="muted">No files yet. Max 10 MB each.</span>}
          {t.attachments.map((a) => (
            <span className="chip" key={a.id}>
              <Icon name="paperclip" size={13} />
              <a href={`/api/attachments/${a.id}`} download>{a.fileName}</a>
              <span className="muted">{size(a.sizeBytes)}</span>
              {(a.uploadedBy.id === user.id || user.role === "admin") && (
                <button aria-label={`Remove ${a.fileName}`} onClick={async () => { if (confirm(`Remove ${a.fileName}?`)) { await run(() => api(`/api/attachments/${a.id}`, { method: "DELETE" })); await mutate(); } }}>
                  <Icon name="close" size={12} />
                </button>
              )}
            </span>
          ))}
        </div>
      </section>

      <section className="section">
        <h3 className="section-title"><span>Comments</span></h3>
        {t.comments.map((c) => (
          <div className="comment" key={c.id}>
            <div className="comment-head"><strong>{c.author.name}</strong><span>{when(c.createdAt)}</span></div>
            <div className="comment-body">{c.body}</div>
          </div>
        ))}
        <form
          className="section"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await withTicket(() => api("/api/tickets/" + id + "/comments", { method: "POST", json: { body: comment } }));
            if (r) setComment("");
          }}
        >
          <textarea className="textarea" aria-label="Write a comment" placeholder="Write a comment" value={comment} onChange={(e) => setComment(e.target.value)} />
          <div className="row"><span className="spacer" /><button className="btn btn-primary btn-sm" disabled={!comment.trim()}>Comment</button></div>
        </form>
      </section>

      {user.role === "admin" && (
        <button
          className="btn btn-danger btn-sm"
          style={{ alignSelf: "flex-start" }}
          onClick={async () => {
            if (!confirm(`Delete ${t.code}${t.subtaskCount ? " and its subtasks" : ""}? This cannot be undone.`)) return;
            const r = await run(() => api(`/api/tickets/${id}`, { method: "DELETE" }), "Ticket deleted.");
            if (r !== undefined) { await refreshTickets(); onClose(); }
          }}
        >
          <Icon name="trash" size={14} /> Delete ticket
        </button>
      )}
    </aside>
  );
}
