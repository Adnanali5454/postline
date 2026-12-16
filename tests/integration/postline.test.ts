/**
 * Queue, publisher, metrics, feeds and API against a real Postgres (TEST_DATABASE_URL).
 * LinkedIn and feed servers are fakes passed in as fetch; nothing leaves the machine.
 */
import { afterAll, beforeAll, beforeEach, expect, vi } from "vitest"

import { describif, hasIntegrationDb, itif } from "./setup"

const on = hasIntegrationDb()
const describe = describif(on)
const it = itif(on)

let db: typeof import("@/lib/db")
let posts: typeof import("@/lib/posts")
let publisher: typeof import("@/lib/publisher")
let connection: typeof import("@/lib/connection")
let settings: typeof import("@/lib/settings")
let feeds: typeof import("@/lib/feeds")

const KEY = "x".repeat(32)

beforeAll(async () => {
  if (!on) return
  process.env.TOKEN_ENCRYPTION_KEY = "t".repeat(32) // throwaway test value
  delete process.env.POSTLINE_WEBHOOK_URL
  delete process.env.ALERT_EMAIL
  db = await import("@/lib/db")
  posts = await import("@/lib/posts")
  publisher = await import("@/lib/publisher")
  connection = await import("@/lib/connection")
  settings = await import("@/lib/settings")
  feeds = await import("@/lib/feeds")
})

beforeEach(async () => {
  if (!on) return
  await db.sql`TRUNCATE posts, post_images, feeds, feed_seen CASCADE`
  await db.sql`DELETE FROM settings WHERE key NOT IN ('slots_seeded')`
  delete process.env.LINKEDIN_ACCESS_TOKEN
  delete process.env.LINKEDIN_AUTHOR_URN
  delete process.env.PUBLISH_MAX_LATE_HOURS
})

afterAll(async () => {
  if (on) await db.closeDb()
})

const draft = (body = "A post long enough to pass the very-short check, about handovers.") =>
  posts.createDraft({ body, notes: "", status: "draft", tone: null, source_url: null, source_title: null }).then((p) => p!)

function envToken() {
  process.env.LINKEDIN_ACCESS_TOKEN = "env-token"
  process.env.LINKEDIN_AUTHOR_URN = "urn:li:person:abc"
}

/** A fake LinkedIn: answers /rest/posts with the given statuses in order, counting calls. */
function fakeLinkedIn(statuses: number[]) {
  let n = 0
  const calls: string[] = []
  const impl = vi.fn(async (url: any, init: any) => {
    const u = String(url)
    calls.push(u)
    if (u.includes("/rest/images")) return new Response(JSON.stringify({ value: { uploadUrl: "https://upload.test/x", image: "urn:li:image:1" } }), { status: 200 })
    if (u.startsWith("https://upload.test")) return new Response(null, { status: 201 })
    if (u.includes("/rest/posts")) {
      const status = statuses[Math.min(n, statuses.length - 1)]
      n++
      return status < 300 ? new Response(null, { status, headers: { "x-restli-id": `urn:li:share:${1000 + n}` } }) : new Response(`{"message":"status ${status}"}`, { status })
    }
    if (u.includes("/v2/userinfo")) return new Response(JSON.stringify({ sub: "abc", name: "Test Member" }), { status: 200 })
    throw new Error(`unexpected ${u} ${init?.method}`)
  })
  return { impl: impl as unknown as typeof fetch, calls, posts: () => calls.filter((c) => c.includes("/rest/posts")).length }
}

