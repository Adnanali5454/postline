import { NextResponse } from "next/server"
import { z } from "zod"
import { parseBody } from "@/lib/http"
import { freeSlots } from "@/lib/posts"
import { admin } from "@/lib/route"
import { getSlots, getTimeZone, saveSchedule } from "@/lib/settings"

export const dynamic = "force-dynamic"

/** GET: weekly slots, time zone and the next free slot times. */
export const GET = admin("admin-schedule", async () => {
  const [slots, timezone, next] = await Promise.all([getSlots(), getTimeZone(), freeSlots(10)])
  return NextResponse.json({ slots, timezone, next_free: next.map((d) => d.toISOString()) })
})

const Body = z.object({
  timezone: z.string().min(1).max(64),
  slots: z.array(z.object({ weekday: z.number().int().min(0).max(6), minute: z.number().int().min(0).max(1439) })).max(70),
})

/** PUT { timezone, slots: [{ weekday, minute }] }: replace the weekly schedule. Scheduled posts keep their times. */
export const PUT = admin("admin-schedule", async (request) => {
  const body = await parseBody(request, Body)
  if ("error" in body) return body.error
  const saved = await saveSchedule(body.data)
  return NextResponse.json({ ...saved, next_free: (await freeSlots(10)).map((d) => d.toISOString()) })
})
