/**
 * Customers' photos are kept on our side (/api/photos) and the design holds only a link, so a map with
 * photos stays small: quick to save, undo and edit on a phone. A 1600px photo as data in the design was
 * over 1MB, and every edit copied it around.
 */
export async function uploadPhoto(blob: Blob): Promise<string | null> {
  try {
    const r = await fetch("/api/photos", { method: "POST", headers: { "content-type": blob.type }, body: blob });
    if (!r.ok) return null;
    const { url } = (await r.json()) as { url?: string };
    return typeof url === "string" && url.startsWith("/api/photos/") ? url : null;
  } catch {
    return null;
  }
}

export const isInlinePhoto = (src: string | undefined) => !!src && src.startsWith("data:image/");

/** Photos still held as data in the design (older maps, or an upload that failed), each sent up once per page. */
const sending = new Set<string>();
const inFlight = new Set<string>();
/** Still on its way up: the draft save waits for the link rather than sending the picture itself. */
export const photosInFlight = () => inFlight.size > 0;
export async function sendInlinePhoto(src: string): Promise<string | null> {
  if (sending.has(src)) return null;
  sending.add(src);
  inFlight.add(src);
  try {
    const blob = await (await fetch(src)).blob();
    const url = await uploadPhoto(blob);
    if (!url) sending.delete(src);
    return url;
  } catch {
    sending.delete(src);
    return null;
  } finally {
    inFlight.delete(src);
  }
}
