import crypto from "crypto"

/**
 * Bearer key for the small public API (/api/v1/posts), so Zapier, Make, n8n, a script or an AI agent can
 * drop drafts into the queue. Off unless POSTLINE_API_KEY (24+ characters) is set. Compared in constant time.
 */
export function apiKeyAuthorized(header: string | null | undefined): boolean {
  const key = process.env.POSTLINE_API_KEY
  if (!key || key.length < 24 || !header?.startsWith("Bearer ")) return false
  const a = crypto.createHash("sha256").update(header.slice(7)).digest()
  const b = crypto.createHash("sha256").update(key).digest()
  return crypto.timingSafeEqual(a, b)
}
