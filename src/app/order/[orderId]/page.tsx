"use client";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import Logo from "@/components/Logo";
import { COMPANY } from "@/lib/company";
import { track } from "@/lib/track";
import { adEvent } from "@/lib/adTrack";
import { readConsent } from "@/lib/consent";

interface Status {
  status: string;
  renderFile?: string;
  renderInfo?: { width: number; height: number; dpi: number; mapDpi?: number };
  printProviderOrderId?: string;
  total: number;
  currency?: string;
  holdUntil?: string;
  canCancel?: boolean;
  refunded?: boolean;
  etsy?: boolean;
  digital?: boolean;
  test?: boolean;
  shipments?: { carrier?: string; trackingNumber?: string; trackingUrl?: string }[];
}

const STEPS = [
  { key: "paid", label: "Payment received" },
  { key: "rendering", label: "Preparing your high-resolution print file" },
  { key: "ready", label: "Final check: you can still cancel" },
  { key: "submitted", label: "Being printed" },
  { key: "shipped", label: "On its way" },
];
const RANK: Record<string, number> = { pending_payment: 0, paid: 1, rendering: 2, ready: 3, submitted: 4, shipped: 5 };
const DIGITAL_STEPS = [
  { key: "paid", label: "Payment received" },
  { key: "rendering", label: "Making your full-resolution file" },
  { key: "delivered", label: "Ready to download" },
];
const DIGITAL_RANK: Record<string, number> = { pending_payment: 0, paid: 1, rendering: 2, ready: 2, delivered: 4 };
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const FINAL = ["shipped", "failed", "cancelled"];

