// lib/fetch-safe.ts
// Bounded HTTP fetching for articles and feeds: timeouts, a size cap, manual redirects
// and an SSRF guard that refuses private and loopback addresses (unless explicitly allowed).
import { lookup } from "node:dns/promises"
import { isIP } from "node:net"

export const USER_AGENT = process.env.FETCH_USER_AGENT || "Postline/1.0 (+https://github.com/Adnanali5454/postline)"

export interface FetchResult {
  url: string
  finalUrl: string
  status: number
  ms: number
  bytes: number
  contentType: string
  redirects: string[]
  body: string
  headers: Record<string, string>
}

export class BlockedHostError extends Error {}

function privateV4(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number)
  return (
    a === 10 || a === 127 || a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  )
}

function privateV6(ip: string): boolean {
  const v = ip.toLowerCase()
  if (v === "::1" || v === "::") return true
  if (v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80")) return true
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v)
  if (mapped) return privateV4(mapped[1])
  // IPv4-mapped in hex form, which is how URL() normalises [::ffff:127.0.0.1] (to [::ffff:7f00:1]).
  const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(v)
  if (hex) {
    const hi = parseInt(hex[1], 16)
    const lo = parseInt(hex[2], 16)
    return privateV4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`)
  }
  return false
}

export function isPrivateAddress(ip: string): boolean {
  const kind = isIP(ip)
  return kind === 4 ? privateV4(ip) : kind === 6 ? privateV6(ip) : false
}

export const allowPrivateHosts = () => process.env.ALLOW_PRIVATE_HOSTS === "true"

/** Throws BlockedHostError when the URL is not http(s) or resolves to a private address. */
export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new BlockedHostError(`Not a valid URL: ${raw}`)
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new BlockedHostError("Only http and https URLs can be fetched")
  if (url.username || url.password) throw new BlockedHostError("URLs with credentials are not allowed")
  if (allowPrivateHosts()) return url
  const host = url.hostname.replace(/^\[|\]$/g, "")
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal")) throw new BlockedHostError(`Refusing private host ${host}`)
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => [])
  if (addrs.length === 0) throw new BlockedHostError(`Cannot resolve ${host}`)
  if (addrs.some((a) => isPrivateAddress(a.address))) throw new BlockedHostError(`Refusing private address for ${host}`)
  return url
}

export async function fetchPage(
  raw: string,
  opts: { timeoutMs?: number; maxBytes?: number; maxRedirects?: number; accept?: string } = {},
): Promise<FetchResult> {
  const timeoutMs = opts.timeoutMs ?? 15_000
  const maxBytes = opts.maxBytes ?? 5_000_000
  const maxRedirects = opts.maxRedirects ?? 5
  const redirects: string[] = []
  const started = Date.now()
  let current = raw

  for (let hop = 0; ; hop++) {
    await assertPublicUrl(current)
    const res = await fetch(current, {
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "user-agent": USER_AGENT, accept: opts.accept ?? "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5" },
    })
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      if (hop >= maxRedirects) throw new Error(`Too many redirects from ${raw}`)
      const next = new URL(res.headers.get("location")!, current).toString()
      redirects.push(current)
      await res.body?.cancel()
      current = next
      continue
    }

    // Read at most maxBytes; a huge page should not exhaust memory.
    const chunks: Uint8Array[] = []
    let bytes = 0
    const reader = res.body?.getReader()
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        bytes += value.byteLength
        if (bytes > maxBytes) {
          await reader.cancel()
          break
        }
        chunks.push(value)
      }
    }
    const body = new TextDecoder("utf-8", { fatal: false }).decode(Buffer.concat(chunks))
    return {
      url: raw,
      finalUrl: current,
      status: res.status,
      ms: Date.now() - started,
      bytes,
      contentType: res.headers.get("content-type") || "",
      redirects,
      body,
      headers: Object.fromEntries(res.headers.entries()),
    }
  }
}
