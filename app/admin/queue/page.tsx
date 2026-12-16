"use client"
import Link from "next/link"
import { useCallback, useEffect, useState } from "react"
import { CalendarPlus, RotateCcw, Send, Undo2 } from "lucide-react"
import { toast } from "sonner"

import { api } from "@/components/app/api"
import { PageHeader } from "@/components/app/page-header"
import { NewPostButton, PostRow } from "@/components/app/post-bits"
import type { Post } from "@/components/app/types"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"

type Entry = { kind: "post"; at: string; post: Post } | { kind: "slot"; at: string }

const dayLabel = (iso: string) => {
  const d = new Date(iso)
  const today = new Date()
  const tomorrow = new Date(Date.now() + 86400000)
  if (d.toDateString() === today.toDateString()) return "Today"
  if (d.toDateString() === tomorrow.toDateString()) return "Tomorrow"
  return d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })
}
const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })

export default function QueuePage() {
  const [scheduled, setScheduled] = useState<Post[] | null>(null)
  const [failed, setFailed] = useState<Post[]>([])
  const [free, setFree] = useState<string[]>([])
  const [tz, setTz] = useState("")
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [s, f, sch] = await Promise.all([
      api<{ posts: Post[] }>("/api/admin/posts?status=scheduled,publishing&order=scheduled&limit=200"),
      api<{ posts: Post[] }>("/api/admin/posts?status=failed&limit=50"),
      api<{ next_free: string[]; timezone: string }>("/api/admin/schedule"),
    ])
    setScheduled(s.posts)
    setFailed(f.posts)
    setFree(sch.next_free.slice(0, 6))
    setTz(sch.timezone)
  }, [])
  useEffect(() => { load().catch((e) => toast.error(e.message)) }, [load])

  async function act(id: string, path: string, method: string, json?: unknown, done?: string) {
    setBusy(id)
    try {
      const res = await api<{ outcome?: string }>(`/api/admin/posts/${id}/${path}`, { method, json })
      if (res.outcome && res.outcome !== "published") toast.error("LinkedIn did not accept the post. See the error on it.")
      else if (done) toast.success(done)
      await load()
    } catch (e: any) {
      toast.error(e.message)
      await load().catch(() => {})
    } finally {
      setBusy(null)
    }
  }

  if (!scheduled) return <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div>

  const entries: Entry[] = [
    ...scheduled.map((p) => ({ kind: "post" as const, at: p.scheduled_at!, post: p })),
    ...free.map((at) => ({ kind: "slot" as const, at })),
  ].sort((a, b) => a.at.localeCompare(b.at))
  const days = new Map<string, Entry[]>()
  for (const e of entries) {
    const key = new Date(e.at).toDateString()
    days.set(key, [...(days.get(key) ?? []), e])
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="Queue"
        description={`${scheduled.length} scheduled. Open slots come from your weekly schedule (${tz}); fill them with “Add to queue” on any draft.`}
        actions={<><Button variant="outline" asChild><Link href="/admin/drafts">Pick from drafts</Link></Button><NewPostButton /></>}
      />

      {failed.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-rose-700">Needs attention</h2>
          {failed.map((p) => (
            <PostRow
              key={p.id}
              post={p}
              time={p.scheduled_at}
              actions={
                <>
                  <Button size="sm" variant="outline" disabled={busy === p.id} onClick={() => act(p.id, "schedule", "POST", { next: true }, "Rescheduled in the next free slot")}>
                    <RotateCcw className="size-3.5" /> Next slot
                  </Button>
                  <Button size="sm" variant="ghost" disabled={busy === p.id} onClick={() => act(p.id, "schedule", "DELETE", undefined, "Moved back to drafts")}>
                    <Undo2 className="size-3.5" /> To drafts
                  </Button>
                </>
              }
            />
          ))}
        </section>
      )}

      {entries.length === 0 ? (
        <div className="rounded-lg border border-dashed p-10 text-center">
          <CalendarPlus className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-3 font-medium">Nothing scheduled and no posting times yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Add weekly posting times, then use “Add to queue” on a draft.</p>
          <Button className="mt-4" variant="outline" asChild><Link href="/admin/settings?tab=schedule">Set posting times</Link></Button>
        </div>
      ) : (
        [...days.entries()].map(([key, list]) => (
          <section key={key} className="space-y-3">
            <h2 className="text-sm font-semibold">{dayLabel(list[0].at)}</h2>
            {list.map((e) =>
              e.kind === "slot" ? (
                <div key={`slot-${e.at}`} className="flex items-center gap-4 rounded-lg border border-dashed px-4 py-3 text-sm text-muted-foreground">
                  <span className="w-20 whitespace-nowrap tabular-nums">{timeLabel(e.at)}</span>
                  <span>Open slot</span>
                  <Link href="/admin/drafts" className="ml-auto text-primary hover:underline">Fill it</Link>
                </div>
              ) : (
                <div key={e.post.id} className="flex items-start gap-4">
                  <span className="w-20 shrink-0 whitespace-nowrap pt-4 text-sm tabular-nums text-muted-foreground">{timeLabel(e.at)}</span>
                  <div className="min-w-0 flex-1">
                    <PostRow
                      post={e.post}
                      actions={
                        e.post.status === "scheduled" && (
                          <>
                            <Button size="sm" variant="ghost" title="Publish now" disabled={busy === e.post.id} onClick={() => confirm("Publish this post to LinkedIn now?") && act(e.post.id, "publish", "POST", undefined, "Published")}>
                              <Send className="size-3.5" />
                            </Button>
                            <Button size="sm" variant="ghost" title="Unschedule" disabled={busy === e.post.id} onClick={() => act(e.post.id, "schedule", "DELETE", undefined, "Moved back to drafts")}>
                              <Undo2 className="size-3.5" />
                            </Button>
                          </>
                        )
                      }
                    />
                  </div>
                </div>
              ),
            )}
          </section>
        ))
      )}
    </div>
  )
}
