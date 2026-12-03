import { requireUser } from "@/lib/auth";
import { ApiError, ok, readJson, route } from "@/lib/http";
import { createTicketSchema } from "@/lib/schemas";
import { createTicket, listTickets, type TicketFilters } from "@/lib/tickets";
import { PRIORITIES, STATUSES, type Priority, type Status } from "@/lib/types";

export const GET = route(async (req) => {
  const user = await requireUser();
  const p = req.nextUrl.searchParams;

  const filters: TicketFilters = {};
  const q = p.get("q");
  if (q) filters.q = q;

  const category = p.get("category");
  if (category) {
    const n = Number(category);
    if (!Number.isInteger(n) || n <= 0) throw new ApiError(400, "Invalid category.");
    filters.categoryId = n;
  }
  const priority = p.get("priority");
  if (priority) {
    if (!PRIORITIES.includes(priority as Priority)) throw new ApiError(400, "Invalid priority.");
    filters.priority = priority as Priority;
  }
  const status = p.get("status");
  if (status) {
    if (!STATUSES.includes(status as Status)) throw new ApiError(400, "Invalid status.");
    filters.status = status as Status;
  }
  if (p.get("createdBy") === "me") filters.requesterId = user.id;

  const assignee = p.get("assignee");
  if (assignee === "none") filters.assignee = "none";
  else if (assignee === "me") filters.assignee = user.id;
  else if (assignee) {
    const n = Number(assignee);
    if (!Number.isInteger(n) || n <= 0) throw new ApiError(400, "Invalid assignee.");
    filters.assignee = n;
  }

  return ok({ tickets: await listTickets(user, filters) });
});

export const POST = route(async (req) => {
  const user = await requireUser();
  const input = await readJson(req, createTicketSchema);
  const id = await createTicket(user, input);
  return ok({ id }, 201);
});
