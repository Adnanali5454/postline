import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  apiVersion, authorizeUrl, classify, createPost, exchangeCode, fetchProfile, isAuthorUrn, LinkedInError, oauthConfigured,
  refreshAccessToken, scopes, uploadImage,
} from "@/lib/linkedin"

type Call = { url: string; init: RequestInit }
function fakeFetch(responses: Array<Response | Error>) {
  const calls: Call[] = []
  const impl = vi.fn(async (url: any, init: any) => {
    calls.push({ url: String(url), init })
    const next = responses.shift()
    if (!next) throw new Error("unexpected call")
    if (next instanceof Error) throw next
    return next
  })
  return { impl: impl as unknown as typeof fetch, calls }
}
const json = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" }, ...init })

const ENV = { ...process.env }
beforeEach(() => {
  process.env.LINKEDIN_CLIENT_ID = "client-id"
  process.env.LINKEDIN_CLIENT_SECRET = "client-secret"
  process.env.NEXT_PUBLIC_APP_URL = "https://posts.example.com"
  delete process.env.LINKEDIN_SCOPES
  delete process.env.LINKEDIN_API_VERSION
})
afterEach(() => {
  process.env = { ...ENV }
})

describe("configuration", () => {
  it("uses a supported default API version and accepts a valid override", () => {
    expect(apiVersion()).toBe("202605")
    process.env.LINKEDIN_API_VERSION = "202601"
    expect(apiVersion()).toBe("202601")
    process.env.LINKEDIN_API_VERSION = "2026-01"
    expect(apiVersion()).toBe("202605")
  })
  it("knows when OAuth is configured", () => {
    expect(oauthConfigured()).toBe(true)
    delete process.env.LINKEDIN_CLIENT_SECRET
    expect(oauthConfigured()).toBe(false)
  })
  it("builds the authorization URL with state, scopes and the callback", () => {
    const u = new URL(authorizeUrl("state-123"))
    expect(u.origin + u.pathname).toBe("https://www.linkedin.com/oauth/v2/authorization")
    expect(u.searchParams.get("client_id")).toBe("client-id")
    expect(u.searchParams.get("state")).toBe("state-123")
    expect(u.searchParams.get("redirect_uri")).toBe("https://posts.example.com/api/linkedin/callback")
    expect(u.searchParams.get("scope")).toBe("openid profile w_member_social")
    process.env.LINKEDIN_SCOPES = "w_member_social"
    expect(scopes()).toBe("w_member_social")
  })
})

describe("classify", () => {
  it("maps statuses to what the publisher should do", () => {
    expect(classify(401)).toBe("auth")
    expect(classify(403)).toBe("auth")
    expect(classify(429)).toBe("rate_limit")
    expect(classify(500)).toBe("transient")
    expect(classify(503)).toBe("transient")
    expect(classify(408)).toBe("transient")
    expect(classify(400)).toBe("invalid")
    expect(classify(422)).toBe("invalid")
  })
})

describe("isAuthorUrn", () => {
  it("accepts person and organization URNs only", () => {
    expect(isAuthorUrn("urn:li:person:Ab_c-1")).toBe(true)
    expect(isAuthorUrn("urn:li:organization:123")).toBe(true)
    expect(isAuthorUrn("urn:li:share:123")).toBe(false)
    expect(isAuthorUrn("urn:li:person:")).toBe(false)
    expect(isAuthorUrn("urn:li:person:a b")).toBe(false)
  })
})

describe("token calls", () => {
  it("exchanges a code with a form body", async () => {
    const f = fakeFetch([json({ access_token: "tok", expires_in: 5184000, refresh_token: "ref", scope: "openid" })])
    const t = await exchangeCode("the-code", f.impl)
    expect(t.access_token).toBe("tok")
    const body = new URLSearchParams(String(f.calls[0].init.body))
    expect(body.get("grant_type")).toBe("authorization_code")
    expect(body.get("code")).toBe("the-code")
    expect(body.get("redirect_uri")).toBe("https://posts.example.com/api/linkedin/callback")
    expect(body.get("client_secret")).toBe("client-secret")
  })
  it("fails clearly when no token comes back", async () => {
    const f = fakeFetch([json({})])
    await expect(exchangeCode("c", f.impl)).rejects.toMatchObject({ kind: "invalid" })
  })
  it("reports LinkedIn's error message and kind", async () => {
    const f = fakeFetch([json({ error: "invalid_grant", error_description: "The code expired" }, { status: 400 })])
    const err = (await exchangeCode("c", f.impl).catch((e) => e)) as LinkedInError
    expect(err).toBeInstanceOf(LinkedInError)
    expect(err.kind).toBe("invalid")
    expect(err.status).toBe(400)
    expect(err.message).toContain("The code expired")
  })
  it("refreshes a token", async () => {
    const f = fakeFetch([json({ access_token: "new", expires_in: 100 })])
    expect((await refreshAccessToken("r", f.impl)).access_token).toBe("new")
    expect(new URLSearchParams(String(f.calls[0].init.body)).get("grant_type")).toBe("refresh_token")
  })
  it("turns network errors into transient errors", async () => {
    const f = fakeFetch([new TypeError("fetch failed")])
    await expect(refreshAccessToken("r", f.impl)).rejects.toMatchObject({ kind: "transient" })
  })
})

