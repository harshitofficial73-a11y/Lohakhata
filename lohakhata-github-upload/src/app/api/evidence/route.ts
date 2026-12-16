import { NextRequest, NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { MemoryStore } from "@/lib/store/memory";
import { getCurrentUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** Serves evidence in local (memory) mode. In production, files are opened through signed Supabase URLs instead. */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const store = getStore();
  if (!(store instanceof MemoryStore)) return NextResponse.json({ error: "Not available in this mode" }, { status: 404 });
  const path = req.nextUrl.searchParams.get("path") ?? "";
  const file = store.readEvidence(path);
  if (!file) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(Buffer.from(file.bytes), {
    headers: { "Content-Type": file.mime, "Content-Disposition": "inline" },
  });
}
