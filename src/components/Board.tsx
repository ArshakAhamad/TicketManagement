"use client";

import { useState } from "react";
import { Icon } from "./Icon";
import { fmtDate, fmtDuration } from "@/lib/format";
import { PRIORITY_SOFT, STATUS_DOT } from "@/lib/client/palette";
import { STATUSES, type Status, type TicketSummary } from "@/lib/types";

interface Props {
  tickets: TicketSummary[];
  selectedId: number | null;
  canMove: boolean;
  onOpen: (id: number) => void;
  onMove: (id: number, status: Status) => void;
}

export function Board({ tickets, selectedId, canMove, onOpen, onMove }: Props) {
  const [dragId, setDragId] = useState<number | null>(null);
  const [overCol, setOverCol] = useState<Status | null>(null);

  return (
    <div className="board">
      {STATUSES.map((status) => {
        const cards = tickets.filter((t) => t.status === status);
        return (
          <section
            key={status}
            className={overCol === status ? "column drop" : "column"}
            aria-label={`${status}, ${cards.length} tickets`}
            onDragOver={(e) => {
              if (!canMove || dragId === null) return;
              e.preventDefault();
              setOverCol(status);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverCol(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setOverCol(null);
              if (dragId !== null) {
                const t = tickets.find((x) => x.id === dragId);
                if (t && t.status !== status) onMove(dragId, status);
              }
              setDragId(null);
            }}
          >
            <header className="column-head">
              <span className="dot" style={{ background: STATUS_DOT[status] }} />
              {status}
              <span className="count">{cards.length}</span>
            </header>
            {cards.map((t) => {
              const pr = PRIORITY_SOFT[t.priority];
              const pct = t.subtaskCount ? Math.round((t.subtaskDone / t.subtaskCount) * 100) : 0;
              return (
                <button
                  key={t.id}
                  type="button"
                  draggable={canMove}
                  onDragStart={(e) => {
                    setDragId(t.id);
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", String(t.id));
                  }}
                  onDragEnd={() => {
                    setDragId(null);
                    setOverCol(null);
                  }}
                  onClick={() => onOpen(t.id)}
                  className={`card${selectedId === t.id ? " selected" : ""}${dragId === t.id ? " dragging" : ""}`}
                >
                  <span className="card-top">
                    <span>{t.code}{t.category ? ` · ${t.category.name}` : ""}</span>
                    <span className="pill" style={{ background: pr.bg, color: pr.fg }}>{t.priority}</span>
                  </span>
                  <span className="card-title">{t.title}</span>
                  {t.subtaskCount > 0 && (
                    <span className="card-progress">
                      <span className="progress" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
                      {t.subtaskDone}/{t.subtaskCount} subtasks
                    </span>
                  )}
                  <span className="card-foot">
                    <span className="card-meta">
                      {t.assignee ? <span className="avatar avatar-sm" title={t.assignee.name}>{t.assignee.initials}</span> : <span>Unassigned</span>}
                      {t.dueDate && (
                        <span className={t.dueState === "overdue" ? "due-overdue" : t.dueState === "today" ? "due-today" : ""}>
                          Due {fmtDate(t.dueDate)}
                        </span>
                      )}
                    </span>
                    {t.commentCount > 0 && <span className="card-meta"><Icon name="chat" size={13} /> {t.commentCount}</span>}
                  </span>
                  <span className="card-time">
                    <span title="Time since opened (Done time excluded)"><Icon name="clock" size={13} /> {fmtDuration(t.openSeconds)}</span>
                    <span title="Time logged"><Icon name="timer" size={13} /> {fmtDuration(t.loggedTotalSeconds)}</span>
                  </span>
                </button>
              );
            })}
            {cards.length === 0 && <p className="muted" style={{ padding: "8px 4px", fontSize: 13 }}>No tickets</p>}
          </section>
        );
      })}
    </div>
  );
}
