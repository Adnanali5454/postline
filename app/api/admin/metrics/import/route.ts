import { NextResponse } from "next/server"
import { z } from "zod"
import { parseBody } from "@/lib/http"
import { parseMetricsCsv } from "@/lib/metrics"
import { importMetrics } from "@/lib/posts"
import { admin } from "@/lib/route"

export const dynamic = "force-dynamic"

/** POST { csv }: update metrics of published posts, matched by the post link or URN. */
export const POST = admin("admin-metrics-import", async (request) => {
  const body = await parseBody(request, z.object({ csv: z.string().min(1).max(2_000_000) }))
  if ("error" in body) return body.error
  const parsed = parseMetricsCsv(body.data.csv)
  if (parsed.error) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const result = await importMetrics(parsed.rows)
  return NextResponse.json({ ...result, skipped: parsed.skipped })
})
