/**
 * LinkedIn over plain fetch: sign-in (OAuth 2.0 with OpenID Connect), image upload and the Posts API.
 * No SDK. Every function takes an optional fetch so tests can stand in for LinkedIn.
 *
 * Docs: https://learn.microsoft.com/linkedin/consumer/integrations/self-serve/share-on-linkedin
 *       https://learn.microsoft.com/linkedin/marketing/community-management/shares/posts-api
 */
import { siteUrl } from "@/lib/site"
import { toLittleText } from "@/lib/text"

type Fetch = typeof fetch

const AUTH_URL = "https://www.linkedin.com/oauth/v2/authorization"
const TOKEN_URL = "https://www.linkedin.com/oauth/v2/accessToken"
const USERINFO_URL = "https://api.linkedin.com/v2/userinfo"
const POSTS_URL = "https://api.linkedin.com/rest/posts"
const IMAGES_URL = "https://api.linkedin.com/rest/images?action=initializeUpload"

/** LinkedIn versions its REST API by month (YYYYMM) and supports each version for at least a year. */
export function apiVersion(): string {
  const v = process.env.LINKEDIN_API_VERSION?.trim()
  return v && /^\d{6}$/.test(v) ? v : "202605"
}

export function oauthConfigured(): boolean {
  return !!(process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET)
}

export const redirectUri = () => `${siteUrl()}/api/linkedin/callback`

export function scopes(): string {
  return (process.env.LINKEDIN_SCOPES || "openid profile w_member_social").trim()
}

export function authorizeUrl(state: string): string {
  const u = new URL(AUTH_URL)
  u.searchParams.set("response_type", "code")
  u.searchParams.set("client_id", process.env.LINKEDIN_CLIENT_ID || "")
  u.searchParams.set("redirect_uri", redirectUri())
  u.searchParams.set("state", state)
  u.searchParams.set("scope", scopes())
  return u.toString()
}

export type LinkedInErrorKind = "auth" | "rate_limit" | "transient" | "invalid"

export class LinkedInError extends Error {
  constructor(
    message: string,
    public kind: LinkedInErrorKind,
    public status: number | null = null,
  ) {
    super(message)
  }
}

/** Decide what a failed response means for retrying. */
export function classify(status: number): LinkedInErrorKind {
  if (status === 401 || status === 403) return "auth"
  if (status === 429) return "rate_limit"
  if (status >= 500 || status === 408) return "transient"
  return "invalid"
}

async function failure(res: Response, what: string): Promise<LinkedInError> {
  const raw = await res.text().catch(() => "")
  let message = raw
  try {
    const j = JSON.parse(raw)
    message = j.message || j.error_description || j.error || raw
  } catch {}
  message = String(message || res.statusText || "no details").replace(/\s+/g, " ").slice(0, 300)
  return new LinkedInError(`${what} failed (${res.status}): ${message}`, classify(res.status), res.status)
}

async function call(fetchImpl: Fetch, url: string, init: RequestInit, what: string): Promise<Response> {
  let res: Response
  try {
    res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(20_000) })
  } catch (err) {
    throw new LinkedInError(`${what} failed: ${err instanceof Error ? err.message : "network error"}`, "transient")
  }
  if (!res.ok) throw await failure(res, what)
  return res
}

export interface TokenSet {
  access_token: string
  expires_in: number
  refresh_token?: string
  refresh_token_expires_in?: number
  scope?: string
}

export async function exchangeCode(code: string, fetchImpl: Fetch = fetch): Promise<TokenSet> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri(),
    client_id: process.env.LINKEDIN_CLIENT_ID || "",
    client_secret: process.env.LINKEDIN_CLIENT_SECRET || "",
  })
  const res = await call(fetchImpl, TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body }, "Token exchange")
  const json = (await res.json()) as TokenSet
  if (!json.access_token) throw new LinkedInError("LinkedIn returned no access token", "invalid")
  return json
}

/** Refresh tokens are only issued to some LinkedIn apps; without one, the owner reconnects every 60 days. */
export async function refreshAccessToken(refreshToken: string, fetchImpl: Fetch = fetch): Promise<TokenSet> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: process.env.LINKEDIN_CLIENT_ID || "",
    client_secret: process.env.LINKEDIN_CLIENT_SECRET || "",
  })
  const res = await call(fetchImpl, TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body }, "Token refresh")
  return (await res.json()) as TokenSet
}

export interface Profile {
  urn: string
  name: string | null
  picture: string | null
}

export async function fetchProfile(token: string, fetchImpl: Fetch = fetch): Promise<Profile> {
  const res = await call(fetchImpl, USERINFO_URL, { headers: { Authorization: `Bearer ${token}` } }, "Profile lookup")
  const me = (await res.json()) as { sub?: string; name?: string; picture?: string }
  if (!me.sub) throw new LinkedInError("LinkedIn did not return a member id", "invalid")
  return { urn: `urn:li:person:${me.sub}`, name: me.name ?? null, picture: me.picture ?? null }
}

export function isAuthorUrn(urn: string): boolean {
  return /^urn:li:(person|organization):[A-Za-z0-9_-]+$/.test(urn)
}

function restHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    "LinkedIn-Version": apiVersion(),
    "X-Restli-Protocol-Version": "2.0.0",
  }
}

/** Upload image bytes for an author and return the image URN to attach to a post. */
export async function uploadImage(token: string, owner: string, bytes: Uint8Array, mimeType: string, fetchImpl: Fetch = fetch): Promise<string> {
  const init = await call(
    fetchImpl,
    IMAGES_URL,
    { method: "POST", headers: restHeaders(token), body: JSON.stringify({ initializeUploadRequest: { owner } }) },
    "Image upload setup",
  )
  const data = (await init.json()) as { value?: { uploadUrl?: string; image?: string } }
  const uploadUrl = data.value?.uploadUrl
  const image = data.value?.image
  if (!uploadUrl || !image) throw new LinkedInError("LinkedIn returned no upload URL for the image", "transient")
  await call(
    fetchImpl,
    uploadUrl,
    { method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": mimeType }, body: Buffer.from(bytes) },
    "Image upload",
  )
  return image
}

/**
 * Publish a post and return its URN. The text is escaped for LinkedIn's little text format here.
 * Returns null in the rare case LinkedIn accepts the post without sending its id back: it is live, so the
 * caller must not retry it.
 */
export async function createPost(
  args: { token: string; author: string; text: string; image?: { urn: string; alt: string } | null },
  fetchImpl: Fetch = fetch,
): Promise<string | null> {
  if (!isAuthorUrn(args.author)) throw new LinkedInError(`"${args.author}" is not a LinkedIn author URN (urn:li:person:… or urn:li:organization:…)`, "invalid")
  const body: Record<string, unknown> = {
    author: args.author,
    commentary: toLittleText(args.text),
    visibility: "PUBLIC",
    distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  }
  if (args.image) body.content = { media: { id: args.image.urn, altText: args.image.alt.slice(0, 4086) } }
  const res = await call(fetchImpl, POSTS_URL, { method: "POST", headers: restHeaders(args.token), body: JSON.stringify(body) }, "Publishing")
  return res.headers.get("x-restli-id") || res.headers.get("x-linkedin-id") || null
}
