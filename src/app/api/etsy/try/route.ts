import { NextResponse } from "next/server";
import { TRY_COOKIE, saveTryDesign } from "@/lib/server/etsy";
import { clientIp, limit, sameOrigin, tooMany } from "@/lib/server/rateLimit";
import { publicUrl } from "@/lib/server/urls";

/** Design first, buy on Etsy: keep a saved design under a code for the Etsy order. */
export async function POST(req: Request) {
  if (!sameOrigin(req, publicUrl())) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  if (!limit("etsy-try", clientIp(req), 20, 60 * 60_000)) return tooMany("You've saved a lot of designs in the last hour. Please try again later.", 600);
  const body = (await req.json().catch(() => null)) as { designId?: unknown } | null;
  const designId = typeof body?.designId === "string" ? body.designId.slice(0, 64) : "";
  const code = designId ? await saveTryDesign(designId) : null;
  if (!code) return NextResponse.json({ error: "We couldn't save your design. Please try again." }, { status: 400 });
  // Remembered in this browser (no account): the Etsy page offers it again when they come back.
  const res = NextResponse.json({ code });
  res.cookies.set(TRY_COOKIE, code, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 180 * 24 * 3600 });
  return res;
}
