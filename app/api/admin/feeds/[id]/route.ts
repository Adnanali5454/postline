import { NextResponse } from "next/server"
import { deleteFeed, FeedInput, updateFeed } from "@/lib/feeds"
import { parseBody } from "@/lib/http"
import { adminById, notFound } from "@/lib/route"

export const dynamic = "force-dynamic"

export const PATCH = adminById("admin-feed", async (id, request) => {
  const body = await parseBody(request, FeedInput.omit({ url: true }).partial())
  if ("error" in body) return body.error
  const feed = await updateFeed(id, body.data)
  return feed ? NextResponse.json({ feed }) : notFound()
})

export const DELETE = adminById("admin-feed", async (id) => ((await deleteFeed(id)) ? NextResponse.json({ ok: true }) : notFound()))
