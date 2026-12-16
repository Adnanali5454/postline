import { NextResponse } from "next/server"
import { parseBody } from "@/lib/http"
import { createDraft, listPosts, PostInput, STATUSES, type PostStatus } from "@/lib/posts"
import { admin } from "@/lib/route"

export const dynamic = "force-dynamic"

/** GET ?status=draft,idea&q=&limit=&offset=&order=scheduled|published|updated */
export const GET = admin("admin-posts", async (request) => {
  const u = new URL(request.url)
  const status = (u.searchParams.get("status") || "").split(",").filter((s): s is PostStatus => (STATUSES as readonly string[]).includes(s))
  const order = u.searchParams.get("order")
  return NextResponse.json(
    await listPosts({
      status,
      q: u.searchParams.get("q") || undefined,
      limit: Number(u.searchParams.get("limit")) || 50,
      offset: Number(u.searchParams.get("offset")) || 0,
      order: order === "scheduled" || order === "published" ? order : "updated",
    }),
  )
})

export const POST = admin("admin-posts", async (request) => {
  const body = await parseBody(request, PostInput)
  if ("error" in body) return body.error
  return NextResponse.json({ post: await createDraft(body.data) }, { status: 201 })
})
