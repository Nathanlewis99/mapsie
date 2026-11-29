import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Which build is live: open tabs compare it with their own to know when to refresh. */
export function GET() {
  return NextResponse.json({ build: (process.env.RENDER_GIT_COMMIT ?? "dev").slice(0, 12) }, { headers: { "cache-control": "no-store" } });
}
