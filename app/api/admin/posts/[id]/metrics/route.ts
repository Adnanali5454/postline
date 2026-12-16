import { NextResponse } from "next/server"
import { z } from "zod"
import { parseBody } from "@/lib/http"
import { updateMetrics } from "@/lib/posts"
import { adminById, notFound } from "@/lib/route"

export const dynamic = "force-dynamic"

const Count = z.number().int().min(0).max(1_000_000_000).nullable().optional()
const Body = z.object({ impressions: Count, reactions: Count, comments: Count, reposts: Count, clicks: Count }).strict()

/** PUT { impressions?, reactions?, comments?, reposts?, clicks? }: numbers from LinkedIn's analytics. */
export const PUT = adminById("admin-metrics", async (id, request) => {
  const body = await parseBody(request, Body)
  if ("error" in body) return body.error
  const post = await updateMetrics(id, body.data)
  return post ? NextResponse.json({ post }) : notFound()
})
