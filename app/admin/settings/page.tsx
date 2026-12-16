"use client"
import { useRouter, useSearchParams } from "next/navigation"
import { Suspense, useCallback, useEffect, useMemo, useState } from "react"
import { CheckCircle2, Clock, Copy, Linkedin, Loader2, Plus, RefreshCw, Rss, Trash2, XCircle } from "lucide-react"
import { toast } from "sonner"

import { api, timeAgo, when } from "@/components/app/api"
import { PageHeader } from "@/components/app/page-header"
import { TONES, TONE_LABEL } from "@/components/app/types"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { formatMinute, parseMinute, WEEKDAYS } from "@/lib/schedule"
import { cn } from "@/lib/utils"

const TABS = [
  { key: "linkedin", label: "LinkedIn" },
  { key: "schedule", label: "Schedule" },
  { key: "voice", label: "Voice & AI" },
  { key: "feeds", label: "Feeds" },
] as const
type Tab = (typeof TABS)[number]["key"]

const RESULT: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: "LinkedIn is connected." },
  cancelled: { ok: false, text: "You cancelled the LinkedIn sign-in." },
  denied: { ok: false, text: "LinkedIn did not grant access." },
  state_mismatch: { ok: false, text: "The sign-in link expired or was opened in another browser. Try again." },
  no_code: { ok: false, text: "LinkedIn returned without an authorization code. Try again." },
  failed: { ok: false, text: "Connecting failed. Check the server log and your app's settings, then try again." },
  not_configured: { ok: false, text: "Set LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET first." },
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <Settings />
    </Suspense>
  )
}

