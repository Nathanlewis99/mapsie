"use client";
import { useState } from "react";

export default function CopyCode({ code }: { code: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      onClick={() => navigator.clipboard?.writeText(code).then(() => setDone(true), () => {})}
      className="w-full rounded-2xl border-2 border-dashed border-coral/50 bg-coral/5 px-4 py-3 text-center"
      title="Copy the code"
    >
      <div className="font-display text-3xl font-extrabold tracking-wider select-all">{code}</div>
      <div className="text-xs font-bold text-coral-dark mt-1">{done ? "Copied ✓" : "Tap to copy"}</div>
    </button>
  );
}
