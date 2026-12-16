import { z } from "zod"

import { sql } from "@/lib/db"
import { type Metrics, METRICS, type MetricsRow } from "@/lib/metrics"
import { nextFreeSlots } from "@/lib/schedule"
import { getSlots, getTimeZone, TONES } from "@/lib/settings"
import { hasErrors, lintPost } from "@/lib/text"

export const STATUSES = ["idea", "draft", "scheduled", "publishing", "published", "failed", "archived"] as const
export type PostStatus = (typeof STATUSES)[number]

export interface Post {
  id: string
  body: string
  notes: string
  status: PostStatus
  tone: string | null
  source_url: string | null
  source_title: string | null
  scheduled_at: string | null
  published_at: string | null
  linkedin_urn: string | null
  attempts: number
  last_error: string | null
  impressions: number | null
  reactions: number | null
  comments: number | null
  reposts: number | null
  clicks: number | null
  metrics_updated_at: string | null
  created_at: string
  updated_at: string
  image: { filename: string; mime_type: string; size_bytes: number; alt_text: string } | null
}

/** A status error the API turns into a 409 with this message. */
export class StateError extends Error {
  status = 409
}

const HttpUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((u) => /^https?:\/\//i.test(u), "Must start with http:// or https://")

export const PostInput = z.object({
  body: z.string().max(10000).default(""),
  notes: z.string().max(5000).default(""),
  status: z.enum(["idea", "draft"]).default("draft"),
  tone: z.enum(TONES).nullable().default(null),
  source_url: HttpUrl.nullable().default(null),
  source_title: z.string().trim().max(300).nullable().default(null),
})
export type PostInput = z.infer<typeof PostInput>

export const PostPatch = PostInput.partial().extend({ status: z.enum(["idea", "draft", "archived"]).optional() })

const SELECT = `
  p.*, CASE WHEN i.post_id IS NULL THEN NULL ELSE json_build_object(
    'filename', i.filename, 'mime_type', i.mime_type, 'size_bytes', i.size_bytes, 'alt_text', i.alt_text) END AS image
  FROM posts p LEFT JOIN post_images i ON i.post_id = p.id`

function row(r: any): Post {
  return {
    ...r,
    scheduled_at: r.scheduled_at ? new Date(r.scheduled_at).toISOString() : null,
    published_at: r.published_at ? new Date(r.published_at).toISOString() : null,
    metrics_updated_at: r.metrics_updated_at ? new Date(r.metrics_updated_at).toISOString() : null,
    created_at: new Date(r.created_at).toISOString(),
    updated_at: new Date(r.updated_at).toISOString(),
  }
}

export async function getPost(id: string): Promise<Post | null> {
  const rows = await sql.query(`SELECT ${SELECT} WHERE p.id = $1`, [id])
  return rows[0] ? row(rows[0]) : null
}

export async function listPosts(opts: { status?: PostStatus[]; q?: string; limit?: number; offset?: number; order?: "scheduled" | "published" | "updated" } = {}) {
  const status = opts.status?.length ? opts.status : null
  const q = opts.q?.trim() ? `%${opts.q.trim().toLowerCase()}%` : null
  const order =
    opts.order === "scheduled" ? "p.scheduled_at ASC NULLS LAST" : opts.order === "published" ? "p.published_at DESC NULLS LAST" : "p.updated_at DESC"
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200)
  const rows = await sql.query(
    `SELECT ${SELECT}
     WHERE ($1::text[] IS NULL OR p.status = ANY($1)) AND ($2::text IS NULL OR lower(p.body) LIKE $2 OR lower(p.notes) LIKE $2 OR lower(COALESCE(p.source_title, '')) LIKE $2)
     ORDER BY ${order} LIMIT $3 OFFSET $4`,
    [status, q, limit, Math.max(opts.offset ?? 0, 0)],
  )
  const [{ total }] = await sql.query(
    `SELECT COUNT(*)::int AS total FROM posts p
     WHERE ($1::text[] IS NULL OR p.status = ANY($1)) AND ($2::text IS NULL OR lower(p.body) LIKE $2 OR lower(p.notes) LIKE $2 OR lower(COALESCE(p.source_title, '')) LIKE $2)`,
    [status, q],
  )
  return { posts: rows.map(row), total: Number(total) }
}

export async function createDraft(input: PostInput & { source_key?: string | null }, executor: any = sql): Promise<Post | null> {
  const rows = await executor`
    INSERT INTO posts (body, notes, status, tone, source_url, source_title, source_key)
    VALUES (${input.body}, ${input.notes}, ${input.status}, ${input.tone}, ${input.source_url}, ${input.source_title}, ${input.source_key ?? null})
    ON CONFLICT (source_key) DO NOTHING
    RETURNING id`
  return rows[0] ? getPost(rows[0].id) : null
}