function Settings() {
  const params = useSearchParams()
  const router = useRouter()
  const tab = (TABS.find((t) => t.key === params.get("tab"))?.key ?? "linkedin") as Tab

  useEffect(() => {
    const r = params.get("linkedin")
    if (!r) return
    const msg = RESULT[r] ?? RESULT.failed
    ;(msg.ok ? toast.success : toast.error)(msg.text)
    router.replace("/admin/settings?tab=linkedin")
  }, [params, router])

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Your LinkedIn connection, posting times, writing voice and blog feeds." />
      <div className="flex w-fit flex-wrap rounded-lg border bg-background p-0.5">
        {TABS.map((t) => (
          <button key={t.key} onClick={() => router.replace(`/admin/settings?tab=${t.key}`)} className={cn("rounded-md px-3 py-1.5 text-sm", tab === t.key ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === "linkedin" && <LinkedInTab />}
      {tab === "schedule" && <ScheduleTab />}
      {tab === "voice" && <VoiceTab />}
      {tab === "feeds" && <FeedsTab />}
    </div>
  )
}

/* ---------------- LinkedIn ---------------- */

type Connection = {
  state: "connected" | "expired" | "not_connected" | "unverified"
  source: "env" | "oauth" | null
  name: string | null
  author: string | null
  expires_at: string | null
  days_left: number | null
  can_connect: boolean
  detail: string | null
  recent_failures: Array<{ id: string; at: string; error: string | null }>
}
type Setup = { redirect_uri: string; scopes: string[]; api_version: string }

function LinkedInTab() {
  const [data, setData] = useState<{ connection: Connection; setup: Setup } | null>(null)
  const [checking, setChecking] = useState(false)

  const load = useCallback(async (live = false) => {
    setData(await api(`/api/admin/connection${live ? "?live=1" : ""}`))
  }, [])
  useEffect(() => {
    load().catch((e) => toast.error(e.message))
  }, [load])

  if (!data) return <Skeleton className="h-64" />
  const { connection: c, setup } = data
  const good = c.state === "connected"

  async function check() {
    setChecking(true)
    try {
      await load(true)
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setChecking(false)
    }
  }

  async function disconnect() {
    if (!confirm("Forget the stored LinkedIn token? Scheduled posts will wait until you connect again.")) return
    try {
      setData({ ...data!, ...(await api<{ connection: Connection }>("/api/admin/connection", { method: "DELETE" })) })
      toast.success("Disconnected")
    } catch (e: any) {
      toast.error(e.message)
    }
  }

  const label = {
    connected: "Connected",
    expired: "Expired: reconnect to keep publishing",
    not_connected: "Not connected",
    unverified: "Token set, but LinkedIn refused a profile check (it may lack the openid scope). Posting may still work.",
  }[c.state]

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><Linkedin className="size-4 text-primary" /> Connection</CardTitle>
          <CardDescription>Posts are published as the connected member (or the organization in LINKEDIN_AUTHOR_URN).</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className={cn("flex items-start gap-3 rounded-lg border p-4", good ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50")}>
            {good ? <CheckCircle2 className="mt-0.5 size-5 text-emerald-600" /> : <XCircle className="mt-0.5 size-5 text-amber-600" />}
            <div className="space-y-1 text-sm">
              <p className="font-medium">{label}</p>
              {c.name && <p>Posting as <strong>{c.name}</strong></p>}
              {c.author && <p className="font-mono text-xs text-muted-foreground">{c.author}</p>}
              {c.source === "env" && <p className="text-muted-foreground">Using the token from the environment.</p>}
              {c.days_left !== null && c.state === "connected" && (
                <p className={cn(c.days_left <= 7 ? "text-amber-700" : "text-muted-foreground")}>
                  Token expires in {c.days_left} day{c.days_left === 1 ? "" : "s"} ({when(c.expires_at)}). It refreshes on its own when LinkedIn issued a refresh token; otherwise reconnect before then.
                </p>
              )}
              {c.detail && <p className="text-xs text-muted-foreground">Last error: {c.detail}</p>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {c.can_connect ? (
              <Button asChild><a href="/api/linkedin/connect">{c.state === "not_connected" ? "Connect LinkedIn" : "Reconnect"}</a></Button>
            ) : (
              <Button disabled>Connect LinkedIn</Button>
            )}
            <Button variant="outline" onClick={check} disabled={checking || c.state === "not_connected"}>
              {checking ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Check with LinkedIn
            </Button>
            {c.source === "oauth" && <Button variant="ghost" onClick={disconnect}>Disconnect</Button>}
          </div>
          {!c.can_connect && c.source !== "env" && (
            <Alert>
              <AlertDescription>
                Create an app at developer.linkedin.com, add the products <strong>Sign In with LinkedIn using OpenID Connect</strong> and{" "}
                <strong>Share on LinkedIn</strong>, then set <code>LINKEDIN_CLIENT_ID</code> and <code>LINKEDIN_CLIENT_SECRET</code>. The README walks through it.
              </AlertDescription>
            </Alert>
          )}
          {c.recent_failures.length > 0 && (
            <div className="space-y-2">
              <Label>Recent failed posts</Label>
              {c.recent_failures.map((f) => (
                <a key={f.id} href={`/admin/posts/${f.id}`} className="block rounded-md border p-2.5 text-xs hover:border-primary/40">
                  <span className="text-muted-foreground">{timeAgo(f.at)}:</span> {f.error ?? "Unknown error"}
                </a>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">App settings for LinkedIn</CardTitle>
          <CardDescription>Copy these into your LinkedIn developer app.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <CopyField label="Authorized redirect URL" value={setup.redirect_uri} />
          <div className="space-y-1">
            <Label>Scopes requested</Label>
            <div className="flex flex-wrap gap-1.5">{setup.scopes.map((s) => <code key={s} className="rounded bg-muted px-1.5 py-0.5 text-xs">{s}</code>)}</div>
          </div>
          <div className="space-y-1">
            <Label>API version</Label>
            <p><code className="rounded bg-muted px-1.5 py-0.5 text-xs">{setup.api_version}</code> <span className="text-muted-foreground">(LINKEDIN_API_VERSION)</span></p>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function CopyField({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      <div className="flex gap-2">
        <Input readOnly value={value} className="font-mono text-xs" />
        <Button variant="outline" size="icon" onClick={() => navigator.clipboard.writeText(value).then(() => toast.success("Copied"))} aria-label="Copy">
          <Copy className="size-4" />
        </Button>
      </div>
    </div>
  )
}

/* ---------------- Schedule ---------------- */

type Slot = { weekday: number; minute: number }

function ScheduleTab() {
  const [tz, setTz] = useState("")
  const [slots, setSlots] = useState<Slot[] | null>(null)
  const [next, setNext] = useState<string[]>([])
  const [newTime, setNewTime] = useState<Record<number, string>>({})
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    api<{ slots: Slot[]; timezone: string; next_free: string[] }>("/api/admin/schedule")
      .then((r) => {
        setSlots(r.slots)
        setTz(r.timezone)
        setNext(r.next_free)
      })
      .catch((e) => toast.error(e.message))
  }, [])

  const zones = useMemo(() => {
    try {
      return (Intl as any).supportedValuesOf?.("timeZone") as string[] | undefined
    } catch {
      return undefined
    }
  }, [])

  if (!slots) return <Skeleton className="h-64" />

  function add(day: number) {
    const minute = parseMinute(newTime[day] || "09:00")
    if (minute === null) return toast.error("Use a time like 09:30")
    if (slots!.some((s) => s.weekday === day && s.minute === minute)) return
    setSlots([...slots!, { weekday: day, minute }].sort((a, b) => a.weekday - b.weekday || a.minute - b.minute))
    setDirty(true)
  }
  function remove(s: Slot) {
    setSlots(slots!.filter((x) => !(x.weekday === s.weekday && x.minute === s.minute)))
    setDirty(true)
  }
  async function save() {
    setSaving(true)
    try {
      const r = await api<{ slots: Slot[]; timezone: string; next_free: string[] }>("/api/admin/schedule", { method: "PUT", json: { timezone: tz, slots } })
      setSlots(r.slots)
      setTz(r.timezone)
      setNext(r.next_free)
      setDirty(false)
      toast.success("Schedule saved")
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Weekly posting times</CardTitle>
          <CardDescription>&quot;Add to queue&quot; puts a post in the next free time. Already scheduled posts keep their times when you change this.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="max-w-sm space-y-1.5">
            <Label htmlFor="tz">Time zone</Label>
            <Input id="tz" list="tz-list" value={tz} onChange={(e) => { setTz(e.target.value); setDirty(true) }} placeholder="Europe/London" />
            {zones && <datalist id="tz-list">{zones.map((z) => <option key={z} value={z} />)}</datalist>}
          </div>
          <div className="divide-y rounded-lg border">
            {WEEKDAYS.map((day, d) => {
              const mine = slots.filter((s) => s.weekday === d)
              return (
                <div key={day} className="flex flex-wrap items-center gap-2 px-4 py-3">
                  <span className="w-24 text-sm font-medium">{day}</span>
                  <div className="flex flex-1 flex-wrap gap-1.5">
                    {mine.length === 0 && <span className="text-sm text-muted-foreground">No posts</span>}
                    {mine.map((s) => (
                      <span key={s.minute} className="flex items-center gap-1 rounded-full border bg-sky-50 px-2.5 py-0.5 text-sm tabular-nums text-sky-800">
                        {formatMinute(s.minute)}
                        <button onClick={() => remove(s)} className="text-sky-600 hover:text-rose-600" aria-label={`Remove ${day} ${formatMinute(s.minute)}`}>×</button>
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Input type="time" className="h-8 w-28" value={newTime[d] ?? "09:00"} onChange={(e) => setNewTime({ ...newTime, [d]: e.target.value })} />
                    <Button size="sm" variant="outline" onClick={() => add(d)} aria-label={`Add a time on ${day}`}><Plus className="size-4" /></Button>
                  </div>
                </div>
              )
            })}
          </div>
          <Button onClick={save} disabled={saving || !dirty}>{saving && <Loader2 className="size-4 animate-spin" />} Save schedule</Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><Clock className="size-4" /> Next free times</CardTitle>
          <CardDescription>Shown in your browser&apos;s time zone.</CardDescription>
        </CardHeader>
        <CardContent>
          {next.length === 0 ? (
            <p className="text-sm text-muted-foreground">No free time in the next 120 days. Add posting times.</p>
          ) : (
            <ul className="space-y-1.5 text-sm tabular-nums">{next.map((n) => <li key={n}>{when(n)}</li>)}</ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

/* ---------------- Voice ---------------- */

type Voice = { about: string; audience: string; rules: string; default_tone: string; default_hashtags: string[]; language: string }

function VoiceTab() {
  const [voice, setVoice] = useState<Voice | null>(null)
  const [provider, setProvider] = useState<string | null>(null)
  const [tags, setTags] = useState("")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    api<{ voice: Voice; provider: string | null }>("/api/admin/voice")
      .then((r) => {
        setVoice(r.voice)
        setProvider(r.provider)
        setTags(r.voice.default_hashtags.join(" "))
      })
      .catch((e) => toast.error(e.message))
  }, [])

  if (!voice) return <Skeleton className="h-64" />

  async function save() {
    setSaving(true)
    try {
      const default_hashtags = tags.split(/[\s,]+/).map((t) => t.replace(/^#/, "")).filter(Boolean).map((t) => `#${t}`)
      const r = await api<{ voice: Voice }>("/api/admin/voice", { method: "PUT", json: { ...voice, default_hashtags } })
      setVoice(r.voice)
      setTags(r.voice.default_hashtags.join(" "))
      toast.success("Voice saved")
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setSaving(false)
    }
  }

  const set = (k: keyof Voice) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setVoice({ ...voice, [k]: e.target.value })

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Writing voice</CardTitle>
        <CardDescription>
          Every AI draft follows this. {provider ? <>Provider: <strong>{provider}</strong>.</> : "No AI provider is configured; drafts use a template."}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5 md:grid-cols-2">
        <div className="space-y-1.5 md:col-span-2">
          <Label htmlFor="about">Who is writing</Label>
          <Textarea id="about" rows={3} value={voice.about} onChange={set("about")} placeholder="Operations leader in hospitality, 12 years running large hotels. Writes about teams, service and systems." />
        </div>
        <div className="space-y-1.5 md:col-span-2">
          <Label htmlFor="audience">Audience</Label>
          <Textarea id="audience" rows={2} value={voice.audience} onChange={set("audience")} placeholder="Managers and new leaders in service businesses." />
        </div>
        <div className="space-y-1.5 md:col-span-2">
          <Label htmlFor="rules">House rules</Label>
          <Textarea id="rules" rows={3} value={voice.rules} onChange={set("rules")} placeholder="Short sentences. No buzzwords. One idea per post. End with a question." />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="tone">Default tone</Label>
          <select id="tone" value={voice.default_tone} onChange={set("default_tone")} className="h-9 w-full rounded-md border bg-background px-3 text-sm">
            {TONES.map((t) => <option key={t} value={t}>{TONE_LABEL[t]}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="lang">Language</Label>
          <Input id="lang" value={voice.language} onChange={set("language")} />
        </div>
        <div className="space-y-1.5 md:col-span-2">
          <Label htmlFor="tags">Hashtags added to every AI draft (up to 10)</Label>
          <Input id="tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="#leadership #operations" />
        </div>
        <div className="md:col-span-2">
          <Button onClick={save} disabled={saving}>{saving && <Loader2 className="size-4 animate-spin" />} Save voice</Button>
        </div>
      </CardContent>
    </Card>
  )
}

/* ---------------- Feeds ---------------- */

type Feed = { id: string; url: string; title: string; tone: string; use_ai: boolean; active: boolean; item_count: number; last_checked_at: string | null; last_error: string | null }

function FeedsTab() {
  const [feeds, setFeeds] = useState<Feed[] | null>(null)
  const [url, setUrl] = useState("")
  const [tone, setTone] = useState<string>("professional")
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => setFeeds((await api<{ feeds: Feed[] }>("/api/admin/feeds")).feeds), [])
  useEffect(() => {
    load().catch((e) => toast.error(e.message))
  }, [load])

  async function add() {
    setBusy("add")
    try {
      const r = await api<{ check: { created: number; error: string | null } }>("/api/admin/feeds", { method: "POST", json: { url: url.trim(), tone } })
      if (r.check.error) toast.warning(`Feed added, but the first check failed: ${r.check.error}`)
      else toast.success(`Feed added. ${r.check.created} new draft${r.check.created === 1 ? "" : "s"}.`)
      setUrl("")
      await load()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(null)
    }
  }

  async function patch(f: Feed, change: Partial<Feed>) {
    setFeeds(feeds!.map((x) => (x.id === f.id ? { ...x, ...change } : x)))
    try {
      await api(`/api/admin/feeds/${f.id}`, { method: "PATCH", json: change })
    } catch (e: any) {
      toast.error(e.message)
      await load()
    }
  }

  async function check(f: Feed) {
    setBusy(f.id)
    try {
      const r = await api<{ check: { created: number; error: string | null } }>(`/api/admin/feeds/${f.id}/check`, { method: "POST" })
      if (r.check.error) toast.error(r.check.error)
      else toast.success(`${r.check.created} new draft${r.check.created === 1 ? "" : "s"}`)
      await load()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(null)
    }
  }

  async function remove(f: Feed) {
    if (!confirm(`Remove ${f.title || f.url}? Drafts it created stay.`)) return
    try {
      await api(`/api/admin/feeds/${f.id}`, { method: "DELETE" })
      await load()
    } catch (e: any) {
      toast.error(e.message)
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><Rss className="size-4" /> Add a feed</CardTitle>
          <CardDescription>
            New articles from an RSS or Atom feed become drafts (never scheduled posts). The first check takes the latest 3 items; later checks run with
            the feeds cron.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Input className="min-w-64 flex-1" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/feed.xml" inputMode="url" />
          <select value={tone} onChange={(e) => setTone(e.target.value)} className="h-9 rounded-md border bg-background px-3 text-sm">
            {TONES.map((t) => <option key={t} value={t}>{TONE_LABEL[t]}</option>)}
          </select>
          <Button onClick={add} disabled={busy === "add" || !url.trim()}>{busy === "add" ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Add feed</Button>
        </CardContent>
      </Card>

      {!feeds ? (
        <Skeleton className="h-32" />
      ) : feeds.length === 0 ? (
        <p className="text-sm text-muted-foreground">No feeds yet.</p>
      ) : (
        <div className="space-y-3">
          {feeds.map((f) => (
            <div key={f.id} className="flex flex-wrap items-center gap-4 rounded-lg border bg-background p-4">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{f.title || f.url}</p>
                <p className="truncate text-xs text-muted-foreground">{f.url}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {f.item_count} draft{f.item_count === 1 ? "" : "s"} so far · checked {timeAgo(f.last_checked_at)}
                  {f.last_error && <span className="text-rose-700"> · {f.last_error}</span>}
                </p>
              </div>
              <select value={f.tone} onChange={(e) => patch(f, { tone: e.target.value })} className="h-8 rounded-md border bg-background px-2 text-sm" aria-label="Tone">
                {TONES.map((t) => <option key={t} value={t}>{TONE_LABEL[t]}</option>)}
              </select>
              <label className="flex items-center gap-2 text-sm"><Switch checked={f.use_ai} onCheckedChange={(v) => patch(f, { use_ai: v })} /> AI</label>
              <label className="flex items-center gap-2 text-sm"><Switch checked={f.active} onCheckedChange={(v) => patch(f, { active: v })} /> Active</label>
              <Button size="sm" variant="outline" onClick={() => check(f)} disabled={busy === f.id}>
                {busy === f.id ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Check now
              </Button>
              <Button size="sm" variant="ghost" onClick={() => remove(f)} aria-label="Remove feed"><Trash2 className="size-4" /></Button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
