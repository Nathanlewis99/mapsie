import { NextResponse } from "next/server";
import { clientIp, limit, tooMany } from "@/lib/server/rateLimit";
import { getSession } from "@/lib/server/auth";
import { adminMfaValid } from "@/lib/session";
import { liveCode } from "@/lib/server/offers";
import { isTestCode, testCodeState } from "@/lib/server/testCodes";

/**
 * Check a code typed into the checkout's "Have a code?" box. An admin at-cost code (testCodes.ts) is
 * priced at checkout; anything else must be a live Stripe promotion code (offers, gift cards, partners),
 * which is then applied on the payment page. The real checks happen again at checkout.
 */
export async function POST(req: Request) {
  if (!limit("code-check", clientIp(req), 20, 60 * 60_000)) return tooMany("Too many tries. Please wait a while and try again.", 600);
  const { code: raw } = (await req.json().catch(() => ({}))) as { code?: unknown };
  const code = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (!code) return NextResponse.json({ error: "Please enter a code." }, { status: 400 });
  if (isTestCode(code)) {
    const s = await getSession();
    if (!s?.admin || !adminMfaValid(s)) return NextResponse.json({ error: "This code only works when you're signed in as an admin (with 2FA done in the last 12 hours)." }, { status: 403 });
    const state = await testCodeState(code);
    if (state !== "ok") return NextResponse.json({ error: state === "used" ? "This code has already been used." : "That code isn't valid." }, { status: 400 });
    return NextResponse.json({ code, kind: "cost" });
  }
  if (!process.env.STRIPE_SECRET_KEY) return NextResponse.json({ error: "That code isn't valid." }, { status: 400 });
  const promo = await liveCode(code).catch(() => null);
  if (!promo) return NextResponse.json({ error: "That code isn't valid or has expired." }, { status: 400 });
  return NextResponse.json({ code, kind: "promo" });
}
