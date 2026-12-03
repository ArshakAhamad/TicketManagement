"use client";

import { api, refreshTickets } from "@/lib/client/api";
import type { Priority, Status } from "@/lib/types";

export interface TicketPatch {
  title?: string;
  description?: string | null;
  status?: Status;
  priority?: Priority;
  categoryId?: number | null;
  assigneeId?: number | null;
  dueDate?: string | null;
}

export async function patchTicket(id: number, patch: TicketPatch) {
  await api(`/api/tickets/${id}`, { method: "PATCH", json: patch });
  await refreshTickets();
}

export async function createSubtask(parentId: number, title: string) {
  await api("/api/tickets", { method: "POST", json: { title, parentId } });
  await refreshTickets();
}
