import { NextResponse } from "next/server"
import { publishNow } from "@/lib/publisher"
import { adminById, notFound } from "@/lib/route"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

/** POST: publish this post to LinkedIn right now. */
export const POST = adminById("admin-publish", async (id) => {
  const { post, outcome } = await publishNow(id)
  if (!post) return notFound()
  return NextResponse.json({ post, outcome }, { status: outcome === "published" ? 200 : 502 })
})
