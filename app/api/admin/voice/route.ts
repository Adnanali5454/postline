import { NextResponse } from "next/server"
import { aiProvider } from "@/lib/ai"
import { parseBody } from "@/lib/http"
import { admin } from "@/lib/route"
import { getVoice, saveVoice, Voice } from "@/lib/settings"

export const dynamic = "force-dynamic"

export const GET = admin("admin-voice", async () => NextResponse.json({ voice: await getVoice(), provider: aiProvider() }))

export const PUT = admin("admin-voice", async (request) => {
  const body = await parseBody(request, Voice)
  if ("error" in body) return body.error
  return NextResponse.json({ voice: await saveVoice(body.data), provider: aiProvider() })
})
