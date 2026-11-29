import type { NextRequest } from "next/server";
import { z } from "zod";
import { getUserPrefs } from "@/lib/activities/repo";
import { apiError, dbErrorResponse, unauthorized } from "@/lib/api/http";
import { getSession } from "@/lib/api/session";
import { shareFilename, weekShareText } from "@/lib/domain/week-share";
import { loadWeekShare } from "@/lib/share/load";
import { renderWeekSharePng } from "@/lib/share/week-image";
import { fieldErrors, isoDateSchema } from "@/lib/validation/activities";

const querySchema = z.object({
  date: isoDateSchema.optional(),
  format: z.enum(["png", "text"], { message: "Use format=png or text" }).default("png"),
});

const PRIVATE = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } as const;

/**
 * GET /api/share/week?date=YYYY-MM-DD&format=png|text — the signed-in user's
 * weekly statement as a share image (1080 × 1350 PNG) or as plain text.
 *
 * Owner-only by construction: there is no user parameter; the data is read
 * through the session's RLS-scoped client, so it can only be the caller's own
 * week. Generated on demand and never stored or cached (no public links), and
 * built from an allowlist that never includes notes or cycle/period data.
 */
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return unauthorized();

  const params = request.nextUrl.searchParams;
  const parsed = querySchema.safeParse({
    date: params.get("date") ?? undefined,
    format: params.get("format") ?? undefined,
  });
  if (!parsed.success) {
    return apiError(400, "bad_request", "Pass date=YYYY-MM-DD and format=png|text", fieldErrors(parsed.error));
  }

  const prefs = await getUserPrefs(session.supabase);
  const { data: share, error } = await loadWeekShare(session.supabase, prefs, parsed.data.date ?? prefs.today);
  if (error) return dbErrorResponse(error, "load week share");

  if (parsed.data.format === "text") {
    return Response.json(
      { start: share.start, end: share.end, filename: shareFilename(share.start), text: weekShareText(share) },
      { headers: PRIVATE },
    );
  }

  // Render fully before answering, so a drawing failure is a 500 rather than
  // a 200 with a broken body.
  try {
    const png = await renderWeekSharePng(share);
    return new Response(png, {
      headers: {
        ...PRIVATE,
        "Content-Type": "image/png",
        "Content-Length": String(png.byteLength),
        "Content-Disposition": `inline; filename="${shareFilename(share.start)}"`,
      },
    });
  } catch (e) {
    console.error("[api] share image failed", { message: e instanceof Error ? e.message : "unknown" });
    return apiError(500, "internal", "Could not draw the share image. Try again.");
  }
}
