import { NextResponse } from "next/server"
import { z } from "zod"
import { parseBody } from "@/lib/http"
import { admin } from "@/lib/route"
import { getVoice } from "@/lib/settings"
import { suggestHashtags } from "@/lib/text"

export const dynamic = "force-dynamic"

/** POST { body }: hashtag ideas from the post's own words plus your default hashtags. Local, no AI. */
export const POST = admin("admin-hashtags", async (request) => {
  const body = await parseBody(request, z.object({ body: z.string().max(10000) }))
  if ("error" in body) return body.error
  const voice = await getVoice()
  return NextResponse.json({ hashtags: suggestHashtags(body.data.body, { always: voice.default_hashtags, limit: 6 }) })
})
