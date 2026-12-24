"use client";
import { useEffect, useState } from "react";
import { guessRegion } from "@/lib/products";

/** The Etsy listing to buy from: the US one for the US, the main one for the UK and Australia. */
export default function BuyOnEtsy({ main, us }: { main: string; us: string }) {
  const [inUs, setInUs] = useState(false);
  useEffect(() => setInUs(guessRegion() === "US"), []);
  const primary = (inUs ? us : main) || main || us;
  const other = primary === main ? us : main;
  if (!primary) return <p className="text-sm font-bold">Go back to the listing on Etsy to buy it.</p>;
  return (
    <div className="space-y-2">
      <a href={primary} className="block w-full rounded-full bg-coral px-5 py-3 text-center font-extrabold text-white shadow-lg shadow-coral/30">
        Buy on Etsy →
      </a>
      {other && other !== primary && (
        <a href={other} className="block text-center text-xs font-bold text-ink/50 underline hover:text-ink">
          {primary === us ? "Delivering to the UK or Australia? Buy here instead" : "Delivering to the US? Buy here instead"}
        </a>
      )}
    </div>
  );
}