const EDITABLE: PostStatus[] = ["idea", "draft", "scheduled", "failed", "archived"]

export async function updatePost(id: string, patch: z.infer<typeof PostPatch>): Promise<Post | null> {
  const post = await getPost(id)
  if (!post) return null
  const touchesContent = patch.body !== undefined || patch.tone !== undefined || patch.status !== undefined
  if (touchesContent && !EDITABLE.includes(post.status)) throw new StateError(`A ${post.status} post can't be edited. Duplicate it to write a new version.`)
  if (patch.status && post.status === "scheduled") throw new StateError("Unschedule the post before moving it.")
  if (patch.body !== undefined && post.status === "scheduled" && hasErrors(lintPost(patch.body, { hasImage: !!post.image })))
    throw Object.assign(new Error(lintPost(patch.body, { hasImage: !!post.image }).find((i) => i.level === "error")!.message), { status: 400 })
  await sql`
    UPDATE posts SET
      body = COALESCE(${patch.body ?? null}, body),
      notes = COALESCE(${patch.notes ?? null}, notes),
      status = COALESCE(${patch.status ?? null}, status),
      tone = CASE WHEN ${patch.tone !== undefined} THEN ${patch.tone ?? null} ELSE tone END,
      source_url = CASE WHEN ${patch.source_url !== undefined} THEN ${patch.source_url ?? null} ELSE source_url END,
      source_title = CASE WHEN ${patch.source_title !== undefined} THEN ${patch.source_title ?? null} ELSE source_title END,
      last_error = CASE WHEN ${patch.status !== undefined} THEN NULL ELSE last_error END,
      updated_at = NOW()
    WHERE id = ${id}`
  return getPost(id)
}

export async function deletePost(id: string): Promise<boolean> {
  const rows = await sql`DELETE FROM posts WHERE id = ${id} AND status <> 'publishing' RETURNING id`
  if (rows.length) return true
  const exists = await sql`SELECT status FROM posts WHERE id = ${id}`
  if (exists.length) throw new StateError("The post is being published right now. Try again in a minute.")
  return false
}

export async function duplicatePost(id: string): Promise<Post | null> {
  const rows = await sql`
    INSERT INTO posts (body, notes, status, tone, source_url, source_title)
    SELECT body, notes, 'draft', tone, source_url, source_title FROM posts WHERE id = ${id}
    RETURNING id`
  if (!rows[0]) return null
  await sql`
    INSERT INTO post_images (post_id, filename, mime_type, size_bytes, alt_text, data)
    SELECT ${rows[0].id}, filename, mime_type, size_bytes, alt_text, data FROM post_images WHERE post_id = ${id}`
  return getPost(rows[0].id)
}

/** Put a post on the calendar at a given time. The text must pass the blocking checks first. */
export async function schedulePost(id: string, at: Date, now = new Date()): Promise<Post | null> {
  const post = await getPost(id)
  if (!post) return null
  if (!["idea", "draft", "scheduled", "failed"].includes(post.status)) throw new StateError(`A ${post.status} post can't be scheduled.`)
  const issues = lintPost(post.body, { hasImage: !!post.image })
  if (hasErrors(issues)) throw Object.assign(new Error(issues.find((i) => i.level === "error")!.message), { status: 400 })
  if (Number.isNaN(at.getTime())) throw Object.assign(new Error("That is not a valid time."), { status: 400 })
  if (at.getTime() < now.getTime() - 60_000) throw Object.assign(new Error("Pick a time in the future."), { status: 400 })
  await sql`
    UPDATE posts SET status = 'scheduled', scheduled_at = ${at.toISOString()}, attempts = 0, next_attempt_at = NULL,
      last_error = NULL, updated_at = NOW()
    WHERE id = ${id} AND status IN ('idea', 'draft', 'scheduled', 'failed')`
  return getPost(id)
}

/** The next free slots on the weekly schedule, skipping times other posts hold. */
export async function freeSlots(count: number, opts: { exclude?: string; now?: Date } = {}): Promise<Date[]> {
  const [slots, tz] = await Promise.all([getSlots(), getTimeZone()])
  const taken = await sql`
    SELECT scheduled_at FROM posts WHERE status IN ('scheduled', 'publishing') AND scheduled_at IS NOT NULL
      AND (${opts.exclude ?? null}::uuid IS NULL OR id <> ${opts.exclude ?? null}::uuid)`
  return nextFreeSlots(slots, tz, opts.now ?? new Date(), taken.map((t) => new Date(t.scheduled_at)), count)
}

