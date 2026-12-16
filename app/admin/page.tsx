"use client"
import Link from "next/link"
import { useEffect, useState } from "react"
import { CalendarClock, CheckCircle2, CircleAlert, Eye, FileText, Send } from "lucide-react"

import { api, compact, excerpt, shortDate, when } from "@/components/app/api"
import { PageHeader } from "@/components/app/page-header"
import { NewPostButton } from "@/components/app/post-bits"
import { TONE_LABEL } from "@/components/app/types"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

type Stats = {
  timezone: string
  counts: { ideas: number; drafts: number; scheduled: number; published: number; failed: number; published_30d: number; next_at: string | null; last_published_at: string | null }
  weekly: { week: string; posts: number }[]
  by_weekday: { weekday: number; posts: number; avg_impressions: number | null }[]
  by_tone: { tone: string; posts: number; avg_impressions: number | null; engagement_pct: number | null }[]
  totals: { impressions: number; reactions: number; comments: number; reposts: number; with_metrics: number }
  top: { id: string; excerpt: string; published_at: string; impressions: number; reactions: number | null; comments: number | null }[]
  next_free_slot: string | null
  setup: { linkedin: string; linkedin_days_left: number | null; slots: number; ai: string | null; cron: boolean; alerts: boolean; feeds: number }
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

function Stat({ icon: Icon, label, value, hint, href }: { icon: any; label: string; value: number | string; hint?: string; href?: string }) {
  const body = (
    <Card className={href ? "transition-colors hover:border-primary/40" : ""}>
      <CardContent className="p-5">
        <div className="flex items-center gap-2 text-sm text-muted-foreground"><Icon className="size-4" /> {label}</div>
        <div className="mt-2 text-2xl font-semibold tabular-nums tracking-tight">{value}</div>
        {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
      </CardContent>
    </Card>
  )
  return href ? <Link href={href}>{body}</Link> : body
}

export default function Overview() {
  const [s, setS] = useState<Stats | null>(null)
  const [error, setError] = useState("")
  useEffect(() => { api<Stats>("/api/admin/stats").then(setS).catch((e) => setError(e.message)) }, [])

  if (error) return <p className="text-sm text-destructive">{error}</p>
  if (!s) return <div className="grid gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div>

  const linkedinOk = s.setup.linkedin === "connected" || s.setup.linkedin === "unverified"
  const steps = [
    { done: linkedinOk, label: "Connect LinkedIn", hint: s.setup.linkedin === "expired" ? "The token expired. Reconnect under Settings." : "Settings, LinkedIn. Posts wait in the queue until then.", href: "/admin/settings" },
    { done: s.setup.slots > 0, label: "Posting times", hint: "Add weekly slots so “Add to queue” knows when to post.", href: "/admin/settings?tab=schedule" },
    { done: s.setup.cron, label: "Publishing job", hint: "Set CRON_SECRET and call /api/cron/publish every 5 minutes.", href: undefined },
    { done: !!s.setup.ai, label: "AI drafting (optional)", hint: "Set ANTHROPIC_API_KEY or an OpenAI-compatible model to draft with AI.", href: undefined },
  ]
  const maxWeek = Math.max(1, ...s.weekly.map((w) => w.posts))
  const dayMap = new Map(s.by_weekday.map((d) => [d.weekday, d]))
  const maxDay = Math.max(1, ...s.by_weekday.map((d) => d.posts))

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        description={`Times are shown in your browser's time zone. The posting schedule runs in ${s.timezone}.`}
        actions={<><Button variant="outline" asChild><Link href="/admin/compose">Draft with AI</Link></Button><NewPostButton /></>}
      />

      {s.counts.failed > 0 && (
        <Link href="/admin/queue" className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <CircleAlert className="size-4" /> {s.counts.failed} post{s.counts.failed === 1 ? "" : "s"} could not be published. Open the queue to see why.
        </Link>
      )}
      {s.setup.linkedin === "connected" && s.setup.linkedin_days_left !== null && s.setup.linkedin_days_left <= 7 && (
        <Link href="/admin/settings" className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <CircleAlert className="size-4" /> The LinkedIn connection expires in {s.setup.linkedin_days_left} day{s.setup.linkedin_days_left === 1 ? "" : "s"}. Reconnect to keep posting.
        </Link>
      )}

      {steps.some((x) => !x.done) && (
        <Card className="border-amber-200 bg-amber-50/50">
          <CardHeader className="pb-2"><CardTitle className="text-base">Finish setting up</CardTitle></CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((x) => {
              const inner = (
                <div className="flex items-start gap-2 text-sm">
                  {x.done ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" />}
                  <div><div className="font-medium">{x.label}</div>{!x.done && <div className="text-xs text-muted-foreground">{x.hint}</div>}</div>
                </div>
              )
              return x.href && !x.done ? <Link key={x.label} href={x.href} className="hover:opacity-80">{inner}</Link> : <div key={x.label}>{inner}</div>
            })}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat icon={CalendarClock} label="Scheduled" value={s.counts.scheduled} hint={s.counts.next_at ? `Next: ${when(s.counts.next_at)}` : s.next_free_slot ? `Next free slot: ${when(s.next_free_slot)}` : "No posting times set"} href="/admin/queue" />
        <Stat icon={FileText} label="Drafts" value={s.counts.drafts} hint={`${s.counts.ideas} idea${s.counts.ideas === 1 ? "" : "s"} waiting`} href="/admin/drafts" />
        <Stat icon={Send} label="Published" value={s.counts.published} hint={`${s.counts.published_30d} in the last 30 days`} href="/admin/published" />
        <Stat icon={Eye} label="Impressions, 90 days" value={compact(s.totals.impressions)} hint={s.totals.with_metrics ? `${compact(s.totals.reactions)} reactions · ${compact(s.totals.comments)} comments` : "Add numbers on Published"} href="/admin/published" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Posts per week</CardTitle></CardHeader>
          <CardContent>
            <div className="flex h-36 items-end gap-1.5" role="img" aria-label="Published posts per week, last 12 weeks">
              {s.weekly.map((w) => (
                <div key={w.week} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`Week of ${shortDate(w.week)}: ${w.posts}`}>
                  <span className="text-[10px] tabular-nums text-muted-foreground">{w.posts || ""}</span>
                  <div className="w-full rounded-t-sm bg-primary/80" style={{ height: `${(w.posts / maxWeek) * 100}%`, minHeight: w.posts ? 4 : 1 }} />
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Last 12 weeks. Consistency beats volume: a steady two or three a week is a good target.</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">When you post</CardTitle></CardHeader>
          <CardContent>
            <div className="grid grid-cols-7 gap-2">
              {DAYS.map((d, i) => {
                const v = dayMap.get(i)
                return (
                  <div key={d} className="text-center">
                    <div className="mx-auto grid h-20 w-full place-items-end overflow-hidden rounded-md bg-muted">
                      <div className="w-full bg-primary/70" style={{ height: `${((v?.posts ?? 0) / maxDay) * 100}%` }} />
                    </div>
                    <div className="mt-1 text-xs font-medium">{d}</div>
                    <div className="text-[11px] tabular-nums text-muted-foreground">{v ? `${v.posts} · ${compact(v.avg_impressions)}` : "0"}</div>
                  </div>
                )
              })}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Posts per weekday · average impressions, in {s.timezone}.</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Top posts</CardTitle></CardHeader>
          <CardContent>
            {s.top.length === 0 ? <p className="text-sm text-muted-foreground">Add impressions to published posts to see what works best.</p> : (
              <ul className="divide-y text-sm">
                {s.top.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                    <Link href={`/admin/posts/${p.id}`} className="truncate hover:text-primary">{excerpt(p.excerpt, 90)}</Link>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{compact(p.impressions)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">By tone</CardTitle></CardHeader>
          <CardContent>
            {s.by_tone.length === 0 ? <p className="text-sm text-muted-foreground">Nothing published yet.</p> : (
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-1 font-normal">Tone</th><th className="font-normal">Posts</th><th className="font-normal">Avg. impressions</th><th className="font-normal">Engagement</th></tr></thead>
                <tbody className="divide-y">
                  {s.by_tone.map((t) => (
                    <tr key={t.tone}><td className="py-1.5">{TONE_LABEL[t.tone] ?? "Not set"}</td><td className="tabular-nums">{t.posts}</td><td className="tabular-nums">{compact(t.avg_impressions)}</td><td className="tabular-nums">{t.engagement_pct !== null ? `${t.engagement_pct.toFixed(1)}%` : "—"}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
