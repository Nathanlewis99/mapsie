import Link from "next/link";
import { notFound } from "next/navigation";
import Logo from "@/components/Logo";
import { getDesign } from "@/lib/server/db";
import { etsyListingUrl, findTryDesign } from "@/lib/server/etsy";
import { normalizeDesign } from "@/lib/types";
import { Preview } from "../../[orderId]/confirm/SendToPrint";
import CopyCode from "./CopyCode";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your map is saved · Mapsie", robots: { index: false } };

/** A design saved before buying on Etsy: its code, and the way to buy it (on Etsy only). */
export default async function EtsyTrySaved({ params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params;
  const hit = await findTryDesign(decodeURIComponent(raw));
  const raw0 = hit ? await getDesign(hit.designId) : null;
  if (!hit || !raw0) notFound();
  const design = normalizeDesign(raw0);
  const listing = await etsyListingUrl();
  return (
    <main className="min-h-dvh px-4 py-10">
      <div className="mx-auto w-full max-w-3xl space-y-6">
        <div className="font-display text-3xl font-extrabold text-center"><Logo /></div>
        <div className="grid gap-6 md:grid-cols-2 items-start">
          <Preview design={design} />
          <div className="rounded-3xl bg-white p-7 shadow-sm space-y-5">
            <div>
              <h1 className="font-display text-3xl font-extrabold">Your map is saved</h1>
              <p className="text-ink/60 mt-2 text-sm">Buy it on Etsy and paste this code into the personalisation box:</p>
            </div>
            <CopyCode code={hit.code} />
            <ol className="text-sm text-ink/70 space-y-1.5 list-decimal pl-5">
              <li>Open the listing on Etsy and choose your size and frame.</li>
              <li>Paste <b>{hit.code}</b> into the personalisation box (with your email), then buy as usual.</li>
              <li>We&apos;ll email you a link: your map will be waiting. Check it and press <b>Send to print</b>.</li>
            </ol>
            <p className="text-xs text-ink/50">
              Choosing a different size or frame on Etsy is fine: your map adjusts to it, and you can tweak it before it&apos;s printed. Forgot the
              code? You can enter it on your order page after you buy.
            </p>
            {listing ? (
              <a href={listing} className="block w-full rounded-full bg-coral px-5 py-3 text-center font-extrabold text-white shadow-lg shadow-coral/30">
                Buy on Etsy →
              </a>
            ) : (
              <p className="text-sm font-bold">Go back to the listing on Etsy to buy it.</p>
            )}
            <Link href={`/create?etsytry=1&d=${design.id}`} className="block text-center text-sm font-bold text-ink/60 underline hover:text-ink">
              Make changes
            </Link>
          </div>
        </div>
        <p className="text-[11px] text-ink/40 text-center">The term “Etsy” is a trademark of Etsy, Inc. This application uses the Etsy API but is not endorsed or certified by Etsy, Inc.</p>
      </div>
    </main>
  );
}