describe("fetchProfile", () => {
  it("returns the person URN from userinfo", async () => {
    const f = fakeFetch([json({ sub: "abc123", name: "Sam Example", picture: "https://img.test/p.jpg" })])
    expect(await fetchProfile("tok", f.impl)).toEqual({ urn: "urn:li:person:abc123", name: "Sam Example", picture: "https://img.test/p.jpg" })
    expect((f.calls[0].init.headers as any).Authorization).toBe("Bearer tok")
  })
  it("fails without a member id and classifies 401 as auth", async () => {
    await expect(fetchProfile("t", fakeFetch([json({ name: "x" })]).impl)).rejects.toMatchObject({ kind: "invalid" })
    await expect(fetchProfile("t", fakeFetch([new Response("nope", { status: 401 })]).impl)).rejects.toMatchObject({ kind: "auth", status: 401 })
  })
})

describe("createPost", () => {
  it("posts escaped text with the versioned REST headers and returns the URN", async () => {
    const f = fakeFetch([new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:share:7001" } })])
    const urn = await createPost({ token: "tok", author: "urn:li:person:abc", text: "Hello (world) #tag @me" }, f.impl)
    expect(urn).toBe("urn:li:share:7001")
    const { url, init } = f.calls[0]
    expect(url).toBe("https://api.linkedin.com/rest/posts")
    const h = init.headers as Record<string, string>
    expect(h["LinkedIn-Version"]).toBe("202605")
    expect(h["X-Restli-Protocol-Version"]).toBe("2.0.0")
    const body = JSON.parse(String(init.body))
    expect(body.commentary).toBe("Hello \\(world\\) #tag \\@me")
    expect(body.author).toBe("urn:li:person:abc")
    expect(body.visibility).toBe("PUBLIC")
    expect(body.lifecycleState).toBe("PUBLISHED")
    expect(body.content).toBeUndefined()
  })
  it("attaches an image with alt text", async () => {
    const f = fakeFetch([new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:share:1" } })])
    await createPost({ token: "t", author: "urn:li:organization:9", text: "x", image: { urn: "urn:li:image:C4", alt: "A chart" } }, f.impl)
    expect(JSON.parse(String(f.calls[0].init.body)).content).toEqual({ media: { id: "urn:li:image:C4", altText: "A chart" } })
  })
  it("returns null when LinkedIn accepts the post without an id", async () => {
    expect(await createPost({ token: "t", author: "urn:li:person:a", text: "x" }, fakeFetch([new Response(null, { status: 201 })]).impl)).toBeNull()
  })
  it("refuses a bad author before calling LinkedIn", async () => {
    const f = fakeFetch([])
    await expect(createPost({ token: "t", author: "me", text: "x" }, f.impl)).rejects.toMatchObject({ kind: "invalid" })
    expect(f.calls).toHaveLength(0)
  })
  it("classifies rate limits and server errors", async () => {
    await expect(createPost({ token: "t", author: "urn:li:person:a", text: "x" }, fakeFetch([new Response("slow down", { status: 429 })]).impl)).rejects.toMatchObject({ kind: "rate_limit" })
    await expect(createPost({ token: "t", author: "urn:li:person:a", text: "x" }, fakeFetch([new Response("oops", { status: 502 })]).impl)).rejects.toMatchObject({ kind: "transient" })
  })
})

describe("uploadImage", () => {
  it("initializes the upload, PUTs the bytes and returns the image URN", async () => {
    const f = fakeFetch([json({ value: { uploadUrl: "https://upload.test/abc", image: "urn:li:image:D1" } }), new Response(null, { status: 201 })])
    const urn = await uploadImage("tok", "urn:li:person:a", new Uint8Array([1, 2, 3]), "image/png", f.impl)
    expect(urn).toBe("urn:li:image:D1")
    expect(JSON.parse(String(f.calls[0].init.body))).toEqual({ initializeUploadRequest: { owner: "urn:li:person:a" } })
    expect(f.calls[1].url).toBe("https://upload.test/abc")
    expect(f.calls[1].init.method).toBe("PUT")
    expect((f.calls[1].init.headers as any)["Content-Type"]).toBe("image/png")
  })
  it("fails when no upload URL comes back", async () => {
    await expect(uploadImage("t", "urn:li:person:a", new Uint8Array([1]), "image/png", fakeFetch([json({ value: {} })]).impl)).rejects.toMatchObject({ kind: "transient" })
  })
})
