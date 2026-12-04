import Logo from "@/components/Logo";

/**
 * What a visitor sees the moment the page arrives, while the designer (and its map engine, ~1 MB)
 * loads: the editor's frame, a finished print and the "Where did you go?" card. Plain server HTML, no
 * JavaScript needed to show it; the editor removes it when it starts (data-editor-ready on <html>).
 * Phones in Instagram's and Facebook's browsers often took 5+ seconds to show anything, and half of
 * those visitors left before the map appeared.
 */
const pick = `(function(){try{var q=location.search;var i=document.getElementById("shell-print");if(i&&/vintage-heritage|style=heritage/.test(q)){i.src="/examples/heritage-edinburgh-600.webp";i.width=600;i.height=750;}else if(i&&/describe-your-trip|example=southeast-asia/.test(q)){i.src="/examples/southeast-asia-600.webp";}}catch(e){}})();`;

export default function EditorShell() {
  return (
    <div id="editor-shell" className="fixed inset-0 z-[60] flex flex-col bg-cream" aria-busy="true">
      <header className="flex items-center justify-between gap-3 px-3 sm:px-6 h-14 sm:h-16 border-b border-ink/10 bg-cream shrink-0">
        <span className="font-display text-xl sm:text-2xl font-extrabold tracking-tight shrink-0"><Logo /></span>
        <span className="h-10 sm:h-11 rounded-full bg-coral/50 px-6 grid place-items-center text-sm sm:text-base font-extrabold text-white">Order</span>
      </header>
      <div className="relative flex-1 min-h-0 grid place-items-center bg-[radial-gradient(circle_at_30%_20%,#fff_0%,#f1e8da_70%)] overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img id="shell-print" suppressHydrationWarning src="/examples/route-66-600.webp" width={600} height={450} alt="A finished Mapsie travel map print" fetchPriority="high" className="max-h-[70%] max-w-[92%] w-auto h-auto object-contain rounded-xl shadow-xl opacity-90" />
        <script dangerouslySetInnerHTML={{ __html: pick }} />
        <div className="absolute inset-x-3 bottom-6 mx-auto max-w-sm rounded-3xl bg-white/95 p-5 shadow-2xl text-center">
          <div className="font-display text-xl sm:text-2xl font-extrabold">Where did you go?</div>
          <p className="mt-1 text-sm text-ink/60">Add your stops and we&apos;ll draw your route. It takes about a minute.</p>
          <div className="mt-4 flex items-center justify-center gap-2 text-sm font-bold text-ink/50">
            <span className="w-4 h-4 rounded-full border-2 border-coral/30 border-t-coral animate-spin" aria-hidden />
            Opening the map designer…
          </div>
        </div>
      </div>
    </div>
  );
}
