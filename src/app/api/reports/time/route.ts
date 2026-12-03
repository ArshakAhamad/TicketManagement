import { requireUser } from "@/lib/auth";
import { ok, route } from "@/lib/http";
import { timeReport } from "@/lib/reports";
import { reportRangeSchema } from "@/lib/schemas";

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export const GET = route(async (req) => {
  await requireUser("admin", "agent");
  const p = req.nextUrl.searchParams;

  // Default to the last 30 days.
  const now = new Date();
  const range = reportRangeSchema.parse({
    from: p.get("from") ?? isoDay(new Date(now.getTime() - 29 * 86_400_000)),
    to: p.get("to") ?? isoDay(now),
  });
  return ok({ report: await timeReport(range.from, range.to) });
});