describe("schedule and queue", () => {
  it("queues into the next free weekly slot and skips taken ones", async () => {
    await settings.saveSchedule({ timezone: "UTC", slots: [{ weekday: 2, minute: 540 }] })
    const now = new Date("2030-01-07T12:00:00Z") // Monday
    const a = await draft()
    const b = await draft()
    const qa = await posts.queuePost(a.id, now)
    const qb = await posts.queuePost(b.id, now)
    expect(qa!.scheduled_at).toBe("2030-01-08T09:00:00.000Z")
    expect(qb!.scheduled_at).toBe("2030-01-15T09:00:00.000Z")
    // Re-queueing a post keeps its own slot rather than treating it as taken.
    expect((await posts.queuePost(a.id, now))!.scheduled_at).toBe("2030-01-08T09:00:00.000Z")
  })
  it("refuses to schedule an empty post, a past time or a published post", async () => {
    const empty = await posts.createDraft({ body: "", notes: "", status: "draft", tone: null, source_url: null, source_title: null })
    await expect(posts.schedulePost(empty!.id, new Date(Date.now() + 3600_000))).rejects.toThrow(/empty/)
    const p = await draft()
    await expect(posts.schedulePost(p.id, new Date(Date.now() - 3600_000))).rejects.toThrow(/future/)
    await db.sql`UPDATE posts SET status = 'published' WHERE id = ${p.id}`
    await expect(posts.schedulePost(p.id, new Date(Date.now() + 3600_000))).rejects.toThrow(/can't be scheduled/)
  })
  it("explains when there is no free slot", async () => {
    await settings.saveSchedule({ timezone: "UTC", slots: [] })
    await expect(posts.queuePost((await draft()).id)).rejects.toThrow(/no free slot/)
  })
  it("rejects an unknown time zone", async () => {
    await expect(settings.saveSchedule({ timezone: "Mars/Base", slots: [] })).rejects.toMatchObject({ status: 400 })
  })
  it("blocks edits while scheduled and unschedules back to draft", async () => {
    const p = await draft()
    await posts.schedulePost(p.id, new Date(Date.now() + 3600_000))
    await expect(posts.updatePost(p.id, { status: "archived" })).rejects.toThrow()
    const back = await posts.unschedulePost(p.id)
    expect(back!.status).toBe("draft")
    expect(back!.scheduled_at).toBeNull()
  })
  it("dedupes drafts by source key", async () => {
    const one = await posts.createDraft({ body: "x", notes: "", status: "draft", tone: null, source_url: null, source_title: null, source_key: "feed:1:a" })
    const two = await posts.createDraft({ body: "y", notes: "", status: "draft", tone: null, source_url: null, source_title: null, source_key: "feed:1:a" })
    expect(one).not.toBeNull()
    expect(two).toBeNull()
  })
})

describe("publisher", () => {
  async function due(body?: string) {
    const p = await draft(body)
    await posts.schedulePost(p.id, new Date(Date.now() - 30_000))
    return p.id
  }

  it("does nothing without a LinkedIn connection", async () => {
    await due()
    const r = await publisher.runPublisher({ fetchImpl: fakeLinkedIn([201]).impl })
    expect(r.skipped).toBe("not_connected")
  })

  it("publishes due posts and stores the URN", async () => {
    envToken()
    const id = await due()
    const li = fakeLinkedIn([201])
    const r = await publisher.runPublisher({ fetchImpl: li.impl })
    expect(r.published).toEqual([id])
    const p = await posts.getPost(id)
    expect(p!.status).toBe("published")
    expect(p!.linkedin_urn).toBe("urn:li:share:1001")
    expect(p!.published_at).not.toBeNull()
  })

  it("uploads the image before posting", async () => {
    envToken()
    const id = await due()
    await posts.saveImage(id, { name: "a.png", bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2]), alt: "Chart" })
    const li = fakeLinkedIn([201])
    await publisher.runPublisher({ fetchImpl: li.impl })
    expect(li.calls.map((c) => new URL(c).host + new URL(c).pathname)).toEqual(["api.linkedin.com/rest/images", "upload.test/x", "api.linkedin.com/rest/posts"])
  })

  it("leaves future posts alone", async () => {
    envToken()
    const p = await draft()
    await posts.schedulePost(p.id, new Date(Date.now() + 3600_000))
    const li = fakeLinkedIn([201])
    expect((await publisher.runPublisher({ fetchImpl: li.impl })).published).toEqual([])
    expect(li.posts()).toBe(0)
  })

  it("retries a LinkedIn outage with a delay, then fails after three attempts", async () => {
    envToken()
    const id = await due()
    const li = fakeLinkedIn([503])
    const t0 = new Date()
    expect((await publisher.runPublisher({ fetchImpl: li.impl, now: t0 })).retrying).toEqual([id])
    let p = await posts.getPost(id)
    expect(p!.status).toBe("scheduled")
    expect(p!.last_error).toMatch(/Attempt 1 of 3/)
    // Not retried before the delay.
    expect((await publisher.runPublisher({ fetchImpl: li.impl, now: new Date(t0.getTime() + 60_000) })).retrying).toEqual([])
    expect((await publisher.runPublisher({ fetchImpl: li.impl, now: new Date(t0.getTime() + 6 * 60_000) })).retrying).toEqual([id])
    expect((await publisher.runPublisher({ fetchImpl: li.impl, now: new Date(t0.getTime() + 30 * 60_000) })).failed).toEqual([id])
    p = await posts.getPost(id)
    expect(p!.status).toBe("failed")
    expect(li.posts()).toBe(3)
  })

  it("fails an invalid post at once without retrying", async () => {
    envToken()
    const id = await due()
    const r = await publisher.runPublisher({ fetchImpl: fakeLinkedIn([422]).impl })
    expect(r.failed).toEqual([id])
  })

  it("stops on a refused token, flags the connection and hands the other posts back", async () => {
    await connection.saveConnection({ access_token: "oauth-token", expires_in: 60 * 86400 }, { urn: "urn:li:person:abc", name: "Test", picture: null })
    const a = await due("First post that is long enough for the length check.")
    const b = await due("Second post that is long enough for the length check.")
    const li = fakeLinkedIn([401])
    const r = await publisher.runPublisher({ fetchImpl: li.impl })
    expect(r.failed).toHaveLength(1)
    expect(li.posts()).toBe(1)
    const other = r.failed[0] === a ? b : a
    const o = await posts.getPost(other)
    expect(o!.status).toBe("scheduled")
    expect(o!.attempts).toBe(0)
    expect((await connection.connectionStatus()).state).toBe("expired")
    expect(await connection.getCredentials()).toBeNull()
  })

  it("fails posts stuck in publishing instead of posting twice", async () => {
    envToken()
    const id = await due()
    await db.sql`UPDATE posts SET status = 'publishing', updated_at = NOW() - interval '20 minutes' WHERE id = ${id}`
    const li = fakeLinkedIn([201])
    const r = await publisher.runPublisher({ fetchImpl: li.impl })
    expect(r.recovered).toBe(1)
    expect((await posts.getPost(id))!.status).toBe("failed")
    expect(li.posts()).toBe(0)
  })

  it("fails posts that missed their time by too long", async () => {
    envToken()
    const p = await draft()
    await db.sql`UPDATE posts SET status = 'scheduled', scheduled_at = NOW() - interval '30 hours' WHERE id = ${p.id}`
    const li = fakeLinkedIn([201])
    const r = await publisher.runPublisher({ fetchImpl: li.impl })
    expect(r.missed).toBe(1)
    expect((await posts.getPost(p.id))!.last_error).toMatch(/Missed its time/)
    expect(li.posts()).toBe(0)
  })

  it("never publishes the same post twice when runs overlap", async () => {
    envToken()
    const ids = await Promise.all([due(), due(), due()])
    const li = fakeLinkedIn([201])
    const [r1, r2] = await Promise.all([publisher.runPublisher({ fetchImpl: li.impl }), publisher.runPublisher({ fetchImpl: li.impl })])
    expect([...r1.published, ...r2.published].sort()).toEqual([...ids].sort())
    expect(li.posts()).toBe(3)
  })

  it("publishNow publishes one post immediately", async () => {
    envToken()
    const p = await draft()
    const other = await due()
    const r = await publisher.publishNow(p.id, { fetchImpl: fakeLinkedIn([201]).impl })
    expect(r.outcome).toBe("published")
    expect((await posts.getPost(other))!.status).toBe("scheduled")
  })
})

