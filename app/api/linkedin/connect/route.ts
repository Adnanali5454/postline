import crypto from "crypto"
import { NextResponse } from "next/server"
import { isAdmin } from "@/lib/admin-auth"
import { authorizeUrl, oauthConfigured } from "@/lib/linkedin"
import { siteUrl } from "@/lib/site"

export const dynamic = "force-dynamic"

export const STATE_COOKIE = "li_oauth_state"

/** GET: start "Connect LinkedIn". Admin only; the state cookie ties the callback to this browser. */
export async function GET() {
  if (!(await isAdmin())) return NextResponse.redirect(`${siteUrl()}/admin/login?next=/admin/settings`)
  if (!oauthConfigured()) return NextResponse.redirect(`${siteUrl()}/admin/settings?linkedin=not_configured`)
  const state = crypto.randomBytes(24).toString("base64url")
  const res = NextResponse.redirect(authorizeUrl(state))
  res.cookies.set(STATE_COOKIE, state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/linkedin", maxAge: 600 })
  return res
}