/** "Add to queue": schedule at the next free slot. */
export async function queuePost(id: string, now = new Date()): Promise<Post | null> {
  const [next] = await freeSlots(1, { exclude: id, now })
  if (!next) throw Object.assign(new Error("There is no free slot. Add posting times under Settings, Schedule."), { status: 400 })
  return schedulePost(id, next, now)
}

export async function unschedulePost(id: string): Promise<Post | null> {
  const post = await getPost(id)
  if (!post) return null
  if (!["scheduled", "failed"].includes(post.status)) throw new StateError(`A ${post.status} post isn't scheduled.`)
  await sql`
    UPDATE posts SET status = 'draft', scheduled_at = NULL, next_attempt_at = NULL, attempts = 0, updated_at = NOW()
    WHERE id = ${id} AND status IN ('scheduled', 'failed')`
  return getPost(id)
}

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif"] as const
export const maxImageBytes = () => Math.max(1, Number(process.env.MAX_IMAGE_MB || 8)) * 1024 * 1024

/** Check the first bytes, so a file with a fake extension or type is refused. */
export function sniffImage(bytes: Uint8Array): (typeof IMAGE_TYPES)[number] | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg"
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png"
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return "image/gif"
  return null
}

export async function saveImage(id: string, file: { name: string; bytes: Uint8Array; alt: string }): Promise<Post | null> {
  const post = await getPost(id)
  if (!post) return null
  if (!EDITABLE.includes(post.status)) throw new StateError(`A ${post.status} post can't be changed.`)
  const mime = sniffImage(file.bytes)
  if (!mime) throw Object.assign(new Error("Upload a JPEG, PNG or GIF image."), { status: 400 })
  if (file.bytes.byteLength > maxImageBytes()) throw Object.assign(new Error(`Images can be up to ${maxImageBytes() / 1048576} MB.`), { status: 413 })
  const name = file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "image"
  await sql`
    INSERT INTO post_images (post_id, filename, mime_type, size_bytes, alt_text, data)
    VALUES (${id}, ${name}, ${mime}, ${file.bytes.byteLength}, ${file.alt.slice(0, 1000)}, ${Buffer.from(file.bytes)})
    ON CONFLICT (post_id) DO UPDATE SET filename = EXCLUDED.filename, mime_type = EXCLUDED.mime_type,
      size_bytes = EXCLUDED.size_bytes, alt_text = EXCLUDED.alt_text, data = EXCLUDED.data, created_at = NOW()`
  await sql`UPDATE posts SET updated_at = NOW() WHERE id = ${id}`
  return getPost(id)
}

export async function setImageAlt(id: string, alt: string): Promise<void> {
  await sql`UPDATE post_images SET alt_text = ${alt.slice(0, 1000)} WHERE post_id = ${id}`
}

export async function deleteImage(id: string): Promise<Post | null> {
  const post = await getPost(id)
  if (!post) return null
  if (!EDITABLE.includes(post.status)) throw new StateError(`A ${post.status} post can't be changed.`)
  if (post.status === "scheduled" && !post.body.trim()) throw new StateError("This scheduled post has no text, so it needs its image.")
  await sql`DELETE FROM post_images WHERE post_id = ${id}`
  return getPost(id)
}

export async function getImage(id: string): Promise<{ data: Buffer; mime_type: string; filename: string; alt_text: string } | null> {
  const rows = await sql`SELECT data, mime_type, filename, alt_text FROM post_images WHERE post_id = ${id}`
  return rows[0] ?? null
}

/** Save metrics on a published post. A metric left out keeps its value; null clears it. */
export async function updateMetrics(id: string, m: Metrics): Promise<Post | null> {
  const post = await getPost(id)
  if (!post) return null
  if (post.status !== "published") throw new StateError("Metrics can only be added to published posts.")
  const v = (k: (typeof METRICS)[number]) => (m[k] === undefined ? (post as any)[k] : m[k])
  await sql`
    UPDATE posts SET impressions = ${v("impressions")}, reactions = ${v("reactions")}, comments = ${v("comments")},
      reposts = ${v("reposts")}, clicks = ${v("clicks")}, metrics_updated_at = NOW(), updated_at = NOW()
    WHERE id = ${id}`
  return getPost(id)
}

/** Apply parsed CSV rows to published posts matched by URN. */
export async function importMetrics(rows: MetricsRow[]): Promise<{ updated: number; unmatched: number[] }> {
  let updated = 0
  const unmatched: number[] = []
  for (const r of rows) {
    const found = await sql`SELECT id FROM posts WHERE linkedin_urn = ${r.urn} AND status = 'published'`
    if (!found[0]) {
      unmatched.push(r.line)
      continue
    }
    await updateMetrics(found[0].id, r.metrics)
    updated++
  }
  return { updated, unmatched }
}
