import { NextResponse } from "next/server"
import { checkFeed, listFeeds } from "@/lib/feeds"
import { adminById, notFound } from "@/lib/route"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const maxDuration = 120

export const POST = adminById("admin-feed-check", async (id) => {
  const feed = (await listFeeds()).find((f) => f.id === id)
  if (!feed) return notFound()
  const check = await checkFeed(feed)
  return NextResponse.json({ check, feed: (await listFeeds()).find((f) => f.id === id) })
})
