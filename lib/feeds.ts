import { XMLParser } from "fast-xml-parser"
import { z } from "zod"

import { draftPosts, templateDraft } from "@/lib/ai"
import { sql } from "@/lib/db"
import { fetchPage } from "@/lib/fetch-safe"
import { createDraft } from "@/lib/posts"
import { getVoice, TONES, type Tone } from "@/lib/settings"
import { decodeEntities, htmlToText } from "@/lib/text"

/**
 * Blog to LinkedIn: watch RSS or Atom feeds and turn each new article into a draft for review. Nothing is
 * scheduled automatically; drafts wait in the Drafts list. Each item is drafted once (source_key is unique).
 */

export interface FeedItem {
  key: string
  title: string
  link: string | null
  summary: string
  published: string | null
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  processEntities: false,
  htmlEntities: false,
  textNodeName: "#text",
  isArray: (name) => ["item", "entry", "link"].includes(name),
})

const text = (v: unknown): string => {
  if (v == null) return ""
  if (typeof v === "string" || typeof v === "number") return String(v)
  if (typeof v === "object" && "#text" in (v as any)) return String((v as any)["#text"])
  return ""
}

const clean = (s: string) => decodeEntities(s.replace(/^<!\[CDATA\[|\]\]>$/g, "")).trim()

/** Parse RSS 2.0, RSS 1.0 (RDF) or Atom. Pure, unit tested. Entity expansion is off, so hostile XML cannot blow up. */
export function parseFeed(xml: string): { title: string; items: FeedItem[] } {
  if (/<!ENTITY/i.test(xml)) throw new Error("Feeds with entity declarations are not supported.")
  const doc = parser.parse(xml)
  const channel = doc.rss?.channel ?? doc["rdf:RDF"]?.channel
  const rawItems: any[] = doc.rss?.channel?.item ?? doc["rdf:RDF"]?.item ?? doc.feed?.entry ?? []
  const title = clean(text(channel?.title ?? doc.feed?.title))
  if (!doc.rss && !doc.feed && !doc["rdf:RDF"]) throw new Error("This is not an RSS or Atom feed.")

  const items: FeedItem[] = rawItems.map((it) => {
    const links: any[] = it.link ?? []
    const link =
      links.map((l) => (typeof l === "string" ? l : l?.["@_rel"] === "alternate" || !l?.["@_rel"] ? (l?.["@_href"] ?? text(l)) : null)).find(Boolean) ?? null
    const summaryHtml = clean(text(it["content:encoded"] ?? it.content ?? it.description ?? it.summary))
    const guid = clean(text(it.guid ?? it.id)) || link || clean(text(it.title))
    const date = clean(text(it.pubDate ?? it.published ?? it.updated ?? it["dc:date"]))
    const parsed = date ? new Date(date) : null
    return {
      key: guid.slice(0, 500),
      title: htmlToText(clean(text(it.title))),
      link: link ? String(link).trim() : null,
      summary: htmlToText(summaryHtml).slice(0, 6000),
      published: parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : null,
    }
  })
  return { title, items: items.filter((i) => i.key) }
}

export interface Feed {
  id: string
  url: string
  title: string
  tone: Tone
  use_ai: boolean
  active: boolean
  item_count: number
  last_checked_at: string | null
  last_error: string | null
  created_at: string
}

