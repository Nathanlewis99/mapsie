import Link from "next/link";
import Logo from "@/components/Logo";
import { listOrders } from "@/lib/server/db";
import { etsyCanEditListings, etsyConfigured, etsyConnection, etsyDesignUrl, etsyListingUrl, etsyRedirectUri } from "@/lib/server/etsy";
import { ETSY_FINISHES, ETSY_VARIATIONS, etsyPrintLabel, etsyUsPrice, USD_PER_GBP } from "@/lib/etsyOptions";
import { FRAMES, PRODUCTS, getProduct } from "@/lib/products";
import { publicUrl } from "@/lib/server/urls";

export const dynamic = "force-dynamic";
export const metadata = { title: "Etsy · Mapsie admin" };

const NOTES: Record<string, string> = {
  cancelled: "Connection cancelled on Etsy.",
  expired: "That took too long. Try connecting again.",
  failed: "Etsy didn't accept the connection. Check the keys and the callback URL, then try again (details on the Errors page).",
};

export default async function EtsyAdmin({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const conn = await etsyConnection();
  const listingUrl = await etsyListingUrl();
  const listingUrlUs = (await etsyListingUrl("US")) === listingUrl ? "" : await etsyListingUrl("US");
  const orders = (await listOrders()).filter((o) => o.source === "etsy");
  const refunds = orders.filter((o) => o.etsy?.refundDue && !o.etsy.refunded);
  const waiting = orders.filter((o) => o.status === "awaiting_design");
  const box = "rounded-3xl bg-white p-6 shadow-sm space-y-3";
  const btn = "rounded-full px-4 py-2 text-sm font-extrabold";
  return (
    <main className="max-w-5xl mx-auto px-6 py-10 space-y-6">
      <div>
        <Link href="/" className="font-display text-2xl font-extrabold"><Logo /></Link>
        <div className="flex items-baseline gap-4 mt-2">
          <h1 className="text-3xl font-extrabold">Etsy</h1>
          <Link href="/admin" className="text-sm font-bold text-coral-dark">← All orders</Link>
        </div>
      </div>

      {q.connected && <p className="rounded-2xl bg-sea/10 px-4 py-3 text-sm font-bold text-sea">Connected to {q.connected}. New paid orders will appear here within 5 minutes.</p>}
      {q.error && <p className="rounded-2xl bg-coral/10 px-4 py-3 text-sm font-bold text-coral-dark">{NOTES[q.error] ?? q.error}</p>}
      {q.synced && <p className="rounded-2xl bg-sea/10 px-4 py-3 text-sm font-bold text-sea">Checked Etsy: {q.synced} new print{q.synced === "1" ? "" : "s"}.</p>}
      {q.added && <p className="rounded-2xl bg-sea/10 px-4 py-3 text-sm font-bold text-sea">Added Etsy order {q.receipt} ({q.added} print{q.added === "1" ? "" : "s"}). If you gave an email, the buyer has been sent their design link.</p>}
      {q.saved && <p className="rounded-2xl bg-sea/10 px-4 py-3 text-sm font-bold text-sea">Listing link saved.</p>}
      {q.resent && <p className="rounded-2xl bg-sea/10 px-4 py-3 text-sm font-bold text-sea">Design link sent again.</p>}


      <section className={box}>
        <h2 className="text-xl font-extrabold">Add an Etsy order</h2>
        <p className="text-sm text-ink/60">
          When Etsy emails you about a sale, copy its details here. Mapsie then emails the buyer their design link (if you add their email), locks the size and frame, and
          sends it to print when they&apos;re done. Buyers can also find their order at {publicUrl().replace(/^https?:\/\//, "")}/etsy with the order number and postcode.
        </p>
        <form action="/api/admin/etsy" method="post" className="grid gap-3 sm:grid-cols-2 text-sm">
          <input type="hidden" name="action" value="manual" />
          {[
            ["receipt", "Etsy order number", true],
            ["email", "Buyer email (from Etsy, if shown)", false],
            ["name", "Name on the delivery address", true],
            ["line1", "Address line 1", true],
            ["line2", "Address line 2", false],
            ["city", "Town or city", true],
            ["state", "County / state (needed for US & AU)", false],
            ["postcode", "Postcode / ZIP", true],
            ["country", "Country code, e.g. GB, US, AU", true],
            ["price", "Amount paid on Etsy (optional, for your records)", false],
            ["personal", "Personalisation (paste it: a switch code like MPS-1A2B3C links it to their first order)", false],
          ].map(([name, label, req]) => (
            <label key={name as string} className="block">
              <span className="font-bold">{label as string}</span>
              <input name={name as string} required={req as boolean} defaultValue={name === "country" ? "GB" : undefined} className="mt-1 w-full rounded-xl border-2 border-ink/10 px-3 py-2 outline-none focus:border-coral" />
            </label>
          ))}
          <label className="block">
            <span className="font-bold">Size</span>
            <select name="productId" defaultValue="a3" className="mt-1 w-full rounded-xl border-2 border-ink/10 px-3 py-2">
              {PRODUCTS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="font-bold">Finish</span>
            <select name="finish" defaultValue="EMA" className="mt-1 w-full rounded-xl border-2 border-ink/10 px-3 py-2">
              {ETSY_FINISHES.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="font-bold">How many prints</span>
            <input name="quantity" type="number" min={1} max={10} defaultValue={1} className="mt-1 w-full rounded-xl border-2 border-ink/10 px-3 py-2" />
          </label>
          <label className="flex items-center gap-2 pt-6">
            <input type="checkbox" name="express" className="accent-coral" /> <span className="font-bold">Express delivery</span>
          </label>
          <input type="hidden" name="currency" value="GBP" />
          <div className="sm:col-span-2">
            <button className={`${btn} bg-coral text-white`}>Add order and email the buyer</button>
          </div>
        </form>
      </section>

      <section className={box}>
        <h2 className="text-xl font-extrabold">Automatic connection</h2>
        <p className="text-sm text-ink/60">Optional: needs Etsy to approve API access for your app. Until then, add orders above.</p>
        {!etsyConfigured() ? (
          <div className="text-sm space-y-2">
            <p>Add these on Render, to <b>both</b> services (mapsie and mapsie-worker), then redeploy:</p>
            <ul className="list-disc pl-5">
              <li><code>ETSY_API_KEY</code>: your app&apos;s keystring</li>
              <li><code>ETSY_SHARED_SECRET</code>: your app&apos;s shared secret</li>
            </ul>
            <p>In your Etsy app settings, the callback URL must be <code>{etsyRedirectUri()}</code>.</p>
          </div>
        ) : conn?.shopId ? (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span>Connected to <b>{conn.shopName}</b> since {new Date(conn.connectedAt).toLocaleDateString("en-GB")}.</span>
            <form action="/api/admin/etsy" method="post"><input type="hidden" name="action" value="sync" /><button className={`${btn} bg-coral text-white`}>Check for new orders now</button></form>
            <form action="/api/admin/etsy" method="post"><input type="hidden" name="action" value="disconnect" /><button className={`${btn} border-2 border-ink/15`}>Disconnect</button></form>
          </div>
        ) : (
          <div className="text-sm space-y-2">
            <p>Keys are set. Connect your shop so Mapsie can read new orders and add tracking to them.</p>
            <p className="text-ink/60">Callback URL to put in your Etsy app: <code>{etsyRedirectUri()}</code></p>
            <a href="/api/admin/etsy/connect" className={`${btn} inline-block bg-coral text-white`}>Connect Etsy shop</a>
          </div>
        )}
        {etsyConfigured() && conn?.shopId && !etsyCanEditListings(conn) && (
          <div className="rounded-2xl bg-coral/10 px-4 py-3 text-sm space-y-2">
            <p><b>Reconnect to allow listing edits.</b> Mapsie can now update your listing descriptions and photos for you, but this connection was made before that was possible. Reconnecting keeps your orders syncing; Etsy will ask you to approve the extra permission.</p>
            <a href="/api/admin/etsy/connect" className={`${btn} inline-block bg-coral text-white`}>Reconnect Etsy shop</a>
          </div>
        )}
      </section>

      <section className={box}>
        <h2 className="text-xl font-extrabold">Setting up the listing</h2>
        <ol className="list-decimal pl-5 text-sm space-y-1.5">
          <li>Create a listing, e.g. “Custom travel map poster, personalised with your trip”. Mark it as made to order, and add Prodigi as your production partner.</li>
          <li>Add variations for <b>Size</b> and <b>Finish</b>, with prices and SKUs varying, and give each combination its price and SKU from the table below. That&apos;s how Mapsie knows what was bought.</li>
          <li>Turn on <b>personalisation</b> (optional for buyers) with the prompt: “Your email, so we can send your design link. If we gave you a switch code (MPS-…), add it here too.”</li>
          <li>
            In Shop Manager → Settings → Info &amp; appearance, set the automatic <b>order confirmation message</b> to something like:
            <blockquote className="mt-1 rounded-xl bg-sand/60 px-3 py-2 italic">
              Thank you! Now design your map: go to {publicUrl().replace(/^https?:\/\//, "")}/etsy and enter your order number and postcode. It takes about 5 minutes,
              you&apos;ll see a preview before it&apos;s printed, and there&apos;s nothing more to pay.
            </blockquote>
          </li>
          <li>Set processing time to allow for the design step (e.g. 3–7 days). Express shipping on Etsy is sent express by Prodigi if its name includes “Express”.</li>
        </ol>
        {([["GB", "Listing link (UK & Australia)", listingUrl], ["US", "US listing link", listingUrlUs]] as const).map(([region, label, value]) => (
          <form key={region} action="/api/admin/etsy" method="post" className="flex flex-wrap items-end gap-2 text-sm pt-2">
            <input type="hidden" name="action" value="listingUrl" />
            <input type="hidden" name="region" value={region} />
            <label className="flex-1 min-w-[260px]">
              <span className="font-bold">{label}</span> <span className="text-ink/50">(buyers who switch prints are sent here{region === "US" ? "; blank = use the main one" : ""})</span>
              <input name="url" defaultValue={value} placeholder="https://www.etsy.com/listing/1234567890/..." className="mt-1 w-full rounded-xl border-2 border-ink/10 px-3 py-2 outline-none focus:border-coral" />
            </label>
            <button className={`${btn} bg-ink text-white`}>Save</button>
          </form>
        ))}
        <details className="text-sm">
          <summary className="font-bold cursor-pointer">Every size and finish with its SKU and price ({ETSY_VARIATIONS.length}) · CSV: <a className="underline" href="/api/admin/etsy/variations">UK &amp; Australia listing</a> · <a className="underline" href="/api/admin/etsy/variations?listing=US">US listing</a></summary>
          <p className="text-xs text-ink/50 mt-2">UK prices match mapsie.shop (delivery included). The US listing uses mapsie.shop&apos;s US prices in pounds (at ${USD_PER_GBP} to £1, rounded up), because Prodigi&apos;s US lab costs more for frames. Same SKUs on both. Set both variations (Size and Finish) to affect price and SKU in Etsy.</p>
          <table className="mt-2 w-full">
            <thead className="text-left text-xs uppercase tracking-wider text-ink/50"><tr><th className="py-1">Size</th><th>Finish</th><th>SKU</th><th className="text-right">UK/AU</th><th className="text-right">US</th></tr></thead>
            <tbody>
              {ETSY_VARIATIONS.map((v) => (
                <tr key={v.sku} className="border-t border-ink/5"><td className="py-1">{v.size}</td><td>{v.finish}</td><td className="font-mono text-xs">{v.sku}</td><td className="text-right">£{v.price}</td><td className="text-right">£{etsyUsPrice(v.productId, v)}</td></tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>

      {refunds.length > 0 && (
        <section className={`${box} border-2 border-coral`}>
          <h2 className="text-xl font-extrabold">Refunds to make on Etsy ({refunds.length})</h2>
          <p className="text-sm text-ink/60">These buyers switched to a different print and bought it as a new Etsy order. Refund the first order in full in Etsy, then mark it here.</p>
          <ul className="text-sm space-y-2">
            {refunds.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-ink/5 pt-2">
                <span>
                  Refund <a className="font-bold underline" href={`https://www.etsy.com/your/orders/sold?order_id=${o.etsy?.receiptId}`} target="_blank" rel="noreferrer">Etsy order {o.etsy?.receiptId}</a>{" "}
                  in full: <b>{o.etsy!.refundDue!.currency.toUpperCase()} {o.etsy!.refundDue!.amount.toFixed(2)}</b>
                  <span className="text-ink/50"> · {o.print ? etsyPrintLabel(o.print) : ""} · {o.address?.name} · replaced by Etsy order {orders.find((x) => x.id === o.etsy?.replacedBy)?.etsy?.receiptId ?? "?"}</span>
                </span>
                <form action="/api/admin/etsy" method="post">
                  <input type="hidden" name="action" value="refunded" />
                  <input type="hidden" name="orderId" value={o.id} />
                  <button className="rounded-full bg-ink text-white px-3 py-1.5 text-xs font-bold">Mark refunded</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={box}>
        <h2 className="text-xl font-extrabold">Etsy orders <span className="text-ink/40 text-base">({waiting.length} waiting for a design)</span></h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-ink/50">
              <tr>{["Etsy order", "Bought", "Print", "Buyer", "Status", ""].map((h) => <th key={h} className="px-2 py-2">{h}</th>)}</tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} className="border-t border-ink/5 align-top">
                  <td className="px-2 py-2">
                    <a className="font-bold underline" href={`https://www.etsy.com/your/orders/sold?order_id=${o.etsy?.receiptId}`} target="_blank" rel="noreferrer">{o.etsy?.receiptId}</a>
                    {o.etsy && o.etsy.of > 1 && <div className="text-ink/40">print {o.etsy.unit} of {o.etsy.of}</div>}
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">{new Date(o.createdAt).toLocaleDateString("en-GB")}</td>
                  <td className="px-2 py-2">
                    {o.print ? etsyPrintLabel(o.print) : "?"}
                    {o.etsy && !o.etsy.matched && <div className="text-xs font-bold text-coral-dark">Guessed: check SKU ({o.etsy.choices || "no options"})</div>}
                  </td>
                  <td className="px-2 py-2">{o.address?.name}<div className="text-ink/40">{o.email || "no email from Etsy"}</div></td>
                  <td className="px-2 py-2">
                    <span className="rounded-full bg-sand px-2.5 py-1 text-xs font-bold">{o.status.replace(/_/g, " ")}</span>
                    {o.etsy?.replacedBy && <div className="text-xs mt-1 font-bold">Switched{o.etsy.refunded ? " · refunded" : " · refund due"}</div>}
                    {o.etsy?.replaces && <div className="text-xs mt-1 text-ink/50">Switch from Etsy order {orders.find((x) => x.id === o.etsy?.replaces)?.etsy?.receiptId ?? "?"}</div>}
                    {o.etsy?.swap && !o.etsy.replacedBy && o.status === "awaiting_design" && <div className="text-xs mt-1 text-ink/50">Switching: code {o.etsy.swap.code}</div>}
                    {o.digital && o.status === "delivered" && <div className="text-xs mt-1 text-coral-dark font-bold">Digital: mark as dispatched on Etsy (no tracking)</div>}
                    {o.shipments?.find((x) => x.trackingNumber) && (
                      <div className="text-xs mt-1">
                        Tracking for Etsy: <b className="font-mono select-all">{o.shipments.find((x) => x.trackingNumber)!.trackingNumber}</b>
                        {o.shipments[0].carrier ? ` (${o.shipments[0].carrier})` : ""}
                        {!o.etsy?.trackingSent && <div className="text-coral-dark font-bold">Add this on Etsy: Mark as dispatched</div>}
                      </div>
                    )}
                    {o.emailsSent?.some((k) => k.startsWith("etsy-")) && <div className="text-xs text-ink/40 mt-1">{o.emailsSent.filter((k) => k.startsWith("etsy-")).join(", ").replace(/etsy-/g, "")}</div>}
                  </td>
                  <td className="px-2 py-2 space-y-1 text-xs">
                    {o.status === "awaiting_design" ? (
                      <>
                        <a className="block font-bold text-coral-dark underline" href={etsyDesignUrl(o.id)} target="_blank" rel="noreferrer">Design link</a>
                        {o.email && (
                          <form action="/api/admin/etsy" method="post">
                            <input type="hidden" name="action" value="resend" />
                            <input type="hidden" name="orderId" value={o.id} />
                            <button className="font-bold underline">Email it again</button>
                          </form>
                        )}
                      </>
                    ) : (
                      <Link className="font-bold underline" href={`/order/${o.id}`}>Order page</Link>
                    )}
                  </td>
                </tr>
              ))}
              {!orders.length && <tr><td colSpan={6} className="px-2 py-8 text-center text-ink/40">No Etsy orders yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-ink/50">
          Buyers can also find their order at {publicUrl().replace(/^https?:\/\//, "")}/etsy with their order number and postcode. If Etsy doesn&apos;t share a buyer&apos;s email,
          copy the design link and send it to them in an Etsy message.
        </p>
      </section>
      <p className="text-[11px] text-ink/40 text-center">The term “Etsy” is a trademark of Etsy, Inc. This application uses the Etsy API but is not endorsed or certified by Etsy, Inc.</p>
    </main>
  );
}
