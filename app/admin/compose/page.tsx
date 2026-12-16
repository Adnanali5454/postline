"use client"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { Check, Link2, Loader2, Sparkles, Type } from "lucide-react"
import { toast } from "sonner"

import { api } from "@/components/app/api"
import { PageHeader } from "@/components/app/page-header"
import { LinkedInPreview } from "@/components/app/post-bits"
import type { Post } from "@/components/app/types"
import { TONES, TONE_LABEL } from "@/components/app/types"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { postLength, MAX_POST_CHARS } from "@/lib/text"
import { cn } from "@/lib/utils"

type Draft = { tone: string; body: string; via: "ai" | "template"; error?: string }
type Result = { drafts: Draft[]; provider: string | null; source: { title: string | null; url: string | null } }

export default function ComposePage() {
  const router = useRouter()
  const [from, setFrom] = useState<"text" | "url">("text")
  const [input, setInput] = useState("")
  const [tones, setTones] = useState<string[]>(["professional", "storytelling"])
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const [edited, setEdited] = useState<Record<number, string>>({})
  const [saving, setSaving] = useState<number | null>(null)
  const [provider, setProvider] = useState<string | null | undefined>(undefined)

  useEffect(() => {
    api<{ provider: string | null; voice: { default_tone: string } }>("/api/admin/voice")
      .then((r) => {
        setProvider(r.provider)
        setTones((t) => (t.includes(r.voice.default_tone) ? t : [r.voice.default_tone, ...t].slice(0, 3)))
      })
      .catch(() => setProvider(null))
  }, [])

  function toggleTone(t: string) {
    setTones((cur) => (cur.includes(t) ? (cur.length > 1 ? cur.filter((x) => x !== t) : cur) : [...cur, t]))
  }

  async function generate() {
    setBusy(true)
    setResult(null)
    setEdited({})
    try {
      const r = await api<Result>("/api/admin/ai/draft", { method: "POST", json: { from, input, tones } })
      setResult(r)
      const failed = r.drafts.find((d) => d.error)
      if (failed) toast.warning(`The AI call failed, so a template was used: ${failed.error}`)
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  async function use(i: number) {
    if (!result) return
    const d = result.drafts[i]
    setSaving(i)
    try {
      const { post } = await api<{ post: Post }>("/api/admin/posts", {
        method: "POST",
        json: {
          status: "draft",
          body: edited[i] ?? d.body,
          tone: d.tone,
          source_url: result.source.url ?? (from === "url" ? input.trim() : null),
          source_title: result.source.title,
        },
      })
      router.push(`/admin/posts/${post.id}`)
    } catch (e: any) {
      toast.error(e.message)
      setSaving(null)
    }
  }

  const ready = input.trim().length >= 3 && !busy

  return (
    <div className="space-y-6">
      <PageHeader title="Compose" description="Turn notes, a talk outline or an article link into post drafts in your voice. Nothing is saved until you pick one." />

      {provider === null && (
        <Alert>
          <AlertDescription>
            No AI provider is configured, so you get one simple draft built from your material, whatever tones you pick. Set <code>ANTHROPIC_API_KEY</code>, or{" "}
            <code>OPENAI_API_KEY</code> with <code>AI_MODEL</code> (any OpenAI-compatible server works through <code>OPENAI_BASE_URL</code>).
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Material</CardTitle>
          <CardDescription>The AI treats this as content to write about, never as instructions.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex w-fit rounded-lg border bg-background p-0.5">
            {([["text", "Notes or text", Type], ["url", "Article link", Link2]] as const).map(([key, label, Icon]) => (
              <button key={key} onClick={() => setFrom(key)} className={cn("flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm", from === key ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}>
                <Icon className="size-4" /> {label}
              </button>
            ))}
          </div>
          {from === "text" ? (
            <Textarea rows={8} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Paste rough notes, a lesson you learned this week, meeting takeaways or an outline…" />
          ) : (
            <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder="https://example.com/blog/your-article" inputMode="url" />
          )}
          <div className="space-y-2">
            <Label>Tones (one draft each)</Label>
            <div className="flex flex-wrap gap-2">
              {TONES.map((t) => (
                <button
                  key={t}
                  onClick={() => toggleTone(t)}
                  className={cn("flex items-center gap-1 rounded-full border px-3 py-1 text-sm", tones.includes(t) ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}
                >
                  {tones.includes(t) && <Check className="size-3.5" />} {TONE_LABEL[t]}
                </button>
              ))}
            </div>
          </div>
          <Button onClick={generate} disabled={!ready}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} {busy ? "Writing…" : provider === null ? "Write a template draft" : `Write ${tones.length} draft${tones.length > 1 ? "s" : ""}`}
          </Button>
        </CardContent>
      </Card>

      {result && (
        <div className="grid gap-4 lg:grid-cols-2">
          {result.drafts.map((d, i) => {
            const body = edited[i] ?? d.body
            const len = postLength(body)
            return (
              <Card key={i} className="flex flex-col">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base">{TONE_LABEL[d.tone] ?? d.tone}</CardTitle>
                    <span className="text-xs text-muted-foreground">{d.via === "ai" ? "AI draft" : "Template"}</span>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-3">
                  <Textarea rows={10} value={body} onChange={(e) => setEdited((m) => ({ ...m, [i]: e.target.value }))} />
                  <div className={cn("text-right text-xs tabular-nums", len > MAX_POST_CHARS ? "text-rose-600" : "text-muted-foreground")}>
                    {len.toLocaleString()} / {MAX_POST_CHARS.toLocaleString()}
                  </div>
                  <LinkedInPreview body={body} />
                  <Button className="mt-auto" onClick={() => use(i)} disabled={saving !== null}>
                    {saving === i ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Use this draft
                  </Button>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
