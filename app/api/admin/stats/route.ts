import { NextResponse } from "next/server"
import { aiProvider } from "@/lib/ai"
import { connectionStatus } from "@/lib/connection"
import { listFeeds } from "@/lib/feeds"
import { isMailConfigured } from "@/lib/mailer"
import { freeSlots } from "@/lib/posts"
import { admin } from "@/lib/route"
import { getSlots } from "@/lib/settings"
import { overview } from "@/lib/stats"

export const dynamic = "force-dynamic"

export const GET = admin("admin-stats", async () => {
  const [stats, connection, slots, feeds, next] = await Promise.all([overview(), connectionStatus(), getSlots(), listFeeds(), freeSlots(1)])
  return NextResponse.json({
    ...stats,
    next_free_slot: next[0]?.toISOString() ?? null,
    setup: {
      linkedin: connection.state,
      linkedin_days_left: connection.days_left,
      slots: slots.length,
      ai: aiProvider(),
      cron: (process.env.CRON_SECRET || "").length >= 16,
      alerts: !!process.env.ALERT_EMAIL && isMailConfigured(),
      feeds: feeds.filter((f) => f.active).length,
    },
  })
})
