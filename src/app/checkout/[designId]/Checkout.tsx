"use client";
import { useEffect, useRef, useState } from "react";
import Logo from "@/components/Logo";
import Link from "next/link";
import dynamic from "next/dynamic";
import type { Design } from "@/lib/types";
import { DIGITAL_PRICE, PRODUCTS, describeOptions, getProduct, getRegion, guessRegion, itemPrice, money, priceLines, REGIONS, SHIPPING, type PrintOptions, type RegionId, type ShippingId } from "@/lib/products";
import OpenInBrowser from "@/components/editor/OpenInBrowser";
import PrintOptionsPicker from "@/components/PrintOptionsPicker";
import ChristmasBanner from "@/components/ChristmasBanner";
import { RealPhoto } from "@/components/RealPrints";
import { sizeNote } from "@/lib/legibility";
import { attribution, track, trackEach, trackLeave, visitId } from "@/lib/track";
import { countdown, myOffer, type MyOffer } from "@/lib/offers";
import { adEvent } from "@/lib/adTrack";

const FramedPoster = dynamic(() => import("@/components/FramedPoster"), { ssr: false });
import { posterWidthFor } from "@/lib/frameSize";
const WallPreview = dynamic(() => import("@/components/WallPreview"), { ssr: false });

function storedRegion(): RegionId {
  try {
    return JSON.parse(localStorage.getItem("mapsie-design") ?? "{}").state?.region ?? guessRegion();
  } catch {
    return guessRegion();
  }
}

