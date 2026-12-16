import { NextResponse } from "next/server"
import { duplicatePost } from "@/lib/posts"
import { adminById, notFound } from "@/lib/route"

export const dynamic = "force-dynamic"

export const POST = adminById("admin-duplicate", async (id) => {
  const post = await duplicatePost(id)
  return post ? NextResponse.json({ post }, { status: 201 }) : notFound()
})
