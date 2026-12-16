import { NextResponse } from "next/server"
import { z } from "zod"
import { parseBody } from "@/lib/http"
import { queuePost, schedulePost, unschedulePost } from "@/lib/posts"
import { adminById, notFound } from "@/lib/route"

export const dynamic = "force-dynamic"

const Body = z.union([z.object({ at: z.string().datetime({ offset: true }) }), z.object({ next: z.literal(true) })])

/** POST { at: ISO time } to schedule at that time, or { next: true } for the next free slot. */
export const POST = adminById("admin-schedule", async (id, request) => {
  const body = await parseBody(request, Body)
  if ("error" in body) return body.error
  const post = "at" in body.data ? await schedulePost(id, new Date(body.data.at)) : await queuePost(id)
  return post ? NextResponse.json({ post }) : notFound()
})

/** DELETE: take it off the calendar; it goes back to drafts. */
export const DELETE = adminById("admin-schedule", async (id) => {
  const post = await unschedulePost(id)
  return post ? NextResponse.json({ post }) : notFound()
})
