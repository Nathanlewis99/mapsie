import { FRAMES, GLAZES, MOUNTS, PAPERS, PRODUCTS, prodigiItem } from "../products";
import { prodigiBase } from "./prodigi";
import { getKv, putKv } from "./db";
import { alertAdmin } from "./email";

// Checks every size / paper / frame / mount / glazing combination we sell against
// Prodigi's live catalogue, so a wrong SKU or attribute shows up here rather than as
// a failed customer order. Run from the admin page, and daily on the worker.
export async function checkProdigiCatalogue() {
  const key = process.env.PRODIGI_API_KEY;
  if (!key) throw new Error("PRODIGI_API_KEY is not set");

  const catalogue = new Map<string, { ok: boolean; status: number; attributes?: Record<string, string[]>; printAreas?: unknown }>();
  const lookup = async (sku: string) => {
    if (!catalogue.has(sku)) {
      const r = await fetch(`${prodigiBase}/products/${sku}`, { headers: { "X-API-Key": key } });
      const j = r.ok ? await r.json() : null;
      catalogue.set(sku, { ok: r.ok, status: r.status, attributes: j?.product?.attributes, printAreas: j?.product?.variants?.[0]?.printAreaSizes });
    }
    return catalogue.get(sku)!;
  };

  const problems: string[] = [];
  let checked = 0;
  for (const p of PRODUCTS) {
    const combos = [
      ...PAPERS.map((paper) => ({ productId: p.id, frame: "none" as const, paper: paper.id })),
      ...FRAMES.filter((f) => f.id !== "none").flatMap((f) => MOUNTS.flatMap((m) => GLAZES.map((g) => ({ productId: p.id, frame: f.id, mount: m.id, glaze: g.id })))),
    ];
    for (const c of combos) {
      checked++;
      const item = prodigiItem(c);
      const info = await lookup(item.sku);
      if (!info.ok) {
        problems.push(`${item.sku}: not found (${info.status})`);
        continue;
      }
      for (const [name, val] of Object.entries(item.attributes)) {
        const allowed = info.attributes?.[name];
        if (!allowed) problems.push(`${item.sku}: no attribute "${name}" (has ${Object.keys(info.attributes ?? {}).join(", ") || "none"})`);
        // Exact match: Prodigi's order validation is exact, so a near miss here is a failed order there.
        else if (!allowed.includes(val)) problems.push(`${item.sku}: ${name}="${val}" not in [${allowed.join(", ")}]`);
      }
    }
  }
  return {
    environment: prodigiBase.includes("sandbox") ? "sandbox" : "live",
    combinationsChecked: checked,
    problems: [...new Set(problems)],
    catalogue: Object.fromEntries(catalogue),
  };
}

/** Daily: email the admin when something we sell no longer matches Prodigi (once per new set of problems). */
export async function watchProdigiCatalogue() {
  if (!process.env.PRODIGI_API_KEY) return;
  const { problems } = await checkProdigiCatalogue();
  const seen = (await getKv<string>("prodigi-check-last"))?.value ?? "";
  const now = problems.join("\n");
  if (now === seen) return;
  await putKv("prodigi-check-last", now);
  if (problems.length)
    await alertAdmin(
      `Prodigi: ${problems.length} option${problems.length > 1 ? "s" : ""} no longer match their catalogue`,
      `Orders with these options would be rejected by Prodigi until products.ts is fixed:\n\n${problems.slice(0, 40).join("\n")}`,
    );
}