export default function OrderPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = use(params);
  const [o, setO] = useState<Status | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [cancelErr, setCancelErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const poll = async () => {
      let delay = 3000;
      const r = await fetch(`/api/orders/${orderId}`);
      if (r.ok) {
        const j: Status = await r.json();
        setO(j);
        if (FINAL.includes(j.status)) return;
        // Quick while the print file is being made, relaxed during the hold.
        if (j.status === "ready") delay = 20_000;
        if (j.status === "submitted") delay = 120_000; // printing takes a day or two
      }
      t = setTimeout(poll, delay);
    };
    poll();
    return () => clearTimeout(t);
  }, [orderId]);

  // Tell the ad platforms about the sale, once per order (only if the visitor agreed to ad cookies).
  useEffect(() => {
    if (!o || o.etsy || o.test || ["pending_payment", "failed", "cancelled"].includes(o.status)) return;
    const c = readConsent();
    if (!c?.ads && !c?.analytics) return;
    const key = `mapsie-conv-${orderId}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch {
      return;
    }
    adEvent({ name: "purchase", orderId, value: o.total, currency: o.currency ?? "gbp" });
  }, [o, orderId]);

  const cancel = async () => {
    setBusy(true);
    setCancelErr("");
    const r = await fetch(`/api/orders/${orderId}/cancel`, { method: "POST" });
    const j = await r.json();
    if (r.ok && j.reopened) {
      // Etsy orders: back to the editor to change the design.
      window.location.href = j.url;
      return;
    }
    if (r.ok) {
      track("order_cancelled");
      setO((x) => (x ? { ...x, status: "cancelled", refunded: j.refunded, canCancel: false } : x));
    }
    else setCancelErr(j.error ?? "Couldn't cancel. Please email us.");
    setBusy(false);
    setConfirming(false);
  };

  if (o?.status === "cancelled") {
    return (
      <main className="max-w-xl mx-auto px-6 py-14 space-y-6">
        <Link href="/" className="font-display text-2xl font-extrabold"><Logo /></Link>
        <h1 className="font-display text-4xl font-extrabold">Order cancelled</h1>
        <p className="text-ink/70">
          Order <b>{orderId}</b> won&apos;t be printed.{" "}
          {o.refunded ? "We've refunded you in full. It usually reaches your account within 5–10 working days." : "You haven't been charged for it."}
        </p>
        <Link href="/create" className="inline-block rounded-full bg-coral px-6 py-3 font-extrabold text-white">Back to your design</Link>
      </main>
    );
  }

  return (
    <main className="max-w-xl mx-auto px-6 py-14 space-y-8">
      {/* Etsy buyers aren't sent into the shop from here: their purchase belongs to Etsy */}
      {o?.etsy ? <div className="font-display text-2xl font-extrabold"><Logo /></div> : <Link href="/" className="font-display text-2xl font-extrabold"><Logo /></Link>}
      <div>
        <h1 className="font-display text-4xl font-extrabold">Thank you! 🎉</h1>
        <p className="text-ink/60 mt-2">Order <b>{orderId}</b>. {o?.digital ? "We'll email you the download link too." : "We'll email you when it ships."}</p>
      </div>

      {o?.status === "failed" ? (
        <div className="rounded-2xl bg-coral/10 p-4 font-bold text-coral-dark">
          There&apos;s a hold-up with your order on our side. We&apos;ve been alerted and are sorting it out, and we&apos;ve emailed you. You don&apos;t need to do anything: we&apos;ll email when it&apos;s on its way, and if we can&apos;t print it you&apos;ll get a full refund. Questions? {COMPANY.supportEmail}
        </div>
      ) : (
        <ol className="space-y-3">
          {(o?.digital ? DIGITAL_STEPS : STEPS).map((s, i) => {
            const rank = o ? (o.digital ? DIGITAL_RANK : RANK)[o.status] ?? 0 : 0;
            const done = rank > i + 1 || (s.key === "shipped" && o?.status === "shipped") || (s.key === "delivered" && o?.status === "delivered");
            const active = !done && rank === i + 1;
            const label =
              s.key === "ready" && o?.holdUntil ? `Final check: goes to print at ${time(o.holdUntil)}` : s.key === "paid" && o?.etsy ? "Design received" : s.label;
            return (
              <li key={s.key} className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-sm font-bold">
                <span className={`grid place-items-center w-7 h-7 rounded-full text-sm shrink-0 ${done ? "bg-sea text-white" : active ? "bg-coral/20 animate-pulse" : "bg-ink/10"}`}>
                  {done ? "✓" : i + 1}
                </span>
                {label}
              </li>
            );
          })}
        </ol>
      )}

      {!!o?.shipments?.length && (
        <div className="rounded-2xl bg-sea/10 p-4 space-y-1">
          <div className="font-extrabold">📦 Your print is on its way</div>
          {o.shipments.map((sh, i) => (
            <div key={i} className="text-sm">
              {sh.carrier ?? "Courier"}
              {sh.trackingNumber && <> · {sh.trackingNumber}</>}
              {sh.trackingUrl && (
                <>
                  {" · "}
                  <a href={sh.trackingUrl} target="_blank" rel="noreferrer" className="font-bold text-coral-dark underline">Track it</a>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {o?.canCancel && o.holdUntil && (
        <div className="rounded-2xl border-2 border-ink/10 p-4 space-y-3">
          <p className="text-sm text-ink/70">
            {o.etsy ? (
              <>Spotted a mistake? You can reopen your design and change it until <b>{time(o.holdUntil)}</b>, when your print goes to our studio.</>
            ) : (
              <>Spotted a mistake? You can cancel for a full refund until <b>{time(o.holdUntil)}</b>, when your print goes to our studio.</>
            )}
          </p>
          {confirming ? (
            <div className="flex flex-wrap gap-2">
              <button onClick={cancel} disabled={busy} className="rounded-full bg-coral-dark px-5 py-2.5 font-extrabold text-white disabled:opacity-50">
                {busy ? (o.etsy ? "Opening…" : "Cancelling…") : o.etsy ? "Yes, change my design" : "Yes, cancel and refund"}
              </button>
              <button onClick={() => setConfirming(false)} className="rounded-full border-2 border-ink/15 px-5 py-2.5 font-bold">{o.etsy ? "Keep it as it is" : "Keep my order"}</button>
            </div>
          ) : (
            <button onClick={() => setConfirming(true)} className="rounded-full border-2 border-ink/15 px-5 py-2.5 font-bold hover:border-ink/40">{o.etsy ? "Change my design" : "Cancel order"}</button>
          )}
          {cancelErr && <p className="text-sm font-bold text-coral-dark">{cancelErr}</p>}
        </div>
      )}

      {o?.digital && o.status === "delivered" && o.renderFile && (
        <a
          href={`/api/renders/${o.renderFile}?download=1`}
          className="block rounded-full bg-coral px-6 py-4 text-center text-lg font-extrabold text-white shadow-lg shadow-coral/30"
        >
          ⬇ Download your map (300 dpi PNG)
        </a>
      )}
      {o?.renderFile && (
        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-ink/50">Your print</div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/renders/${o.renderFile}`} alt="Your map print" className="w-full max-w-sm rounded-xl shadow-lg" />
          {o.renderInfo && (
            <p className="text-xs text-ink/50">
              {o.renderInfo.width} × {o.renderInfo.height} px · {o.renderInfo.dpi} dpi
              {o.printProviderOrderId && <> · print ref {o.printProviderOrderId}</>}
            </p>
          )}
        </div>
      )}
      <p className="text-sm">
        <Link href={`/support?order=${orderId}`} className="font-bold text-coral-dark underline">Need help with this order?</Link>
      </p>
      <p className="text-xs text-ink/40">Map data © OpenStreetMap contributors.</p>
    </main>
  );
}
