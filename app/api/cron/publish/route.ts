import { NextResponse } from "next/server"
import { errorResponse } from "@/lib/route"
import { cronAuthorized } from "@/lib/cron-auth"
import { runPublisher } from "@/lib/publisher"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const maxDuration = 120

/** Publish due posts. Call every 5 minutes with Authorization: Bearer $CRON_SECRET. */
async function handle(request: Request) {
  if (!cronAuthorized(request.headers.get("authorization"))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  try {
    return NextResponse.json({ ok: true, ...(await runPublisher()) })
  } catch (err) {
    return errorResponse(err, "cron-publish")
  }
}
export const GET = handle
export const POST = handle
