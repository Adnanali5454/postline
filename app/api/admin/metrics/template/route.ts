import { NextResponse } from "next/server"
import { toCsv } from "@/lib/csv"
import { sql } from "@/lib/db"
import { admin } from "@/lib/route"
import { linkedinPostUrl } from "@/lib/text"

export const dynamic = "force-dynamic"

/** GET: a CSV of published posts with their links and current numbers, to fill in and import again. */
export const GET = admin("admin-metrics-template", async () => {
  const rows = await sql`
    SELECT linkedin_urn, published_at, left(regexp_replace(body, '[[:space:]]+', ' ', 'g'), 80) AS excerpt, impressions, reactions, comments, reposts, clicks
    FROM posts WHERE status = 'published' AND linkedin_urn IS NOT NULL ORDER BY published_at DESC LIMIT 1000`
  const csv = toCsv(
    ["url", "published", "excerpt", "impressions", "reactions", "comments", "reposts", "clicks"],
    rows.map((r) => [linkedinPostUrl(r.linkedin_urn) ?? r.linkedin_urn, new Date(r.published_at).toISOString().slice(0, 10), r.excerpt, r.impressions, r.reactions, r.comments, r.reposts, r.clicks]),
  )
  return new NextResponse(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="postline-metrics.csv"', "Cache-Control": "no-store" },
  })
})
