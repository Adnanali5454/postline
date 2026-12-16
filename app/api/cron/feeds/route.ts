import { NextResponse } from "next/server"
import { errorResponse } from "@/lib/route"
import { cronAuthorized } from "@/lib/cron-auth"
import { checkAllFeeds } from "@/lib/feeds"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const maxDuration = 300

/** Turn new feed items into drafts. Call hourly with Authorization: Bearer $CRON_SECRET. */
async function handle(request: Request) {
  if (!cronAuthorized(request.headers.get("authorization"))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  try {
    return NextResponse.json({ ok: true, ...(await checkAllFeeds()) })
  } catch (err) {
    return errorResponse(err, "cron-feeds")
  }
}
export const GET = handle
export const POST = handle
