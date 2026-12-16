import { decryptSecret, encryptSecret } from "@/lib/crypto"
import { sql } from "@/lib/db"
import { fetchProfile, isAuthorUrn, LinkedInError, oauthConfigured, refreshAccessToken, type Profile, type TokenSet } from "@/lib/linkedin"
import { getSetting, setSetting } from "@/lib/settings"

type Fetch = typeof fetch

/**
 * The LinkedIn account posts go out as. Two ways to set it up:
 *
 *  1. "Connect LinkedIn" in Settings (needs LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET). The token is stored
 *     encrypted in the settings table and refreshed automatically when LinkedIn issued a refresh token.
 *  2. LINKEDIN_ACCESS_TOKEN and LINKEDIN_AUTHOR_URN in the environment, for a token you made yourself.
 *
 * LINKEDIN_AUTHOR_URN also overrides the author of a connected account, e.g. to post as a company page
 * (urn:li:organization:123, which needs the w_organization_social scope).
 */
interface Stored {
  token: string
  refresh: string | null
  expires_at: string | null
  refresh_expires_at: string | null
  person_urn: string
  name: string | null
  picture: string | null
  scope: string | null
  connected_at: string
  expired: boolean
  last_error: string | null
}

const KEY = "linkedin"
const REFRESH_WINDOW_MS = 7 * 86400000

export interface Credentials {
  token: string
  author: string
  source: "env" | "oauth"
}

function envCredentials(): Credentials | null {
  const token = process.env.LINKEDIN_ACCESS_TOKEN?.trim()
  const author = process.env.LINKEDIN_AUTHOR_URN?.trim()
  return token && author ? { token, author, source: "env" } : null
}

const authorOverride = () => {
  const a = process.env.LINKEDIN_AUTHOR_URN?.trim()
  return a && isAuthorUrn(a) ? a : null
}

export async function saveConnection(tokens: TokenSet, profile: Profile): Promise<void> {
  const now = Date.now()
  const value: Stored = {
    token: encryptSecret(tokens.access_token),
    refresh: tokens.refresh_token ? encryptSecret(tokens.refresh_token) : null,
    expires_at: tokens.expires_in ? new Date(now + tokens.expires_in * 1000).toISOString() : null,
    refresh_expires_at: tokens.refresh_token_expires_in ? new Date(now + tokens.refresh_token_expires_in * 1000).toISOString() : null,
    person_urn: profile.urn,
    name: profile.name,
    picture: profile.picture,
    scope: tokens.scope ?? null,
    connected_at: new Date(now).toISOString(),
    expired: false,
    last_error: null,
  }
  await setSetting(KEY, value)
}

export async function disconnect(): Promise<void> {
  await sql`DELETE FROM settings WHERE key = ${KEY}`
}

/** Called when LinkedIn refuses the token, so the dashboard says so instead of failing quietly. */
export async function markExpired(reason: string): Promise<boolean> {
  const stored = await getSetting<Stored>(KEY)
  if (!stored || stored.expired) return false
  await setSetting(KEY, { ...stored, expired: true, last_error: reason.slice(0, 300) })
  return true
}

/** Token and author to publish with, refreshing the token first when it is close to expiry. */
export async function getCredentials(fetchImpl: Fetch = fetch): Promise<Credentials | null> {
  const env = envCredentials()
  if (env) return env
  const stored = await getSetting<Stored>(KEY)
  if (!stored || stored.expired) return null
  let token = decryptSecret(stored.token)
  if (!token) return null

  const expiresAt = stored.expires_at ? new Date(stored.expires_at).getTime() : null
  if (expiresAt !== null && expiresAt - Date.now() < REFRESH_WINDOW_MS && stored.refresh && oauthConfigured()) {
    const refresh = decryptSecret(stored.refresh)
    if (refresh) {
      try {
        const next = await refreshAccessToken(refresh, fetchImpl)
        await saveConnection({ ...next, refresh_token: next.refresh_token ?? refresh }, { urn: stored.person_urn, name: stored.name, picture: stored.picture })
        token = next.access_token
      } catch (err) {
        console.warn("[linkedin] token refresh failed:", err instanceof Error ? err.message : err)
      }
    }
  }
  if (expiresAt !== null && expiresAt <= Date.now() && token === decryptSecret(stored.token)) {
    await markExpired("The access token expired. Connect LinkedIn again.")
    return null
  }
  return { token, author: authorOverride() ?? stored.person_urn, source: "oauth" }
}

export interface ConnectionStatus {
  state: "connected" | "expired" | "not_connected" | "unverified"
  source: "env" | "oauth" | null
  name: string | null
  author: string | null
  expires_at: string | null
  days_left: number | null
  can_connect: boolean
  detail: string | null
  recent_failures: Array<{ id: string; at: string; error: string | null }>
}

/** What the Settings page shows. With `live`, asks LinkedIn whether the token still works. */
export async function connectionStatus(opts: { live?: boolean; fetchImpl?: Fetch } = {}): Promise<ConnectionStatus> {
  const stored = await getSetting<Stored>(KEY)
  const failures = await sql`
    SELECT id, updated_at, last_error FROM posts WHERE status = 'failed' ORDER BY updated_at DESC LIMIT 5`
  const base = {
    can_connect: oauthConfigured(),
    recent_failures: failures.map((f) => ({ id: f.id, at: new Date(f.updated_at).toISOString(), error: f.last_error })),
  }
  const env = envCredentials()
  const expiresAt = !env && stored?.expires_at ? stored.expires_at : null
  const daysLeft = expiresAt ? Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 86400000)) : null

  if (!env && !stored) return { ...base, state: "not_connected", source: null, name: null, author: null, expires_at: null, days_left: null, detail: null }
  if (!env && stored?.expired)
    return { ...base, state: "expired", source: "oauth", name: stored.name, author: stored.person_urn, expires_at: expiresAt, days_left: 0, detail: stored.last_error }

  const creds = await getCredentials(opts.fetchImpl)
  if (!creds) {
    const again = await getSetting<Stored>(KEY)
    return { ...base, state: again?.expired ? "expired" : "not_connected", source: env ? "env" : "oauth", name: stored?.name ?? null, author: stored?.person_urn ?? null, expires_at: expiresAt, days_left: daysLeft, detail: again?.last_error ?? null }
  }
  let name = stored?.name ?? null
  let state: ConnectionStatus["state"] = "connected"
  let detail: string | null = null
  if (opts.live) {
    try {
      const me = await fetchProfile(creds.token, opts.fetchImpl)
      name = me.name ?? name
    } catch (err) {
      // A hand-made token may lack the profile scope, which answers 403 here but still posts fine.
      if (err instanceof LinkedInError && err.kind === "auth" && (err.status === 401 || creds.source === "oauth")) {
        state = "expired"
        detail = err.message
        if (creds.source === "oauth") await markExpired(err.message)
      } else {
        state = "unverified"
        detail = err instanceof Error ? err.message : "LinkedIn could not be reached"
      }
    }
  }
  return { ...base, state, source: creds.source, name, author: creds.author, expires_at: expiresAt, days_left: daysLeft, detail }
}
