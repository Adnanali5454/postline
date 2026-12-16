/**
 * Post text helpers. Pure functions, unit tested.
 *
 * LinkedIn's Posts API reads `commentary` in its "little text" format, where | { } @ [ ] ( ) < > # \ * _ ~
 * are reserved. An unescaped reserved character does not fail the request: LinkedIn silently cuts the post
 * off at that point (the well-known "my post stopped at the first bracket" problem). toLittleText escapes
 * every reserved character, except a # that starts a hashtag (#word), which stays clickable.
 */

/** LinkedIn's limit for the text of a member post. */
export const MAX_POST_CHARS = 3000
/** Roughly where the feed folds a post behind "…see more". */
export const FOLD_CHARS = 210
export const FOLD_LINES = 3

const RESERVED = new Set(["|", "{", "}", "@", "[", "]", "(", ")", "<", ">", "#", "\\", "*", "_", "~"])

export function toLittleText(text: string): string {
  const chars = Array.from(text.replace(/\r\n?/g, "\n"))
  let out = ""
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i]
    if (c === "#" && isHashtagStart(chars, i)) {
      out += c
      continue
    }
    out += RESERVED.has(c) ? `\\${c}` : c
  }
  return out
}

/** A # starts a hashtag when it follows a non-word character (or the start) and a letter or digit follows it. */
function isHashtagStart(chars: string[], i: number): boolean {
  const prev = i > 0 ? chars[i - 1] : ""
  const next = chars[i + 1] ?? ""
  if (prev && /[\p{L}\p{N}_#]/u.test(prev)) return false
  return /[\p{L}\p{N}]/u.test(next)
}

/** Length the way LinkedIn counts it (code points, not UTF-16 units). */
export function postLength(text: string): number {
  return Array.from(text).length
}

/** The part of the post people see before "…see more". */
export function foldPreview(text: string): { visible: string; folded: boolean } {
  const lines = text.split("\n")
  let visible = lines.slice(0, FOLD_LINES).join("\n")
  let folded = lines.length > FOLD_LINES
  if (postLength(visible) > FOLD_CHARS) {
    visible = Array.from(visible).slice(0, FOLD_CHARS).join("").replace(/\s+\S*$/, "")
    folded = true
  }
  return { visible: visible.trimEnd(), folded: folded && visible.trim() !== text.trim() }
}

export function extractHashtags(text: string): string[] {
  const tags = new Set<string>()
  for (const m of text.matchAll(/(^|[^\p{L}\p{N}_#])#([\p{L}\p{N}][\p{L}\p{N}_]*)/gu)) tags.add(m[2])
  return [...tags]
}

export interface LintIssue {
  level: "error" | "warning" | "tip"
  code: string
  message: string
}

/** Checks a post before it goes out. Errors block scheduling; warnings and tips are advice. */
export function lintPost(text: string, opts: { hasImage?: boolean } = {}): LintIssue[] {
  const issues: LintIssue[] = []
  const body = text.trim()
  const len = postLength(body)
  if (!body && !opts.hasImage) issues.push({ level: "error", code: "empty", message: "The post is empty." })
  if (len > MAX_POST_CHARS) issues.push({ level: "error", code: "too_long", message: `The post is ${len} characters; LinkedIn allows ${MAX_POST_CHARS}.` })
  if (!body) return issues

  const firstLine = body.split("\n")[0].trim()
  if (postLength(firstLine) > 150) issues.push({ level: "warning", code: "long_hook", message: "The first line is long. A short opening line shows fully above the fold." })
  const tags = extractHashtags(body)
  if (tags.length > 5) issues.push({ level: "warning", code: "many_hashtags", message: `${tags.length} hashtags. Three to five usually reads better.` })
  if (/https?:\/\/\S+/i.test(body)) issues.push({ level: "tip", code: "has_link", message: "Posts with links in the text often reach fewer people. Consider putting the link in the first comment." })
  if (/[^\n]{400,}/.test(body)) issues.push({ level: "tip", code: "wall_of_text", message: "A paragraph runs past 400 characters. Short paragraphs are easier to read on a phone." })
  if (/@[\p{L}]/u.test(body)) issues.push({ level: "tip", code: "mention", message: "@names are posted as plain text; LinkedIn mentions need the person's URN." })
  if (len > 0 && len < 40 && !opts.hasImage) issues.push({ level: "tip", code: "very_short", message: "Very short posts tend to get little reach without an image." })
  return issues
}

export const hasErrors = (issues: LintIssue[]) => issues.some((i) => i.level === "error")

const STOPWORDS = new Set(
  (
    "about above after again against also among another because been before being below between both could does doing down during each " +
    "every from further have having here hers herself himself into itself just more most much must myself only other ought ours " +
    "ourselves over same shall should some such than that their theirs them themselves then there these they this those through " +
    "under until very were what when where which while whom with would your yours yourself yourselves will want like make made " +
    "many first last next year years time times thing things people really still even well back made using used read post blog " +
    "today week work works working need needs know think said says best better good great new"
  ).split(" "),
)

/** Hashtag ideas from the words a post uses most. Local and free: no AI needed. */
export function suggestHashtags(text: string, opts: { exclude?: string[]; limit?: number; always?: string[] } = {}): string[] {
  const limit = opts.limit ?? 5
  const existing = new Set([...extractHashtags(text), ...(opts.exclude ?? [])].map((t) => t.toLowerCase()))
  const counts = new Map<string, number>()
  const plain = text.replace(/https?:\/\/\S+/g, " ").replace(/#[\p{L}\p{N}_]+/gu, " ")
  for (const w of plain.toLowerCase().match(/[\p{L}][\p{L}\p{N}-]{3,}/gu) ?? []) {
    const word = w.replace(/-+$/, "").replace(/-/g, "")
    if (word.length < 4 || STOPWORDS.has(word) || existing.has(word)) continue
    counts.set(word, (counts.get(word) ?? 0) + 1)
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length || a[0].localeCompare(b[0])).map(([w]) => w)
  const always = (opts.always ?? []).map((t) => t.replace(/^#/, "")).filter((t) => t && !existing.has(t.toLowerCase()))
  return [...new Set([...always, ...ranked])].slice(0, limit)
}

/** Append hashtags on their own line at the end, skipping ones already in the text. */
export function appendHashtags(text: string, tags: string[]): string {
  const have = new Set(extractHashtags(text).map((t) => t.toLowerCase()))
  const add = tags.map((t) => t.replace(/^#/, "").trim()).filter((t) => t && !have.has(t.toLowerCase()))
  if (add.length === 0) return text
  return `${text.trimEnd()}\n\n${add.map((t) => `#${t}`).join(" ")}`
}

/** Public URL of a post from its URN (urn:li:share:… or urn:li:ugcPost:…). */
export function linkedinPostUrl(urn: string | null | undefined): string | null {
  if (!urn || !/^urn:li:(share|ugcPost|activity):[0-9]+$/.test(urn)) return null
  return `https://www.linkedin.com/feed/update/${urn}/`
}

/** Strip HTML to readable text, for articles and feed items. */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

export function decodeEntities(s: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "-", ndash: "-", hellip: "...", rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"' }
  return s.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m
    }
    return named[e.toLowerCase()] ?? m
  })
}
