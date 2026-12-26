import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { ShareError, createSharedReportReader } from "@/lib/report/report-share.mjs";
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from "@/lib/supabase/env";

export const runtime = "nodejs";

const headers = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

function error(code: "LINK_NOT_AVAILABLE" | "SERVER_ERROR", status: number) {
  const message = code === "LINK_NOT_AVAILABLE"
    ? "This link is no longer available."
    : "Could not load the shared report. Please try again.";
  return NextResponse.json({ error: { code, message } }, { status, headers });
}

// GET /api/share/{token} – the read-only report behind a share link, without an account
// (UC-16, SCRUM-251). Revoked, unknown and malformed tokens, and reports whose data was
// deleted (UC-17), all get the same 404, so tokens cannot be probed. Read only: no AI call,
// nothing is written. Contract: docs/api/SHARE_API_v1.md
export async function GET(_request: Request, ctx: RouteContext<"/api/share/[token]">) {
  if (!isSupabaseConfigured) return error("SERVER_ERROR", 500);
  const { token } = await ctx.params;
  // Anon key and no session: the database function returns only the row of this token.
  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  try {
    const shared = await createSharedReportReader(supabase)(token);
    return NextResponse.json(shared, { headers });
  } catch (e) {
    if (e instanceof ShareError && e.code === "LINK_NOT_AVAILABLE") return error("LINK_NOT_AVAILABLE", 404);
    console.error("[api/share/:token] failed:", e instanceof Error ? e.message : "unknown error");
    return error("SERVER_ERROR", 500);
  }
}
