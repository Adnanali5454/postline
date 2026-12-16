import { parseCsv } from "@/lib/csv"

/**
 * Post metrics. LinkedIn does not give members their post analytics over the API, so Postline takes them
 * from you: typed in on a post, or pasted as CSV. Pure parsing here, unit tested.
 */

export const METRICS = ["impressions", "reactions", "comments", "reposts", "clicks"] as const
export type Metric = (typeof METRICS)[number]
export type Metrics = Partial<Record<Metric, number | null>>

const ALIASES: Record<string, Metric> = {
  impressions: "impressions",
  views: "impressions",
  reactions: "reactions",
  likes: "reactions",
  comments: "comments",
  reposts: "reposts",
  shares: "reposts",
  clicks: "clicks",
}

/** Find the post URN in a LinkedIn post link or a bare URN. */
export function urnFromLink(value: string): string | null {
  const v = decodeURIComponent(value.trim())
  const m = /urn:li:(share|ugcPost|activity):(\d+)/.exec(v)
  if (m) return `urn:li:${m[1]}:${m[2]}`
  const slug = /linkedin\.com\/posts\/[^?#]*-(share|ugcpost|activity)-(\d+)/i.exec(v)
  if (slug) return `urn:li:${slug[1].toLowerCase() === "ugcpost" ? "ugcPost" : slug[1].toLowerCase()}:${slug[2]}`
  return null
}

export function toCount(raw: string | undefined): number | null {
  if (raw === undefined) return null
  const s = raw.trim().replace(/[,\s]/g, "")
  if (s === "") return null
  const m = /^(\d+(?:\.\d+)?)([kKmM]?)$/.exec(s)
  if (!m) return null
  const n = Number(m[1]) * (m[2].toLowerCase() === "k" ? 1000 : m[2].toLowerCase() === "m" ? 1_000_000 : 1)
  return Math.round(n)
}

export interface MetricsRow {
  line: number
  urn: string
  metrics: Metrics
}

/**
 * CSV with a header row: a `url` (or `link`, `post`, `urn`) column with the post's link, plus any of
 * impressions, reactions, comments, reposts, clicks (views, likes and shares are accepted as aliases).
 */
export function parseMetricsCsv(text: string): { rows: MetricsRow[]; skipped: number[]; error: string | null } {
  const table = parseCsv(text)
  if (table.length === 0) return { rows: [], skipped: [], error: "The file is empty." }
  const header = table[0].map((h) => h.trim().toLowerCase())
  const iLink = header.findIndex((h) => ["url", "link", "post", "post url", "post link", "urn"].includes(h))
  if (iLink < 0) return { rows: [], skipped: [], error: "Add a column named url with each post's link." }
  const cols = header.map((h) => ALIASES[h] ?? null)
  if (!cols.some(Boolean)) return { rows: [], skipped: [], error: "Add at least one column: impressions, reactions, comments, reposts or clicks." }

  const rows: MetricsRow[] = []
  const skipped: number[] = []
  table.slice(1).forEach((r, idx) => {
    const urn = urnFromLink(r[iLink] ?? "")
    if (!urn) return skipped.push(idx + 2)
    const metrics: Metrics = {}
    cols.forEach((m, i) => {
      if (!m) return
      const n = toCount(r[i])
      if (n !== null) metrics[m] = n
    })
    rows.push({ line: idx + 2, urn, metrics })
  })
  return { rows, skipped, error: null }
}

/** Engagement rate: reactions, comments, reposts and clicks per impression. */
export function engagementRate(m: Metrics): number | null {
  if (!m.impressions) return null
  const engaged = (m.reactions ?? 0) + (m.comments ?? 0) + (m.reposts ?? 0) + (m.clicks ?? 0)
  return engaged / m.impressions
}
