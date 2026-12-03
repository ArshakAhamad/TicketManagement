"use client";

import { useState } from "react";
import { Icon } from "./Icon";
import { Person } from "./Avatar";
import { LabelMenu } from "./LabelMenu";
import { useToast } from "./Toast";
import { createSubtask, patchTicket, type TicketPatch } from "./ticketActions";
import { errorMessage } from "@/lib/client/api";
import { PRIORITY_FILL, STATUS_FILL } from "@/lib/client/palette";
import { fmtDate, fmtDuration } from "@/lib/format";
import { PRIORITIES, STATUSES, type TicketSummary } from "@/lib/types";

interface Props {
  tickets: TicketSummary[];
  selectedId: number | null;
  canEdit: boolean;
  onOpen: (id: number) => void;
}

const dueClass = (t: TicketSummary) => (t.dueState === "overdue" ? "due-overdue" : t.dueState === "today" ? "due-today" : "");

export function TicketTable({ tickets, selectedId, canEdit, onOpen }: Props) {
  const toast = useToast();
  const [open, setOpen] = useState<Set<number>>(new Set());

  async function update(id: number, patch: TicketPatch) {
    try {
      await patchTicket(id, patch);
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }

  const toggle = (id: number) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="table-wrap">
      <div className="table-inner" role="table" aria-label="Tickets">
        <div className="grid-parent thead" role="row">
          <span role="columnheader"><span className="sr-only">Expand</span></span>
          <span role="columnheader">ID</span>
          <span role="columnheader">Title</span>
          <span role="columnheader">Category</span>
          <span role="columnheader">Priority</span>
          <span role="columnheader">Status</span>
          <span role="columnheader">Assignee</span>
          <span role="columnheader">Due</span>
          <span role="columnheader">Time open</span>
          <span role="columnheader">Logged</span>
          <span role="columnheader">Subtasks</span>
        </div>
        {tickets.map((t) => {
          const expanded = open.has(t.id);
          return (
            <div key={t.id} className={selectedId === t.id ? "trow selected" : "trow"}>
              <div className="grid-parent" role="row">
                <div className="tcell flush" role="cell">
                  <button
                    type="button"
                    className="chev-btn"
                    aria-expanded={expanded}
                    aria-label={`${expanded ? "Hide" : "Show"} subtasks of ${t.code}`}
                    onClick={() => toggle(t.id)}
                  >
                    <Icon name="chevron" />
                  </button>
                </div>
                <div className="tcell id muted num" role="cell">{t.code}</div>
                <div className="tcell" role="cell">
                  <span className="title-wrap">
                    <button type="button" className="title-btn" onClick={() => onOpen(t.id)}>{t.title}</button>
                    {t.subtaskCount > 0 && <span className="count-badge" title="Subtasks done">{t.subtaskDone}/{t.subtaskCount}</span>}
                  </span>
                </div>
                <div className="tcell muted" role="cell">{t.category?.name ?? "—"}</div>
                <div className="tcell flush" role="cell">
                  <LabelMenu value={t.priority} options={PRIORITIES} fills={PRIORITY_FILL} label="Priority" disabled={!canEdit} onChange={(priority) => update(t.id, { priority })} />
                </div>
                <div className="tcell flush" role="cell">
                  <LabelMenu value={t.status} options={STATUSES} fills={STATUS_FILL} label="Status" disabled={!canEdit} onChange={(status) => update(t.id, { status })} />
                </div>
                <div className="tcell" role="cell"><Person user={t.assignee} /></div>
                <div className={`tcell ${dueClass(t)}`} role="cell">{fmtDate(t.dueDate)}</div>
                <div className="tcell num" role="cell">{fmtDuration(t.openSeconds)}</div>
                <div className="tcell num" role="cell">{fmtDuration(t.loggedTotalSeconds)}</div>
                <div className="tcell muted" role="cell">{t.subtaskCount ? `${t.subtaskDone} of ${t.subtaskCount}` : "—"}</div>
              </div>
              {expanded && <SubTable parent={t} canEdit={canEdit} onOpen={onOpen} onUpdate={update} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SubTable({
  parent,
  canEdit,
  onOpen,
  onUpdate,
}: {
  parent: TicketSummary;
  canEdit: boolean;
  onOpen: (id: number) => void;
  onUpdate: (id: number, patch: TicketPatch) => void;
}) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const value = title.trim();
    if (!value || busy) return;
    setBusy(true);
    try {
      await createSubtask(parent.id, value);
      setTitle("");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="subwrap">
      <div className="subtable" role="table" aria-label={`Subtasks of ${parent.code}`}>
        <div className="grid-sub subhead" role="row">
          <span role="columnheader"><span className="sr-only">Done</span></span>
          <span role="columnheader">Subtask</span>
          <span role="columnheader"><span className="sr-only">Comments</span></span>
          <span role="columnheader">Priority</span>
          <span role="columnheader">Status</span>
          <span role="columnheader">Owner</span>
          <span role="columnheader">Due</span>
          <span role="columnheader">Logged</span>
        </div>
        {parent.subtasks.map((s) => {
          const done = s.status === "Done";
          return (
            <div key={s.id} className={done ? "grid-sub subrow done" : "grid-sub subrow"} role="row">
              <button
                type="button"
                className="check"
                aria-pressed={done}
                aria-label={`Mark ${s.title} ${done ? "not done" : "done"}`}
                disabled={!canEdit}
                onClick={() => onUpdate(s.id, { status: done ? "Open" : "Done" })}
              >
                <span><Icon name="check" size={13} /></span>
              </button>
              <div className="sub-title"><button type="button" onClick={() => onOpen(s.id)}>{s.title}</button></div>
              <div className="sub-chat" title="Comments"><Icon name="chat" size={14} />{s.commentCount > 0 && s.commentCount}</div>
              <div style={{ padding: 0 }}>
                <LabelMenu value={s.priority} options={PRIORITIES} fills={PRIORITY_FILL} label="Priority" disabled={!canEdit} onChange={(priority) => onUpdate(s.id, { priority })} />
              </div>
              <div style={{ padding: 0 }}>
                <LabelMenu value={s.status} options={STATUSES} fills={STATUS_FILL} label="Status" disabled={!canEdit} onChange={(status) => onUpdate(s.id, { status })} />
              </div>
              <div style={{ padding: "0 8px" }}>
                {s.assignee ? <span className="avatar" title={s.assignee.name}>{s.assignee.initials}</span> : <span className="muted">—</span>}
              </div>
              <div className={dueClass(s)} style={{ padding: "0 8px" }}>{fmtDate(s.dueDate)}</div>
              <div className="num" style={{ padding: "0 8px" }}>{fmtDuration(s.loggedSeconds)}</div>
            </div>
          );
        })}
        {canEdit && (
          <form className="sub-add" onSubmit={add}>
            <Icon name="plus" size={14} />
            <input className="input" placeholder="Add subtask" aria-label={`Add subtask to ${parent.code}`} value={title} onChange={(e) => setTitle(e.target.value)} />
            <button className="btn btn-sm" disabled={busy || !title.trim()}>Add</button>
          </form>
        )}
      </div>
    </div>
  );
}
