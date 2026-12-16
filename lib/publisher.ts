import { getCredentials, markExpired, type Credentials } from "@/lib/connection"
import { sql } from "@/lib/db"
import { createPost, LinkedInError, uploadImage } from "@/lib/linkedin"
import { sendMail } from "@/lib/mailer"
import { getImage, getPost, schedulePost, type Post } from "@/lib/posts"
import { siteName, siteUrl } from "@/lib/site"
import { sendWebhook } from "@/lib/webhooks"

type Fetch = typeof fetch

/**
 * Publishes due posts. Run it every few minutes (GET /api/cron/publish).
 *
 * - Each run claims due posts with FOR UPDATE SKIP LOCKED, so overlapping runs never post twice.
 * - A post stuck in "publishing" for 15 minutes (the process died mid-request) is marked failed, not
 *   retried: LinkedIn may already have it, and a duplicate post is worse than a missed one.
 * - Rate limits and LinkedIn outages are retried up to MAX_ATTEMPTS times with growing delays.
 * - A refused token stops the run, puts the remaining posts back and flags the connection as expired.
 * - A post more than PUBLISH_MAX_LATE_HOURS past its time (say, the token was expired for days) is marked
 *   failed instead of going out late; reschedule it if it is still timely.
 */
export const MAX_ATTEMPTS = 3
const STALE_MS = 15 * 60_000
const RETRY_DELAYS_MIN = [5, 20]

export const maxLateHours = () => {
  const n = Number(process.env.PUBLISH_MAX_LATE_HOURS)
  return Number.isFinite(n) && n > 0 ? n : 24
}

export interface RunResult {
  published: string[]
  failed: string[]
  retrying: string[]
  missed: number
  recovered: number
  skipped: "not_connected" | null
}

export async function runPublisher(opts: { now?: Date; fetchImpl?: Fetch; limit?: number; onlyId?: string } = {}): Promise<RunResult> {
  const now = opts.now ?? new Date()
  const fetchImpl = opts.fetchImpl ?? fetch
  const result: RunResult = { published: [], failed: [], retrying: [], missed: 0, recovered: 0, skipped: null }

  const stale = await sql`
    UPDATE posts SET status = 'failed', updated_at = NOW(),
      last_error = 'Publishing was interrupted, so it may or may not be on LinkedIn. Check your profile before scheduling it again.'
    WHERE status = 'publishing' AND updated_at < ${new Date(now.getTime() - STALE_MS).toISOString()}
    RETURNING id`
  result.recovered = stale.length

  const missed = await sql`
    UPDATE posts SET status = 'failed', updated_at = NOW(),
      last_error = ${`Missed its time by more than ${maxLateHours()} hours (was LinkedIn connected?). Reschedule it if it is still timely.`}
    WHERE status = 'scheduled' AND scheduled_at < ${new Date(now.getTime() - maxLateHours() * 3600_000).toISOString()}
    RETURNING id`
  result.missed = missed.length
  for (const m of missed) await notifyFailure(m.id)

  const creds = await getCredentials(fetchImpl)
  if (!creds) {
    result.skipped = "not_connected"
    return result
  }

  const claimed = await sql`
    UPDATE posts SET status = 'publishing', attempts = attempts + 1, updated_at = NOW()
    WHERE id IN (
      SELECT id FROM posts
      WHERE status = 'scheduled' AND scheduled_at <= ${now.toISOString()}
        AND (next_attempt_at IS NULL OR next_attempt_at <= ${now.toISOString()})
        AND (${opts.onlyId ?? null}::uuid IS NULL OR id = ${opts.onlyId ?? null}::uuid)
      ORDER BY scheduled_at
      LIMIT ${Math.min(Math.max(opts.limit ?? 5, 1), 25)}
      FOR UPDATE SKIP LOCKED)
    RETURNING id, attempts`

  for (let i = 0; i < claimed.length; i++) {
    const { id, attempts } = claimed[i]
    const { outcome, tokenRefused } = await publishOne(id, Number(attempts), creds, now, fetchImpl)
    result[outcome].push(id)
    if (tokenRefused) {
      // The token is gone: hand the rest back untouched for the next run after reconnecting.
      const rest = claimed.slice(i + 1).map((c) => c.id)
      if (rest.length) await sql`UPDATE posts SET status = 'scheduled', attempts = attempts - 1, updated_at = NOW() WHERE id = ANY(${rest}::uuid[])`
      break
    }
  }
  return result
}

type Outcome = { outcome: "published" | "failed" | "retrying"; tokenRefused?: boolean }

