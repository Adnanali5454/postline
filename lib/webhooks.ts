import crypto from "crypto"

/**
 * Outbound webhooks.
 *
 * Set POSTLINE_WEBHOOK_URL (one URL, or several separated by commas) to receive a JSON POST for
 * post.published, post.failed and connection.expired. With POSTLINE_WEBHOOK_SECRET set, each request
 * carries `X-Postline-Signature: sha256=<hex HMAC of the raw body>` and `X-Postline-Timestamp`, so the
 * receiver can verify it came from this app.
 *
 * Delivery is best effort: a 5 second timeout, no retries, and a failure never stops publishing.
 * Point it at Zapier, Make, n8n, a CRM or your own endpoint.
 */

export type WebhookEvent = "post.published" | "post.failed" | "connection.expired"

export function webhookTargets(): string[] {
  return (process.env.POSTLINE_WEBHOOK_URL || "")
    .split(",")
    .map((u) => u.trim())
    .filter((u) => /^https?:\/\//i.test(u))
}

export function signWebhookBody(body: string, secret: string): string {
  return "sha256=" + crypto.createHmac("sha256", secret).update(body).digest("hex")
}

export async function sendWebhook(event: WebhookEvent, data: Record<string, unknown>): Promise<void> {
  const targets = webhookTargets()
  if (targets.length === 0) return
  const body = JSON.stringify({ event, sent_at: new Date().toISOString(), data })
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": "Postline-Webhook/1.0",
    "X-Postline-Event": event,
    "X-Postline-Timestamp": String(Math.floor(Date.now() / 1000)),
  }
  const secret = process.env.POSTLINE_WEBHOOK_SECRET
  if (secret) headers["X-Postline-Signature"] = signWebhookBody(body, secret)

  await Promise.all(
    targets.map(async (url) => {
      try {
        const res = await fetch(url, { method: "POST", headers, body, signal: AbortSignal.timeout(5000) })
        if (!res.ok) console.warn(`[webhook] ${event} -> ${new URL(url).host}: HTTP ${res.status}`)
      } catch (err) {
        console.warn(`[webhook] ${event} -> ${new URL(url).host} failed:`, err instanceof Error ? err.message : err)
      }
    }),
  )
}
