import crypto from "crypto"
import { cookies } from "next/headers"
import { NextResponse } from "next/server"
import { isAdmin } from "@/lib/admin-auth"
import { saveConnection } from "@/lib/connection"
import { exchangeCode, fetchProfile } from "@/lib/linkedin"
import { siteUrl } from "@/lib/site"

export const dynamic = "force-dynamic"

const back = (result: string) => {
  const res = NextResponse.redirect(`${siteUrl()}/admin/settings?linkedin=${encodeURIComponent(result)}`)
  res.cookies.set("li_oauth_state", "", { path: "/api/linkedin", maxAge: 0 })
  return res
}

function sameState(a: string | undefined, b: string | null): boolean {
  if (!a || !b) return false
  const x = crypto.createHash("sha256").update(a).digest()
  const y = crypto.createHash("sha256").update(b).digest()
  return crypto.timingSafeEqual(x, y)
}

/** GET: LinkedIn sends the browser back here with ?code&state (or ?error). */
export async function GET(request: Request) {
  if (!(await isAdmin())) return NextResponse.redirect(`${siteUrl()}/admin/login?next=/admin/settings`)
  const u = new URL(request.url)
  if (u.searchParams.get("error")) return back(u.searchParams.get("error") === "user_cancelled_authorize" ? "cancelled" : "denied")
  const jar = await cookies()
  if (!sameState(jar.get("li_oauth_state")?.value, u.searchParams.get("state"))) return back("state_mismatch")
  const code = u.searchParams.get("code")
  if (!code) return back("no_code")
  try {
    const tokens = await exchangeCode(code)
    const profile = await fetchProfile(tokens.access_token)
    await saveConnection(tokens, profile)
    return back("connected")
  } catch (err) {
    console.error("[linkedin] connect failed:", err instanceof Error ? err.message : err)
    return back("failed")
  }
}
