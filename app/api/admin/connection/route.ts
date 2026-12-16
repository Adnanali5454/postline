import { NextResponse } from "next/server"
import { connectionStatus, disconnect } from "@/lib/connection"
import { apiVersion, redirectUri, scopes } from "@/lib/linkedin"
import { admin } from "@/lib/route"

export const dynamic = "force-dynamic"

/** GET ?live=1 also asks LinkedIn whether the token still works. */
export const GET = admin("admin-connection", async (request) => {
  const live = new URL(request.url).searchParams.get("live") === "1"
  return NextResponse.json({ connection: await connectionStatus({ live }), setup: { redirect_uri: redirectUri(), scopes: scopes().split(/\s+/).filter(Boolean), api_version: apiVersion() } })
})

/** DELETE: forget the stored token. Tokens set in the environment are not affected. */
export const DELETE = admin("admin-connection", async () => {
  await disconnect()
  return NextResponse.json({ connection: await connectionStatus() })
})