async function publishOne(id: string, attempts: number, creds: Credentials, now: Date, fetchImpl: Fetch): Promise<Outcome> {
  const post = await getPost(id)
  if (!post) return { outcome: "failed" }
  try {
    let image: { urn: string; alt: string } | null = null
    const img = post.image ? await getImage(id) : null
    if (img) image = { urn: await uploadImage(creds.token, creds.author, img.data, img.mime_type, fetchImpl), alt: img.alt_text }
    const urn = await createPost({ token: creds.token, author: creds.author, text: post.body, image }, fetchImpl)
    await sql`
      UPDATE posts SET status = 'published', published_at = NOW(), linkedin_urn = ${urn}, last_error = NULL,
        next_attempt_at = NULL, updated_at = NOW()
      WHERE id = ${id}`
    void sendWebhook("post.published", { id, linkedin_urn: urn, scheduled_at: post.scheduled_at, text: post.body })
    return { outcome: "published" }
  } catch (err) {
    const e = err instanceof LinkedInError ? err : new LinkedInError(err instanceof Error ? err.message : String(err), "transient")
    if (e.kind === "auth") {
      await fail(id, `LinkedIn refused the token: ${e.message}. Connect LinkedIn again, then reschedule this post.`)
      if (creds.source === "oauth" && (await markExpired(e.message))) {
        void sendWebhook("connection.expired", { reason: e.message })
        void alert("LinkedIn needs reconnecting", `LinkedIn refused the saved token, so scheduled posts are on hold.\n\nReconnect: ${siteUrl()}/admin/settings`)
      }
      return { outcome: "failed", tokenRefused: true }
    }
    if ((e.kind === "transient" || e.kind === "rate_limit") && attempts < MAX_ATTEMPTS) {
      const delay = RETRY_DELAYS_MIN[Math.min(attempts - 1, RETRY_DELAYS_MIN.length - 1)] * 60_000
      await sql`
        UPDATE posts SET status = 'scheduled', next_attempt_at = ${new Date(now.getTime() + delay).toISOString()},
          last_error = ${`Attempt ${attempts} of ${MAX_ATTEMPTS}: ${e.message}`}, updated_at = NOW()
        WHERE id = ${id}`
      return { outcome: "retrying" }
    }
    await fail(id, e.message)
    return { outcome: "failed" }
  }
}

async function fail(id: string, message: string) {
  await sql`UPDATE posts SET status = 'failed', last_error = ${message.slice(0, 1000)}, next_attempt_at = NULL, updated_at = NOW() WHERE id = ${id}`
  await notifyFailure(id)
}

async function notifyFailure(id: string) {
  const post = await getPost(id)
  if (!post) return
  void sendWebhook("post.failed", { id, error: post.last_error, scheduled_at: post.scheduled_at, text: post.body })
  void alert("A LinkedIn post was not published", `${post.last_error ?? "Unknown error"}\n\n"${preview(post)}"\n\nOpen it: ${siteUrl()}/admin/posts/${id}`)
}

const preview = (p: Post) => (p.body.length > 140 ? `${p.body.slice(0, 137)}...` : p.body)

/** Email ALERT_EMAIL, when set. Never throws. */
async function alert(subject: string, text: string) {
  const to = process.env.ALERT_EMAIL?.trim()
  if (!to) return
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!)
  try {
    await sendMail({ to, subject: `[${siteName()}] ${subject}`, text, html: `<pre style="font:14px/1.5 system-ui,sans-serif;white-space:pre-wrap">${esc(text)}</pre>` })
  } catch (err) {
    console.warn("[alert] email failed:", err instanceof Error ? err.message : err)
  }
}

/** "Publish now": schedule for this moment and run the publisher for just this post. */
export async function publishNow(id: string, opts: { fetchImpl?: Fetch; now?: Date } = {}): Promise<{ post: Post | null; outcome: "published" | "failed" | "retrying" | "not_connected" }> {
  const now = opts.now ?? new Date()
  const creds = await getCredentials(opts.fetchImpl)
  if (!creds) throw Object.assign(new Error("Connect LinkedIn first (Settings, LinkedIn)."), { status: 400 })
  const scheduled = await schedulePost(id, now, now)
  if (!scheduled) return { post: null, outcome: "failed" }
  const run = await runPublisher({ now, fetchImpl: opts.fetchImpl, onlyId: id, limit: 1 })
  const outcome = run.published.includes(id) ? "published" : run.retrying.includes(id) ? "retrying" : run.skipped ? "not_connected" : "failed"
  return { post: await getPost(id), outcome }
}
