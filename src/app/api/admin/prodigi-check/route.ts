import { NextResponse } from "next/server";
import { checkProdigiCatalogue } from "@/lib/server/prodigiCheck";

// Admin tool: checks every option we sell against Prodigi's live catalogue (see prodigiCheck.ts).
export async function GET() {
  try {
    return NextResponse.json(await checkProdigiCatalogue());
  } catch (e) {
    return NextResponse.json({ error: String(e instanceof Error ? e.message : e) }, { status: 400 });
  }
}
