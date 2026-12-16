import { NextResponse } from "next/server"
import { z } from "zod"
import { apiKeyAuthorized } from "@/lib/api-key"
import { parseBody } from "@/lib/http"
import { createDraft, listPosts, PostInput, queuePost, schedulePost } from "@/lib/posts"
import { errorResponse } from "@/lib/route"

export const dynamic = "force-dynamic"

const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 })

const Body = PostInput.extend({
  body: z.string().min(1).max(10000),
  schedule: z.union([z.literal("next"), z.string().datetime({ offset: true })]).optional(),
})

const publicPost = (p: any) => ({
  id: p.id, status: p.status, body: p.body, scheduled_at: p.scheduled_at, published_at: p.published_at, linkedin_urn: p.linkedin_urn, created_at: p.created_at,
})

/** POST { body, notes?, tone?, source_url?, source_title?, status?: "idea" | "draft", schedule?: "next" | ISO time } */
export async function POST(request: Request) {
  if (!apiKeyAuthorized(request.headers.get("authorization"))) return unauthorized()
  const body = await parseBody(request, Body)
  if ("error" in body) return body.error
  try {
    const { schedule, ...input } = body.data
    let post = await createDraft(input)
    let schedule_error: string | null = null
    if (post && schedule) {
      // The draft is kept even when it can't be scheduled (no free slot, a check failed); the reason is returned.
      try {
        post = (schedule === "next" ? await queuePost(post.id) : await schedulePost(post.id, new Date(schedule))) ?? post
      } catch (err) {
        schedule_error = err instanceof Error ? err.message : "Could not schedule"
      }
    }
    return NextResponse.json({ post: publicPost(post), schedule_error }, { status: 201 })
  } catch (err) {
    return errorResponse(err, "api-v1-posts")
  }
}

/** GET ?status=scheduled&limit=20: recent posts, newest first. */
export async function GET(request: Request) {
  if (!apiKeyAuthorized(request.headers.get("authorization"))) return unauthorized()
  const u = new URL(request.url)
  const status = (u.searchParams.get("status") || "").split(",").filter(Boolean) as any[]
  const { posts, total } = await listPosts({ status, limit: Number(u.searchParams.get("limit")) || 20 })
  return NextResponse.json({ posts: posts.map(publicPost), total })
}
