import { NextResponse } from "next/server"
import { parseBody } from "@/lib/http"
import { deletePost, getPost, PostPatch, updatePost } from "@/lib/posts"
import { adminById, notFound } from "@/lib/route"
import { lintPost } from "@/lib/text"

export const dynamic = "force-dynamic"

export const GET = adminById("admin-post", async (id) => {
  const post = await getPost(id)
  return post ? NextResponse.json({ post, issues: lintPost(post.body, { hasImage: !!post.image }) }) : notFound()
})

export const PUT = adminById("admin-post", async (id, request) => {
  const body = await parseBody(request, PostPatch)
  if ("error" in body) return body.error
  const post = await updatePost(id, body.data)
  return post ? NextResponse.json({ post, issues: lintPost(post.body, { hasImage: !!post.image }) }) : notFound()
})

export const DELETE = adminById("admin-post", async (id) => ((await deletePost(id)) ? NextResponse.json({ ok: true }) : notFound()))
