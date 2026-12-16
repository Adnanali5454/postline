import { NextResponse } from "next/server"
import { addFeed, checkFeed, FeedInput, listFeeds } from "@/lib/feeds"
import { parseBody } from "@/lib/http"
import { admin } from "@/lib/route"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const maxDuration = 120

export const GET = admin("admin-feeds", async () => NextResponse.json({ feeds: await listFeeds() }))

/** POST { url, tone?, use_ai?, active? }: add a feed and check it once straight away. */
export const POST = admin("admin-feeds", async (request) => {
  const body = await parseBody(request, FeedInput)
  if ("error" in body) return body.error
  const feed = await addFeed(body.data)
  const check = await checkFeed(feed)
  return NextResponse.json({ feed: (await listFeeds()).find((f) => f.id === feed.id), check }, { status: 201 })
})
