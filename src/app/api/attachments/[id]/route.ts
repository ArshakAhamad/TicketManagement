import { NextResponse } from "next/server";
import { deleteAttachment, readAttachmentForDownload } from "@/lib/attachments";
import { requireUser } from "@/lib/auth";
import { intParam, ok, route } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { params }) => {
  const user = await requireUser();
  const { fileName, data } = await readAttachmentForDownload(user, intParam(params.id));

  // Always sent as a download with a neutral type, so an uploaded web page can never run inside the app.
  const asciiName = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "'");
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "Content-Length": String(data.length),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
});

export const DELETE = route<{ id: string }>(async (_req, { params }) => {
  const user = await requireUser();
  await deleteAttachment(user, intParam(params.id));
  return ok({ ok: true });
});
