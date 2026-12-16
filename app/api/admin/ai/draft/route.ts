import { NextResponse } from "next/server"
import { z } from "zod"
import { aiProvider, draftPosts, fetchArticle, type Source } from "@/lib/ai"
import { BlockedHostError } from "@/lib/fetch-safe"
import { parseBody } from "@/lib/http"
import { rateLimit } from "@/lib/rate-limit"
import { admin } from "@/lib/route"
import { getVoice, TONES } from "@/lib/settings"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const maxDuration = 120

const Body = z.object({
  from: z.enum(["text", "url"]),
  input: z.string().trim().min(3).max(20000),
  tones: z.array(z.enum(TONES)).min(1).max(5).default(["professional"]),
})

/** POST { from: "text" | "url", input, tones[] } → one draft per tone. Nothing is saved until you pick one. */
export const POST = admin("admin-ai-draft", async (request) => {
  if (!(await rateLimit("ai-draft", 30, 10 * 60_000)).success) return NextResponse.json({ error: "Too many drafts at once. Wait a few minutes." }, { status: 429 })
  const body = await parseBody(request, Body)
  if ("error" in body) return body.error
  let source: Source
  if (body.data.from === "url") {
    try {
      const a = await fetchArticle(body.data.input)
      if (a.text.length < 40) return NextResponse.json({ error: "That page has too little readable text. Paste the text instead." }, { status: 400 })
      source = { kind: "article", title: a.title, text: a.text, url: a.url }
    } catch (err) {
      if (err instanceof BlockedHostError) return NextResponse.json({ error: err.message }, { status: 400 })
      throw Object.assign(new Error(`Could not read that page: ${err instanceof Error ? err.message : "unknown error"}`), { status: 400 })
    }
  } else source = { kind: "text", text: body.data.input }
  const drafts = await draftPosts(source, body.data.tones, await getVoice())
  return NextResponse.json({ drafts, provider: aiProvider(), source: { title: source.title ?? null, url: source.url ?? null } })
})
