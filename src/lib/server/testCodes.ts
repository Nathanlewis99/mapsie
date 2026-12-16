import { randomBytes } from "crypto";
import { getKv, putKv } from "./db";
import { getCosts } from "./prodigiCosts";
import { prodigiItem, SHIPPING, type PrintOptions, type RegionId, type ShippingId } from "../products";

/**
 * Admin test codes: a real order at what it costs us (Prodigi's print and delivery, the VAT they add on
 * UK orders, and the card fee), to check the whole flow end to end. Each code works once, only for an
 * signed-in admin account (an admin email the person has proved they own; 2FA isn't needed for this). Not a Stripe promotion code: the price itself is set at checkout.
 */
const KEY = "admin-test-codes";
type Codes = Record<string, { createdAt: string; note?: string; orderId?: string; usedAt?: string }>;
export const isTestCode = (code: string) => /^TEST-[A-Z0-9]{8}$/.test(code);

export async function makeTestCodes(n: number, note?: string): Promise<string[]> {
  const codes = (await getKv<Codes>(KEY))?.value ?? {};
  const made: string[] = [];
  for (let i = 0; i < n; i++) {
    const code = `TEST-${randomBytes(6).toString("base64").replace(/[^A-Za-z0-9]/g, "").toUpperCase().padEnd(8, "X").slice(0, 8)}`;
    codes[code] = { createdAt: new Date().toISOString(), ...(note ? { note } : {}) };
    made.push(code);
  }
  await putKv(KEY, codes);
  return made;
}

export async function testCodeState(code: string): Promise<"ok" | "used" | "unknown"> {
  const c = (await getKv<Codes>(KEY))?.value?.[code];
  return !c ? "unknown" : c.usedAt ? "used" : "ok";
}

/** Called once the test order is paid: the code is spent. */
export async function spendTestCode(code: string, orderId: string) {
  const codes = (await getKv<Codes>(KEY))?.value ?? {};
  if (!codes[code] || codes[code].usedAt) return;
  codes[code] = { ...codes[code], orderId, usedAt: new Date().toISOString() };
  await putKv(KEY, codes);
}


/** What this print costs us, in the region's currency, or null if Prodigi's prices for it aren't known. */
export async function atCost(o: PrintOptions, region: RegionId, shipping: ShippingId, digital: boolean): Promise<number | null> {
  if (digital) return 0.3; // nothing to print: Stripe's smallest sensible charge
  const c = (await getCosts())?.value?.[region]?.[prodigiItem(o).sku];
  const method = SHIPPING.find((s) => s.id === shipping)?.prodigiMethod ?? "Standard";
  if (!c) return null;
  const ship = c.shipping[method] ?? c.shipping.Standard;
  if (ship == null) return null;
  const goods = (c.product + ship) * (region === "GB" ? 1.2 : 1);
  // Gross up for the card fee so what's left after Stripe still covers the printer.
  const total = (goods + (region === "GB" ? 0.2 : 0.3)) / (1 - (region === "GB" ? 0.015 : 0.0525));
  return Math.ceil(total * 100) / 100;
}
