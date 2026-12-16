"use client"
import Link from "next/link"
import { useCallback, useEffect, useState } from "react"
import { CalendarPlus, Lightbulb, Search } from "lucide-react"
import { toast } from "sonner"

import { api, when } from "@/components/app/api"
import { PageHeader } from "@/components/app/page-header"
import { NewPostButton, PostRow } from "@/components/app/post-bits"
import type { Post } from "@/components/app/types"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

const TABS = [
  { key: "draft", label: "Drafts" },
  { key: "idea", label: "Ideas" },
  { key: "archived", label: "Archived" },
] as const

export default function DraftsPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("draft")
  const [q, setQ] = useState("")
  const [posts, setPosts] = useState<Post[] | null>(null)
  const [total, setTotal] = useState(0)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    const r = await api<{ posts: Post[]; total: number }>(`/api/admin/posts?status=${tab}&q=${encodeURIComponent(q)}&limit=100`)
    setPosts(r.posts)
    setTotal(r.total)
  }, [tab, q])
  useEffect(() => {
    const t = setTimeout(() => load().catch((e) => toast.error(e.message)), 200)
    return () => clearTimeout(t)
  }, [load])

  async function queue(id: string) {
    setBusy(id)
    try {
      const { post } = await api<{ post: Post }>(`/api/admin/posts/${id}/schedule`, { method: "POST", json: { next: true } })
      toast.success(`Scheduled for ${when(post.scheduled_at)}`)
      await load()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Drafts"
        description="Ideas are rough notes; drafts are posts you are shaping. Add one to the queue when it is ready."
        actions={<><NewPostButton status="idea" label="New idea" variant="outline" /><Button variant="outline" asChild><Link href="/admin/compose">Draft with AI</Link></Button><NewPostButton /></>}
      />
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-lg border bg-background p-0.5">
          {TABS.map((t) => (
            <button key={t.key} onClick={() => { setPosts(null); setTab(t.key) }} className={cn("rounded-md px-3 py-1.5 text-sm", tab === t.key ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="relative ml-auto w-full max-w-xs">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input placeholder="Search text and notes" value={q} onChange={(e) => setQ(e.target.value)} className="pl-8" />
        </div>
      </div>

      {!posts ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div>
      ) : posts.length === 0 ? (
        <div className="rounded-lg border border-dashed p-10 text-center">
          <Lightbulb className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-3 font-medium">{q ? "Nothing matches that search" : tab === "idea" ? "No ideas yet" : tab === "archived" ? "Nothing archived" : "No drafts yet"}</p>
          <p className="mt-1 text-sm text-muted-foreground">Write one, draft from a link or notes with AI, or add a blog feed under Settings.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">{total} {tab === "idea" ? "idea" : tab === "archived" ? "archived post" : "draft"}{total === 1 ? "" : "s"}</p>
          {posts.map((p) => (
            <PostRow
              key={p.id}
              post={p}
              actions={
                p.status !== "archived" && (
                  <Button size="sm" variant="outline" disabled={busy === p.id} onClick={() => queue(p.id)}>
                    <CalendarPlus className="size-3.5" /> Add to queue
                  </Button>
                )
              }
            />
          ))}
        </div>
      )}
    </div>
  )
}