describe("connection", () => {
  it("refreshes a token close to expiry", async () => {
    process.env.LINKEDIN_CLIENT_ID = "id"
    process.env.LINKEDIN_CLIENT_SECRET = "secret"
    await connection.saveConnection({ access_token: "old", expires_in: 2 * 86400, refresh_token: "ref" }, { urn: "urn:li:person:abc", name: null, picture: null })
    const f = vi.fn(async () => new Response(JSON.stringify({ access_token: "new", expires_in: 60 * 86400 }), { status: 200 }))
    const creds = await connection.getCredentials(f as any)
    expect(creds).toEqual({ token: "new", author: "urn:li:person:abc", source: "oauth" })
    expect((await connection.connectionStatus()).days_left).toBeGreaterThanOrEqual(59)
  })
  it("reports an expired token and lets the env author override", async () => {
    await connection.saveConnection({ access_token: "old", expires_in: 1 }, { urn: "urn:li:person:abc", name: null, picture: null })
    await db.sql`UPDATE settings SET value = jsonb_set(value, '{expires_at}', to_jsonb((NOW() - interval '1 day')::text)) WHERE key = 'linkedin'`
    expect(await connection.getCredentials()).toBeNull()
    expect((await connection.connectionStatus()).state).toBe("expired")
  })
})

describe("metrics import", () => {
  it("updates published posts by link and lists lines that matched nothing", async () => {
    const p = await draft()
    await db.sql`UPDATE posts SET status = 'published', linkedin_urn = 'urn:li:share:555', published_at = NOW(), impressions = 10 WHERE id = ${p.id}`
    const r = await posts.importMetrics([
      { line: 2, urn: "urn:li:share:555", metrics: { reactions: 7 } },
      { line: 3, urn: "urn:li:share:999", metrics: { reactions: 1 } },
    ])
    expect(r).toEqual({ updated: 1, unmatched: [3] })
    const after = await posts.getPost(p.id)
    expect([after!.impressions, after!.reactions]).toEqual([10, 7])
  })
})