export default function Checkout({ design: saved }: { design: Design }) {
  // Size, frame and paper can still be changed here; the preview follows.
  const [opts, setOpts] = useState<Required<PrintOptions>>({ format: saved.format ?? "print", productId: saved.productId, frame: saved.frame, paper: saved.paper, mount: saved.mount, glaze: saved.glaze });
  const design = { ...saved, ...opts };
  const [showOptions, setShowOptions] = useState(false);
  const [region, setRegion] = useState<RegionId>("GB");
  const [shipping, setShipping] = useState<ShippingId>("standard");
  // Phones open on the close-up (on the wall, an A4 print is a speck on a phone screen); computers on the wall.
  const [view, setView] = useState<"print" | "wall" | "real">("wall");
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const p = window.innerWidth < 1024;
    setPhone(p);
    if (p) setView("print");
  }, []);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [digitalOk, setDigitalOk] = useState(false);
  // Opt-in (unticked): one email with a link back here if they don't finish.
  const [followUp, setFollowUp] = useState(false);
  useEffect(() => {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return;
    const t = setTimeout(() => {
      fetch("/api/checkout/followup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ designId: saved.id, email, on: followUp }) }).catch(() => {});
    }, 800);
    return () => clearTimeout(t);
  }, [followUp, email, saved.id]);
  const [err, setErr] = useState("");
  useEffect(() => setRegion(storedRegion()), []);
  // A personal "Save your map" code from this browser, ticking down; applied for them at payment.
  // Checked each second, but the page (with its map preview) only redraws when the code changes;
  // the countdown ticks by itself (OfferClock).
  const [offer, setOffer] = useState<MyOffer | null>(null);
  useEffect(() => {
    const check = () => setOffer((was) => {
      const now = myOffer();
      return was?.code === now?.code && was?.expiresAt === now?.expiresAt ? was : now;
    });
    check();
    const t = setInterval(check, 1000);
    return () => clearInterval(t);
  }, []);
  // A code typed into "Have a code?": an admin at-cost code (priced by the server, admin with 2FA only)
  // or a Stripe promotion code (applied on the payment page). ?test=CODE fills it in too.
  const [code, setCode] = useState<{ code: string; kind: "cost" | "promo" } | null>(null);
  const [codeOpen, setCodeOpen] = useState(false);
  const [codeText, setCodeText] = useState("");
  const [codeErr, setCodeErr] = useState("");
  const [codeBusy, setCodeBusy] = useState(false);
  const applyCode = async (text: string) => {
    if (!text.trim()) return;
    setCodeBusy(true);
    setCodeErr("");
    const r = await fetch("/api/checkout/code", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: text }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setCodeBusy(false);
    if (!r?.ok) return setCodeErr(j.error ?? "Couldn't check that code. Please try again.");
    setCode({ code: j.code, kind: j.kind });
    setCodeOpen(false);
    track("code_applied", { kind: j.kind });
  };
  useEffect(() => {
    const t = new URLSearchParams(location.search).get("test");
    if (t) (setCodeOpen(true), setCodeText(t), applyCode(t));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const paid = useRef(false);
  const leaveState = useRef<Record<string, string | number | boolean>>({});
  useEffect(() => trackLeave("checkout_leave", () => (paid.current ? { paid: true } : leaveState.current)), []);
  useEffect(() => {
    track("checkout_view");
    // Came back from Stripe's payment page without paying.
    if (new URLSearchParams(location.search).get("back")) trackEach("stripe_back", { at: "stripe" });
  }, []);
  // For the ad platforms (only sent with consent): someone started checking out.
  useEffect(() => {
    const t = setTimeout(() => adEvent({ name: "begin_checkout", value: itemPrice({ ...saved, format: saved.format ?? "print" }, storedRegion()), currency: getRegion(storedRegion()).currency }), 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Signed-in customers: fill in their email.
  useEffect(() => {
    fetch("/api/auth/me").then((r) => r.json()).then((j) => j.user?.email && setEmail((e) => e || j.user.email)).catch(() => {});
  }, []);

  const ship = SHIPPING.find((s) => s.id === shipping)!;
  const item = itemPrice(design, region);
  const lines = priceLines(design, region);
  const digital = opts.format === "digital";
  const total = item + (digital ? 0 : ship.price[region]);
  leaveState.current = { size: opts.productId, framed: opts.frame !== "none", digital, region, emailed: !!email, options: showOptions, offer: !!offer, total };

  const guarantee = digital
    ? "📩 Your file is emailed to you a few minutes after you pay."
    : `🚚 ${ship.label}, ${ship.detail}. Arrives damaged or misprinted? We reprint it free or refund you.`;
  // The phone's Pay bar: if the digital file still needs its box ticked, take them to it instead.
  const digitalBox = useRef<HTMLDivElement>(null);
  const payFromBar = () => {
    track("pay_bar", { digital });
    if (digital && !digitalOk) return digitalBox.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    pay();
  };

  const pay = async () => {
    track("pay_click", { region, framed: opts.frame !== "none", size: opts.productId });
    paid.current = true;
    setBusy(true);
    setErr("");
    const r = await fetch("/api/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ designId: saved.id, email, shipping, region, options: opts, visitId: visitId(), attribution: attribution(), offerCode: code?.code || offer?.code, codeEntered: !!code }) });
    const j = await r.json();
    if (!r.ok) return (paid.current = false), setErr(j.error ?? "Something went wrong"), setBusy(false);
    window.location.href = j.url;
  };

  return (
    <div className="min-h-dvh">
      <ChristmasBanner />
      <header className="max-w-6xl mx-auto px-6 py-4 flex justify-between items-center">
        <Link href="/" className="font-display text-2xl font-extrabold"><Logo /></Link>
        <Link href="/create" className="text-sm font-bold text-ink/60 hover:text-ink">← Back to editing</Link>
      </header>
      {/* Facebook's and Instagram's browsers don't offer Apple Pay or saved cards: offer the phone's own browser. */}
      <OpenInBrowser inline save={async () => null} why={{ ios: "Apple Pay works in Safari. Open this page there?", android: "Paying is smoother in Chrome. Open this page there?" }} />
      <main className="max-w-6xl mx-auto px-4 sm:px-6 pb-32 lg:pb-16 grid lg:grid-cols-[1.3fr_1fr] gap-6 lg:gap-10 items-start">
        <div className="space-y-3">
          <div className="flex gap-1 rounded-full bg-sand/70 p-1 w-fit">
            {(digital ? (["wall", "print"] as const) : (["wall", "print", "real"] as const)).map((v) => (
              <button key={v} onClick={() => setView(v)} className={`rounded-full px-3 sm:px-4 py-1.5 text-sm font-extrabold ${view === v ? "bg-white shadow-sm" : "text-ink/50"}`}>
                {v === "wall" ? "🛋️ On the wall" : v === "print" ? "🖼️ Close up" : "📸 A real one"}
              </button>
            ))}
          </div>
          {view === "real" && !digital ? (
            <figure className="rounded-3xl bg-sand/70 p-3 sm:p-4">
              <RealPhoto i={0} eager className="w-full rounded-2xl" sizes="(min-width: 1024px) 55vw, 100vw" />
              <figcaption className="px-2 pt-3 text-sm text-ink/60">A real Mapsie print as it arrived: A2, brown frame, white mount.</figcaption>
            </figure>
          ) : view === "wall" ? (
            <WallPreview key={`${opts.productId}-${opts.frame}-${opts.mount}`} design={design} />
          ) : (
            <div className="grid place-items-center rounded-3xl bg-sand/70 p-5 sm:p-8">
              <FramedPoster key={`${opts.productId}-${opts.frame}-${opts.mount}`} design={design} width={Math.min(design.view.refWidth, posterWidthFor(design, Math.min(420, phone ? Math.round(window.innerWidth * 0.62) : 420)))} />
            </div>
          )}
        </div>
        <div className="space-y-6">
          <div>
            <h1 className="font-display text-4xl font-extrabold">Nearly yours!</h1>
            <p className="text-ink/60 mt-2">{digital ? "A full-resolution file of your map, ready to print anywhere you like." : design.frame !== "none" ? "Framed and ready to hang." : "Printed on thick art paper and shipped in a sturdy tube."}</p>
          </div>
          <div className="rounded-3xl bg-white p-5 shadow-sm space-y-1">
            <div className="font-bold truncate">{design.title}</div>
            <div className="text-sm text-ink/50">{describeOptions(design)} · {design.stops.length} stops</div>
            <div className="pt-2 space-y-1">
              {lines.map((l) => (
                <div key={l.label} className="flex justify-between text-sm font-bold"><span>{l.label}</span><span>{money(region, l.amount)}</span></div>
              ))}
            </div>
            {code ? (
              <div className={`mt-2 flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm font-extrabold ${code.kind === "cost" ? "bg-ink/10" : "bg-coral/10 text-coral-dark"}`}>
                <span>{code.kind === "cost" ? `🧾 ${code.code}: charged at cost on the payment page` : `✓ ${code.code} applied: taken off on the payment page`}</span>
                <button onClick={() => (setCode(null), setCodeText(""))} className="text-xs font-bold underline opacity-70 hover:opacity-100">Remove</button>
              </div>
            ) : codeOpen ? (
              <form onSubmit={(e) => (e.preventDefault(), applyCode(codeText))} className="mt-2 space-y-1">
                <div className="flex gap-2">
                  <input
                    autoFocus
                    value={codeText}
                    onChange={(e) => (setCodeText(e.target.value), setCodeErr(""))}
                    placeholder="Code"
                    aria-label="Discount or gift code"
                    autoCapitalize="characters"
                    autoComplete="off"
                    className="min-w-0 flex-1 rounded-xl border-2 border-ink/10 bg-white px-3 py-2 text-sm font-bold uppercase outline-none focus:border-coral"
                  />
                  <button disabled={codeBusy || !codeText.trim()} className="rounded-xl bg-ink px-4 py-2 text-sm font-bold text-white disabled:opacity-40">{codeBusy ? "…" : "Apply"}</button>
                </div>
                {codeErr && <p className="text-xs font-bold text-red-600">{codeErr}</p>}
              </form>
            ) : offer && (
              <div className="mt-2 flex justify-between rounded-xl bg-coral/10 px-3 py-2 text-sm font-extrabold text-coral-dark">
                <span>⏱️ Your {offer.pct}% off ({offer.code}) is applied at payment</span>
                <span className="tabular-nums"><OfferClock offer={offer} /></span>
              </div>
            )}
            {!code && !codeOpen && (
              <button onClick={() => setCodeOpen(true)} className="mt-1 text-xs font-bold text-ink/50 underline hover:text-ink">Have a code?</button>
            )}
            <div className="pt-3 -mx-1 flex gap-1.5 overflow-x-auto pb-1" role="radiogroup" aria-label="Size">
              {PRODUCTS.filter((x) => !x.more).map((x) => {
                const on = !digital && opts.productId === x.id;
                return (
                  <button
                    key={x.id}
                    role="radio"
                    aria-checked={on}
                    onClick={() => (track("checkout_size", { size: x.id }), setOpts((o) => ({ ...o, format: "print", productId: x.id, ...(getProduct(x.id).unframed ? { frame: "none" as const } : {}) })))}
                    className={`shrink-0 rounded-xl border-2 px-2.5 py-1.5 text-left leading-tight ${on ? "border-coral bg-coral/10" : "border-ink/10 bg-white"}`}
                  >
                    <span className="block text-xs font-extrabold">{x.label}</span>
                    <span className="block text-[11px] font-bold text-ink/50">{money(region, x.price[region])}</span>
                  </button>
                );
              })}
              <button
                role="radio"
                aria-checked={digital}
                onClick={() => (track("checkout_size", { size: "digital" }), setOpts((o) => ({ ...o, format: "digital" })))}
                className={`shrink-0 rounded-xl border-2 px-2.5 py-1.5 text-left leading-tight ${digital ? "border-coral bg-coral/10" : "border-ink/10 bg-white"}`}
              >
                <span className="block text-xs font-extrabold">Digital file</span>
                <span className="block text-[11px] font-bold text-ink/50">{money(region, DIGITAL_PRICE[region])}</span>
              </button>
            </div>
            <button onClick={() => setShowOptions((v) => !v)} className="pt-2 text-sm font-extrabold text-coral-dark">
              {showOptions ? "Done ✓" : digital ? "More sizes" : design.frame === "none" ? "🖼️ Add a frame, or choose the paper" : "Change frame, mount or paper"}
            </button>
          </div>
          {showOptions && (
            <div className="rounded-3xl bg-cream border border-ink/5 p-4">
              <PrintOptionsPicker value={opts} onChange={(patch) => setOpts((o) => ({ ...o, ...patch }))} region={region} sizeNote={(id) => sizeNote(design, id)} />
            </div>
          )}
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-ink/50">Deliver to</div>
            <div className="flex flex-wrap gap-2">
              {REGIONS.map((r) => (
                <button key={r.id} onClick={() => setRegion(r.id)} className={`rounded-full px-3 py-1.5 text-sm font-bold border-2 ${region === r.id ? "border-coral bg-coral text-white" : "border-ink/10 bg-white"}`}>
                  {r.flag} {r.label}
                </button>
              ))}
            </div>
          </div>
          {!digital && <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-ink/50">Delivery</div>
            {SHIPPING.map((s) => (
              <button key={s.id} onClick={() => setShipping(s.id)} className={`w-full flex justify-between items-center rounded-2xl border-2 bg-white px-4 py-3 ${shipping === s.id ? "border-coral" : "border-ink/10"}`}>
                <span className="text-left"><span className="font-bold block">{s.label}</span><span className="text-sm text-ink/50">{s.detail}</span></span>
                <span className="font-extrabold">{s.price[region] ? money(region, s.price[region]) : "Free"}</span>
              </button>
            ))}
          </div>}
          {digital && (
            <div ref={digitalBox} className="rounded-2xl bg-sea/10 px-4 py-3 text-sm space-y-2">
              <p><b>Digital file:</b> your map as a 300 dpi PNG, ready to print anywhere. We email you the download link a few minutes after you pay.</p>
              <label className="flex items-start gap-2">
                <input type="checkbox" checked={digitalOk} onChange={(e) => setDigitalOk(e.target.checked)} className="mt-1 accent-coral" />
                <span>I want my file made and delivered straight away, and understand I lose my right to cancel once it&apos;s delivered.</span>
              </label>
            </div>
          )}
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-ink/50 mb-2">{digital ? "Email for your download link" : "Email for updates"}</div>
            <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="you@example.com" className="w-full rounded-2xl border-2 border-ink/10 bg-white px-4 py-3 font-semibold outline-none focus:border-coral" />
            <label className="mt-2 flex items-start gap-2 text-sm text-ink/60">
              <input type="checkbox" checked={followUp} onChange={(e) => (setFollowUp(e.target.checked), e.target.checked && track("followup_optin"))} className="mt-1 accent-coral" />
              <span>Not ready yet? Email me a link back to my map if I don&apos;t finish. Just one email, an hour from now.</span>
            </label>
          </div>
          {err && <div className="text-coral-dark font-bold">{err}</div>}
          <button onClick={pay} disabled={busy || (digital && !digitalOk)} className="w-full rounded-full bg-coral py-4 text-lg font-extrabold text-white shadow-lg shadow-coral/30 hover:bg-coral-dark disabled:opacity-50">
            {busy ? "One moment…" : code?.kind === "cost" ? "Pay at cost" : `Pay ${money(region, total)}`}
          </button>
          <p className="text-xs text-center text-ink/70 font-bold">{guarantee}</p>
          <p className="text-xs text-center text-ink/50 font-bold">Got a discount code or gift card? Add it on the next page.</p>
          <p className="text-xs text-center text-ink/40">Secure payment by Stripe · {digital ? "Instant digital delivery by email" : `Printed locally in ${getRegion(region).label} · Made to order`}</p>
        </div>
      </main>
      {/* Phones: the price and Pay always in reach. */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-ink/10 bg-cream/95 backdrop-blur px-4 pt-2 pb-[max(0.6rem,env(safe-area-inset-bottom))]">
        <button onClick={payFromBar} disabled={busy} className="w-full rounded-full bg-coral py-3.5 text-lg font-extrabold text-white shadow-lg shadow-coral/30 disabled:opacity-50">
          {busy ? "One moment…" : code?.kind === "cost" ? "Pay at cost" : `Pay ${money(region, total)}`}
        </button>
        <p className="mt-1 text-center text-[11px] font-bold text-ink/50 truncate">{digital ? "Emailed in minutes · Secure payment by Stripe" : `${ship.label} · ${ship.detail} · Free reprint if damaged`}</p>
      </div>
    </div>
  );
}

/** The time left on their code, ticking by itself so the page around it isn't redrawn each second. */
function OfferClock({ offer }: { offer: MyOffer }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return <>{countdown(offer)}</>;
}
