import { NextResponse } from "next/server";
import { PHOTO_TYPES, storePhoto } from "@/lib/server/db";
import { clientIp, limit, sameOrigin, tooMany } from "@/lib/server/rateLimit";
import { publicUrl } from "@/lib/server/urls";

const MAX = 4_000_000;
// The first bytes of each picture type we take, so only real pictures are kept.
const looksLike = (mime: string, b: Uint8Array) =>
  mime === "image/jpeg" ? b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
  : mime === "image/png" ? b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
  : mime === "image/webp" ? String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP"
  : false;

/** A photo for someone's map (the picture itself as the body). Returns the link the design keeps instead of the picture. */
export async function POST(req: Request) {
  if (!sameOrigin(req, publicUrl())) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  if (!limit("photo", clientIp(req), 60, 60 * 60_000)) return tooMany("You've added a lot of photos in the last hour. Please try again later.", 600);
  const mime = (req.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!(PHOTO_TYPES as readonly string[]).includes(mime)) return NextResponse.json({ error: "Please use a JPEG, PNG or WebP photo" }, { status: 415 });
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length > MAX) return NextResponse.json({ error: "Photo too large" }, { status: 413 });
  if (bytes.length < 16 || !looksLike(mime, bytes)) return NextResponse.json({ error: "That doesn't look like a photo" }, { status: 400 });
  const url = await storePhoto(mime, Buffer.from(bytes).toString("base64"));
  return NextResponse.json({ url });
}