describe("feeds", () => {
  const rss = (n: number) =>
    `<rss><channel><title>Blog</title>${Array.from({ length: n }, (_, i) => `<item><title>Post ${i}</title><link>https://blog.test/${i}</link><guid>g${i}</guid><description>Summary of post number ${i}. It has two sentences.</description></item>`).join("")}</channel></rss>`

  it("creates drafts for new items once, first check limited to 3", async () => {
    delete process.env.ANTHROPIC_API_KEY
    delete process.env.OPENAI_API_KEY
    const feed = await feeds.addFeed({ url: "https://blog.test/feed.xml", tone: "professional", use_ai: false, active: true })
    let xml = rss(5)
    const loadPage = vi.fn(async (url: string) => ({ url, finalUrl: url, status: 200, ms: 1, bytes: xml.length, contentType: "application/rss+xml", redirects: [], body: xml, headers: {} }))
    expect(await feeds.checkFeed(feed, { loadPage })).toEqual({ created: 3, error: null })
    const again = (await feeds.listFeeds())[0]
    expect(again.item_count).toBe(3)
    expect(again.last_checked_at).not.toBeNull()
    expect(await feeds.checkFeed(again, { loadPage })).toEqual({ created: 2, error: null })
    expect(await feeds.checkFeed(again, { loadPage })).toEqual({ created: 0, error: null })
    xml = rss(6)
    expect((await feeds.checkFeed(again, { loadPage })).created).toBe(1)
    const { posts: list } = await posts.listPosts({ status: ["draft"] })
    expect(list).toHaveLength(6)
    expect(list.every((p) => p.status === "draft" && p.source_url?.startsWith("https://blog.test/"))).toBe(true)
    // A deleted draft does not come back on the next check.
    await posts.deletePost(list[0].id)
    expect((await feeds.checkFeed(again, { loadPage })).created).toBe(0)
  })
  it("records a feed error instead of throwing", async () => {
    const feed = await feeds.addFeed({ url: "https://blog.test/broken.xml", tone: "professional", use_ai: false, active: true })
    const loadPage = vi.fn(async (url: string) => ({ url, finalUrl: url, status: 200, ms: 1, bytes: 4, contentType: "text/html", redirects: [], body: "<html></html>", headers: {} }))
    const r = await feeds.checkFeed(feed, { loadPage })
    expect(r.created).toBe(0)
    expect(r.error).toMatch(/not an RSS/)
    expect((await feeds.listFeeds())[0].last_error).toMatch(/not an RSS/)
  })
  it("refuses a duplicate feed", async () => {
    await feeds.addFeed({ url: "https://blog.test/a.xml", tone: "professional", use_ai: false, active: true })
    await expect(feeds.addFeed({ url: "https://blog.test/a.xml", tone: "professional", use_ai: false, active: true })).rejects.toMatchObject({ status: 409 })
  })
})

describe("public API", () => {
  const req = (method: string, body?: unknown, auth = `Bearer ${KEY}`) =>
    new Request("http://localhost/api/v1/posts", { method, headers: { authorization: auth, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined })

  it("needs the key, creates drafts and schedules them on request", async () => {
    process.env.POSTLINE_API_KEY = KEY
    await settings.saveSchedule({ timezone: "UTC", slots: [{ weekday: 1, minute: 600 }, { weekday: 3, minute: 600 }] })
    const route = await import("@/app/api/v1/posts/route")
    expect((await route.POST(req("POST", { body: "x" }, "Bearer wrong"))).status).toBe(401)

    const created = await route.POST(req("POST", { body: "Posted from a script, long enough to pass the checks.", schedule: "next" }))
    expect(created.status).toBe(201)
    const j = await created.json()
    expect(j.post.status).toBe("scheduled")
    expect(j.schedule_error).toBeNull()

    const bad = await (await route.POST(req("POST", { body: "x".repeat(3001), schedule: "next" }))).json()
    expect(bad.post.status).toBe("draft")
    expect(bad.schedule_error).toMatch(/3000/)

    const list = await (await route.GET(new Request("http://localhost/api/v1/posts?status=scheduled", { headers: { authorization: `Bearer ${KEY}` } }))).json()
    expect(list.total).toBe(1)
    expect(Object.keys(list.posts[0]).sort()).toEqual(["body", "created_at", "id", "linkedin_urn", "published_at", "scheduled_at", "status"])
  })
})
