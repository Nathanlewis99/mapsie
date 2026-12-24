import { cookies } from "next/headers";
import Link from "next/link";
import Logo from "@/components/Logo";
import { TRY_COOKIE, findTryDesign } from "@/lib/server/etsy";

export const metadata = {
  title: "Design your map before you buy on Etsy · Mapsie",
  description: "Try every map style, sticker and layout, then buy on Etsy with your design ready.",
  robots: { index: false },
};

/** Design first, buy on Etsy (lib/etsyTry.ts): where an Etsy shopper is sent before buying. */
export const dynamic = "force-dynamic";

export default async function EtsyTry() {
  // Back again? Their last saved design (remembered in this browser).
  const saved = await findTryDesign((await cookies()).get(TRY_COOKIE)?.value ?? "");
  return (
    <main className="min-h-dvh grid place-items-center px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="font-display text-3xl font-extrabold text-center"><Logo /></div>
        <div className="rounded-3xl bg-white p-7 shadow-sm space-y-5">
          <div>
            <h1 className="font-display text-3xl font-extrabold">Design your map first</h1>
            <p className="text-ink/60 mt-2 text-sm">
              Try every map style, sticker and layout, and see exactly how your map will look. There&apos;s nothing to pay here: when you&apos;re
              happy, you buy it on Etsy as usual.
            </p>
          </div>
          <ol className="text-sm text-ink/70 space-y-1.5 list-decimal pl-5">
            <li>Add the places you went, then choose a style, stickers and your title.</li>
            <li>Press <b>Save my design</b>. You&apos;ll get a short code, like MAP-7KQ2XD.</li>
            <li>Buy the map on Etsy and paste the code into the personalisation box.</li>
            <li>Your design is waiting on your order: check it and press <b>Send to print</b>.</li>
          </ol>
          {saved && (
            <div className="rounded-2xl bg-sea/10 px-4 py-3 text-sm">
              Welcome back! Your saved map is <b>{saved.code}</b>.{" "}
              <Link href={`/etsy/try/${saved.code}`} className="font-bold underline">See it and buy on Etsy</Link>
            </div>
          )}
          <Link href="/create?etsytry=1" className="block w-full rounded-full bg-coral px-5 py-3 text-center font-extrabold text-white shadow-lg shadow-coral/30">
            {saved ? "Carry on designing" : "Start designing"}
          </Link>
          <p className="text-xs text-ink/50">No account needed: your map is kept in this browser while you work, so you can come back to it.</p>
        </div>
        <p className="text-[11px] text-ink/40 text-center">The term “Etsy” is a trademark of Etsy, Inc. This application uses the Etsy API but is not endorsed or certified by Etsy, Inc.</p>
      </div>
    </main>
  );
}
