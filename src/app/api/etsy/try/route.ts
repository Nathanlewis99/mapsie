import { NextResponse } from "next/server";
import { saveTryDesign } from "@/lib/server/etsy";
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
  return NextResponse.json({ code });
}
