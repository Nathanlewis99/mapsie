"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** Designed the map before buying but didn't put the code on the Etsy order: add it here. */
export default function ClaimCode({ orderId, k }: { orderId: string; k: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="block w-full text-center text-sm font-bold text-ink/60 underline hover:text-ink">
        Already designed your map? Use your code
      </button>
    );
  const claim = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await fetch(`/api/etsy/orders/${orderId}/claim`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ k, code }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(j.error ?? "Something went wrong. Please try again.");
    router.refresh();
  };
  return (
    <form onSubmit={claim} className="space-y-2">
      <label className="block text-sm font-bold" htmlFor="try-code">Your code</label>
      <div className="flex gap-2">
        <input id="try-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="MAP-7KQ2XD" autoCapitalize="characters" className="min-w-0 flex-1 rounded-full border border-ink/20 px-4 py-2 uppercase tracking-wider" />
        <button disabled={busy || code.trim().length < 6} className="rounded-full bg-ink px-4 py-2 font-extrabold text-white disabled:opacity-40">{busy ? "…" : "Use it"}</button>
      </div>
      {error && <p className="text-sm text-coral-dark">{error}</p>}
    </form>
  );
}