export const FeedInput = z.object({
  url: z.string().trim().url().max(2000).refine((u) => /^https?:\/\//i.test(u), "Use an http or https URL"),
  tone: z.enum(TONES).default("professional"),
  use_ai: z.boolean().default(true),
  active: z.boolean().default(true),
})

export async function listFeeds(): Promise<Feed[]> {
  return (await sql`SELECT * FROM feeds ORDER BY created_at`) as Feed[]
}

export async function addFeed(input: z.infer<typeof FeedInput>): Promise<Feed> {
  const rows = await sql`
    INSERT INTO feeds (url, tone, use_ai, active) VALUES (${input.url}, ${input.tone}, ${input.use_ai}, ${input.active})
    ON CONFLICT (url) DO NOTHING RETURNING *`
  if (!rows[0]) throw Object.assign(new Error("That feed is already added."), { status: 409 })
  return rows[0] as Feed
}

export async function updateFeed(id: string, patch: Partial<z.infer<typeof FeedInput>>): Promise<Feed | null> {
  const rows = await sql`
    UPDATE feeds SET tone = COALESCE(${patch.tone ?? null}, tone), use_ai = COALESCE(${patch.use_ai ?? null}, use_ai),
      active = COALESCE(${patch.active ?? null}, active)
    WHERE id = ${id} RETURNING *`
  return (rows[0] as Feed) ?? null
}

export async function deleteFeed(id: string): Promise<boolean> {
  const gone = (await sql`DELETE FROM feeds WHERE id = ${id} RETURNING id`).length > 0
  if (gone) await sql`DELETE FROM feed_seen WHERE source_key LIKE ${`feed:${id}:%`}`
  return gone
}

/** On the first check only the newest few items become drafts, so adding a feed with years of posts is calm. */
const FIRST_CHECK_ITEMS = 3
const MAX_PER_CHECK = 10

/** `loadPage` replaces the SSRF-guarded page fetch and `fetchImpl` the AI call, for tests. */
export async function checkFeed(
  feed: Feed,
  opts: { fetchImpl?: typeof fetch; loadPage?: typeof fetchPage } = {},
): Promise<{ created: number; error: string | null }> {
  try {
    const page = await (opts.loadPage ?? fetchPage)(feed.url, { timeoutMs: 15_000, maxBytes: 5_000_000, accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.5" })
    if (page.status >= 400) throw new Error(`The feed answered ${page.status}`)
    const parsed = parseFeed(page.body)
    const firstCheck = !feed.last_checked_at
    const items = parsed.items
      .slice()
      .sort((a, b) => (b.published ?? "").localeCompare(a.published ?? ""))
      .slice(0, firstCheck ? FIRST_CHECK_ITEMS : MAX_PER_CHECK)
    const voice = await getVoice()
    let created = 0
    for (const item of items) {
      const sourceKey = `feed:${feed.id}:${item.key}`
      // Claim the item first: a second run, or a deleted draft, never brings it back.
      const fresh = await sql`INSERT INTO feed_seen (source_key) VALUES (${sourceKey}) ON CONFLICT DO NOTHING RETURNING source_key`
      if (!fresh.length) continue
      try {
        const source = { kind: "article" as const, title: item.title, text: item.summary || item.title, url: item.link }
        const body = feed.use_ai ? (await draftPosts(source, [feed.tone], voice, opts.fetchImpl))[0].body : templateDraft(source, voice)
        const post = await createDraft({
          body,
          notes: item.link ? `From ${parsed.title || "a feed"}: ${item.link}` : `From ${parsed.title || "a feed"}`,
          status: "draft",
          tone: feed.tone,
          source_url: item.link,
          source_title: item.title || null,
          source_key: sourceKey,
        })
        if (post) created++
      } catch (err) {
        await sql`DELETE FROM feed_seen WHERE source_key = ${sourceKey}`
        throw err
      }
    }
    await sql`
      UPDATE feeds SET title = ${parsed.title || feed.title}, last_checked_at = NOW(), last_error = NULL, item_count = item_count + ${created}
      WHERE id = ${feed.id}`
    return { created, error: null }
  } catch (err) {
    const message = (err instanceof Error ? err.message : String(err)).slice(0, 300)
    await sql`UPDATE feeds SET last_checked_at = NOW(), last_error = ${message} WHERE id = ${feed.id}`
    return { created: 0, error: message }
  }
}

export async function checkAllFeeds(): Promise<{ feeds: number; created: number; errors: number }> {
  const feeds = (await listFeeds()).filter((f) => f.active)
  let created = 0
  let errors = 0
  for (const f of feeds) {
    const r = await checkFeed(f)
    created += r.created
    if (r.error) errors++
  }
  return { feeds: feeds.length, created, errors }
}
