import { NextResponse } from "next/server";
import { getOrder, updateOrder } from "@/lib/server/db";
import { etsyTokenValid, findTryDesign } from "@/lib/server/etsy";
import { clientIp, limit, sameOrigin, tooMany } from "@/lib/server/rateLimit";
import { publicUrl } from "@/lib/server/urls";

/** An Etsy buyer who designed first but didn't paste their code at checkout: attach it now. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!sameOrigin(req, publicUrl())) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  if (!limit("etsy-claim", clientIp(req), 20, 60 * 60_000)) return tooMany("Too many tries. Please wait a little and try again.", 600);
  const body = (await req.json().catch(() => null)) as { k?: unknown; code?: unknown } | null;
  const k = typeof body?.k === "string" ? body.k : null;
  const o = await getOrder(id);
  if (!o?.etsy || !etsyTokenValid(id, k)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (o.status !== "awaiting_design") return NextResponse.json({ error: "This print has already been sent to print." }, { status: 409 });
  const hit = await findTryDesign(typeof body?.code === "string" ? body.code.slice(0, 40) : "");
  if (!hit) return NextResponse.json({ error: "We couldn't find that code. It looks like MAP-7KQ2XD." }, { status: 400 });
  await updateOrder(id, { etsy: { ...o.etsy, draftDesignId: hit.designId, tryCode: hit.code } });
  return NextResponse.json({ designId: hit.designId });
}
