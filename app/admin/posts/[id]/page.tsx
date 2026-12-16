"use client"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Archive, ArrowLeft, CalendarPlus, Copy, ExternalLink, Hash, ImagePlus, Loader2, Send, Sparkles, Trash2, Undo2 } from "lucide-react"
import { toast } from "sonner"

import { api, timeAgo, when } from "@/components/app/api"
import { LinkedInPreview } from "@/components/app/post-bits"
import { StatusBadge } from "@/components/app/status-badge"
import type { Post } from "@/components/app/types"
import { TONE_LABEL, TONES } from "@/components/app/types"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { appendHashtags, extractHashtags, lintPost, linkedinPostUrl, MAX_POST_CHARS, postLength } from "@/lib/text"
import { cn } from "@/lib/utils"

const EDITABLE = ["idea", "draft", "scheduled", "failed", "archived"]
const selectClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
const LEVEL_STYLE = { error: "text-rose-700", warning: "text-amber-700", tip: "text-muted-foreground" } as const

/** datetime-local value in the browser's zone. */
function toLocalInput(iso: string | null): string {
  const d = iso ? new Date(iso) : new Date(Date.now() + 3600_000)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function EditorPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const [post, setPost] = useState<Post | null>(null)
  const [body, setBody] = useState("")
  const [notes, setNotes] = useState("")
  const [tone, setTone] = useState<string>("")
  const [saving, setSaving] = useState<"idle" | "dirty" | "saving" | "saved">("idle")
  const [author, setAuthor] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [when_, setWhen] = useState("")
  const [tags, setTags] = useState<string[]>([])
  const [variants, setVariants] = useState<{ tone: string; body: string; via: string; error?: string }[] | null>(null)
  const [rewriteTone, setRewriteTone] = useState("hook-first")
  const [imgVersion, setImgVersion] = useState(0)
  const [alt, setAlt] = useState("")
  const [metrics, setMetrics] = useState<Record<string, string>>({})
  const fileRef = useRef<HTMLInputElement>(null)
  const lastSaved = useRef({ body: "", notes: "", tone: "" })

  const apply = useCallback((p: Post) => {
    setPost(p)
    setBody(p.body)
    setNotes(p.notes)
    setTone(p.tone ?? "")
    setAlt(p.image?.alt_text ?? "")
    setWhen(toLocalInput(p.scheduled_at))
    setMetrics(Object.fromEntries(["impressions", "reactions", "comments", "reposts", "clicks"].map((k) => [k, (p as any)[k] === null ? "" : String((p as any)[k])])))
    lastSaved.current = { body: p.body, notes: p.notes, tone: p.tone ?? "" }
    setSaving("idle")
  }, [])

  useEffect(() => {
    api<{ post: Post }>(`/api/admin/posts/${id}`).then((r) => apply(r.post)).catch((e) => toast.error(e.message))
    api<{ connection: { name: string | null } }>("/api/admin/connection").then((r) => setAuthor(r.connection.name)).catch(() => {})
  }, [id, apply])

  const editable = !!post && EDITABLE.includes(post.status)

  const save = useCallback(async () => {
    if (!post || !editable) return
    const changed = body !== lastSaved.current.body || notes !== lastSaved.current.notes || tone !== lastSaved.current.tone
    if (!changed) return
    setSaving("saving")
    try {
      const r = await api<{ post: Post }>(`/api/admin/posts/${id}`, { method: "PUT", json: { body, notes, tone: tone || null } })
      lastSaved.current = { body, notes, tone }
      setPost(r.post)
      setSaving("saved")
    } catch (e: any) {
      setSaving("dirty")
      toast.error(e.message)
    }
  }, [post, editable, body, notes, tone, id])

  // Autosave a moment after typing stops.
  useEffect(() => {
    if (!post || !editable) return
    if (body === lastSaved.current.body && notes === lastSaved.current.notes && tone === lastSaved.current.tone) return
    setSaving("dirty")
    const t = setTimeout(save, 1200)
    return () => clearTimeout(t)
  }, [body, notes, tone, post, editable, save])

  const issues = useMemo(() => lintPost(body, { hasImage: !!post?.image }), [body, post?.image])
  const length = postLength(body)
  const blocking = issues.some((i) => i.level === "error")

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key)
    try {
      await save()
      await fn()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(null)
    }
  }

  const call = (path: string, method: string, json?: unknown) => api<{ post: Post; outcome?: string }>(`/api/admin/posts/${id}${path}`, { method, json })

  if (!post) return <div className="grid gap-6 lg:grid-cols-[1fr_400px]"><Skeleton className="h-96" /><Skeleton className="h-96" /></div>

  const urnUrl = linkedinPostUrl(post.linkedin_urn)
  const imageUrl = post.image ? `/api/admin/posts/${id}/image?v=${imgVersion}` : null

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="sm" asChild><Link href={post.status === "published" ? "/admin/published" : post.status === "scheduled" ? "/admin/queue" : "/admin/drafts"}><ArrowLeft className="size-4" /> Back</Link></Button>
        <StatusBadge status={post.status} />
        {post.scheduled_at && post.status !== "published" && <span className="text-sm text-muted-foreground">for {when(post.scheduled_at)}</span>}
        {post.published_at && <span className="text-sm text-muted-foreground">on {when(post.published_at)}</span>}
        <span className="ml-auto text-xs text-muted-foreground">
          {saving === "saving" ? "Saving…" : saving === "dirty" ? "Unsaved changes" : saving === "saved" ? "Saved" : `Edited ${timeAgo(post.updated_at)}`}
        </span>
      </div>

      {post.status === "failed" && post.last_error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{post.last_error}</div>}
      {post.status === "scheduled" && post.last_error && <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Retrying: {post.last_error}</div>}

      <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
        <div className="space-y-4">
          <Card>
            <CardContent className="space-y-3 p-4">
              <Textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "s") { e.preventDefault(); save() } }}
                disabled={!editable}
                placeholder={post.status === "idea" ? "Jot the idea down. Shape it into a post later." : "Write your post. The first line is what people see before “…see more”."}
                className="min-h-[340px] resize-y border-0 p-0 text-[15px] leading-relaxed shadow-none focus-visible:ring-0"
                aria-label="Post text"
              />
              <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-xs">
                <span className={cn("tabular-nums", length > MAX_POST_CHARS ? "font-medium text-rose-700" : "text-muted-foreground")}>{length} / {MAX_POST_CHARS}</span>
                <span className="text-muted-foreground">· {extractHashtags(body).length} hashtags</span>
                {editable && (
                  <div className="ml-auto flex gap-1.5">
                    <Button size="sm" variant="ghost" onClick={async () => setTags((await api<{ hashtags: string[] }>("/api/admin/ai/hashtags", { method: "POST", json: { body } })).hashtags)}>
                      <Hash className="size-3.5" /> Hashtags
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()}><ImagePlus className="size-3.5" /> {post.image ? "Replace image" : "Image"}</Button>
                  </div>
                )}
              </div>
              {tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {tags.map((t) => (
                    <button key={t} onClick={() => { setBody(appendHashtags(body, [t])); setTags(tags.filter((x) => x !== t)) }} className="rounded-full border px-2.5 py-0.5 text-xs hover:border-primary hover:text-primary">#{t}</button>
                  ))}
                  <button onClick={() => { setBody(appendHashtags(body, tags)); setTags([]) }} className="text-xs text-primary hover:underline">Add all</button>
                </div>
              )}
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/gif"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ""
                  if (!f) return
                  await run("image", async () => {
                    const fd = new FormData()
                    fd.set("file", f)
                    fd.set("alt", alt)
                    const res = await fetch(`/api/admin/posts/${id}/image`, { method: "POST", body: fd })
                    const j = await res.json()
                    if (!res.ok) throw new Error(j.error || "Upload failed")
                    setPost(j.post)
                    setImgVersion((v) => v + 1)
                  })
                }}
              />
            </CardContent>
          </Card>

          {issues.length > 0 && (
            <ul className="space-y-1 text-sm">
              {issues.map((i) => <li key={i.code} className={LEVEL_STYLE[i.level]}>{i.level === "error" ? "✕" : i.level === "warning" ? "!" : "·"} {i.message}</li>)}
            </ul>
          )}

          {post.image && (
            <Card>
              <CardContent className="flex items-center gap-4 p-4">
                <img src={imageUrl!} alt="" className="size-16 rounded-md border object-cover" />
                <div className="flex-1 space-y-1.5">
                  <Label htmlFor="alt" className="text-xs">Image description (alt text)</Label>
                  <Input id="alt" value={alt} disabled={!editable} onChange={(e) => setAlt(e.target.value)} onBlur={() => api(`/api/admin/posts/${id}/image`, { method: "PATCH", json: { alt } }).catch((e) => toast.error(e.message))} placeholder="What the image shows, for screen readers" />
                </div>
                {editable && <Button size="sm" variant="ghost" onClick={() => run("img-del", async () => { setPost((await call("/image", "DELETE")).post) })}><Trash2 className="size-4" /></Button>}
              </CardContent>
            </Card>
          )}

          {editable && (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Sparkles className="size-4" /> Rewrite</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <div className="flex gap-2">
                  <select className={selectClass} value={rewriteTone} onChange={(e) => setRewriteTone(e.target.value)} aria-label="Tone for the rewrite">
                    {TONES.map((t) => <option key={t} value={t}>{TONE_LABEL[t]}</option>)}
                  </select>
                  <Button
                    variant="outline"
                    disabled={busy === "rewrite" || body.trim().length < 3}
                    onClick={() => run("rewrite", async () => {
                      const r = await api<{ drafts: typeof variants }>("/api/admin/ai/draft", { method: "POST", json: { from: "text", input: body, tones: [rewriteTone] } })
                      setVariants(r.drafts)
                    })}
                  >
                    {busy === "rewrite" ? <Loader2 className="size-4 animate-spin" /> : "Rewrite"}
                  </Button>
                </div>
                {variants?.map((v) => (
                  <div key={v.tone} className="rounded-md border bg-muted/30 p-3 text-sm">
                    <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
                      <span>{TONE_LABEL[v.tone]} · {v.via === "ai" ? "AI" : "template (no AI configured)"}{v.error ? ` · ${v.error}` : ""}</span>
                      <Button size="sm" variant="outline" onClick={() => { setBody(v.body); setTone(v.tone); setVariants(null) }}>Use this</Button>
                    </div>
                    <p className="whitespace-pre-wrap">{v.body}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardContent className="grid gap-4 p-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="tone">Tone</Label>
                <select id="tone" className={selectClass} value={tone} disabled={!editable} onChange={(e) => setTone(e.target.value)}>
                  <option value="">Not set</option>
                  {TONES.map((t) => <option key={t} value={t}>{TONE_LABEL[t]}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Source</Label>
                <p className="truncate pt-2 text-sm text-muted-foreground">
                  {post.source_url ? <a href={post.source_url} target="_blank" rel="noreferrer" className="hover:text-primary">{post.source_title || post.source_url}</a> : "None"}
                </p>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="notes">Private notes</Label>
                <Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} disabled={!editable && post.status !== "published"} rows={3} placeholder="First comment to add, links, reminders. Never posted." />
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <LinkedInPreview body={body} name={author} imageUrl={imageUrl} />

          {post.status === "published" ? (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">On LinkedIn</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                {urnUrl ? <Button variant="outline" className="w-full" asChild><a href={urnUrl} target="_blank" rel="noreferrer"><ExternalLink className="size-4" /> Open the post</a></Button> : <p className="text-sm text-muted-foreground">LinkedIn did not return a link for this post.</p>}
                <div className="grid grid-cols-2 gap-3">
                  {Object.keys(metrics).map((k) => (
                    <div key={k} className="space-y-1">
                      <Label htmlFor={k} className="text-xs capitalize">{k}</Label>
                      <Input id={k} inputMode="numeric" value={metrics[k]} onChange={(e) => setMetrics({ ...metrics, [k]: e.target.value.replace(/[^\d]/g, "") })} />
                    </div>
                  ))}
                </div>
                <Button
                  className="w-full"
                  disabled={busy === "metrics"}
                  onClick={() => run("metrics", async () => {
                    const json = Object.fromEntries(Object.entries(metrics).map(([k, v]) => [k, v === "" ? null : Number(v)]))
                    apply((await api<{ post: Post }>(`/api/admin/posts/${id}/metrics`, { method: "PUT", json })).post)
                    toast.success("Numbers saved")
                  })}
                >
                  Save numbers
                </Button>
                <p className="text-xs text-muted-foreground">{post.metrics_updated_at ? `Updated ${timeAgo(post.metrics_updated_at)}. ` : ""}Copy them from the post's analytics on LinkedIn.</p>
              </CardContent>
            </Card>
          ) : post.status === "publishing" ? (
            <Card><CardContent className="flex items-center gap-2 p-4 text-sm"><Loader2 className="size-4 animate-spin" /> Publishing now…</CardContent></Card>
          ) : (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">Schedule</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <Button
                  className="w-full"
                  disabled={!!busy || blocking}
                  onClick={() => run("queue", async () => {
                    const r = await call("/schedule", "POST", { next: true })
                    apply(r.post)
                    toast.success(`Scheduled for ${when(r.post.scheduled_at)}`)
                  })}
                >
                  <CalendarPlus className="size-4" /> {post.status === "scheduled" ? "Move to next free slot" : "Add to queue"}
                </Button>
                <div className="flex gap-2">
                  <Input type="datetime-local" value={when_} onChange={(e) => setWhen(e.target.value)} aria-label="Pick a time" />
                  <Button
                    variant="outline"
                    disabled={!!busy || blocking || !when_}
                    onClick={() => run("at", async () => {
                      const r = await call("/schedule", "POST", { at: new Date(when_).toISOString() })
                      apply(r.post)
                      toast.success(`Scheduled for ${when(r.post.scheduled_at)}`)
                    })}
                  >
                    Set
                  </Button>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    className="flex-1"
                    disabled={!!busy || blocking}
                    onClick={() => confirm("Publish this post to LinkedIn now?") && run("publish", async () => {
                      const r = await call("/publish", "POST").catch(async (e) => {
                        throw e
                      })
                      apply(r.post)
                      toast.success("Published to LinkedIn")
                    }).finally(() => api<{ post: Post }>(`/api/admin/posts/${id}`).then((r) => apply(r.post)).catch(() => {}))}
                  >
                    {busy === "publish" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Publish now
                  </Button>
                  {(post.status === "scheduled" || post.status === "failed") && (
                    <Button variant="ghost" disabled={!!busy} onClick={() => run("unschedule", async () => apply((await call("/schedule", "DELETE")).post))}>
                      <Undo2 className="size-4" /> Unschedule
                    </Button>
                  )}
                </div>
                {blocking && <p className="text-xs text-rose-700">Fix the marked problems to schedule.</p>}
                <p className="text-xs text-muted-foreground">Times are in your browser's time zone.</p>
              </CardContent>
            </Card>
          )}

          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={!!busy} onClick={() => run("dup", async () => { const r = await call("/duplicate", "POST"); router.push(`/admin/posts/${r.post.id}`) })}>
              <Copy className="size-3.5" /> Duplicate
            </Button>
            {(post.status === "draft" || post.status === "idea") && (
              <Button variant="outline" size="sm" disabled={!!busy} onClick={() => run("arch", async () => { apply((await api<{ post: Post }>(`/api/admin/posts/${id}`, { method: "PUT", json: { status: "archived" } })).post) })}>
                <Archive className="size-3.5" /> Archive
              </Button>
            )}
            {post.status === "archived" && (
              <Button variant="outline" size="sm" disabled={!!busy} onClick={() => run("unarch", async () => { apply((await api<{ post: Post }>(`/api/admin/posts/${id}`, { method: "PUT", json: { status: "draft" } })).post) })}>
                Restore to drafts
              </Button>
            )}
            {post.status === "idea" && (
              <Button variant="outline" size="sm" disabled={!!busy} onClick={() => run("promote", async () => { apply((await api<{ post: Post }>(`/api/admin/posts/${id}`, { method: "PUT", json: { status: "draft" } })).post) })}>
                Make it a draft
              </Button>
            )}
            {post.status !== "publishing" && (
              <Button
                variant="ghost"
                size="sm"
                className="text-rose-700 hover:text-rose-800"
                disabled={!!busy}
                onClick={() => confirm(post.status === "published" ? "Delete this post from Postline? It stays on LinkedIn." : "Delete this post?") && run("del", async () => { await api(`/api/admin/posts/${id}`, { method: "DELETE" }); router.push("/admin/drafts") })}
              >
                <Trash2 className="size-3.5" /> Delete
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
