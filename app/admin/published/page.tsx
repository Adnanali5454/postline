"use client"
import Link from "next/link"
import { useCallback, useEffect, useRef, useState } from "react"
import { Download, ExternalLink, Loader2, Send, Upload } from "lucide-react"
import { toast } from "sonner"

import { api, compact, excerpt, shortDate } from "@/components/app/api"
import { PageHeader } from "@/components/app/page-header"
import type { Post } from "@/components/app/types"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { linkedinPostUrl } from "@/lib/text"

const PAGE = 50

function rate(p: Post): string {
  if (!p.impressions) return "—"
  const eng = (p.reactions ?? 0) + (p.comments ?? 0) + (p.reposts ?? 0) + (p.clicks ?? 0)
  return `${((eng / p.impressions) * 100).toFixed(1)}%`
}

export default function PublishedPage() {
  const [posts, setPosts] = useState<Post[] | null>(null)
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const [importing, setImporting] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    const r = await api<{ posts: Post[]; total: number }>(`/api/admin/posts?status=published&order=published&limit=${PAGE}&offset=${offset}`)
    setPosts(r.posts)
    setTotal(r.total)
  }, [offset])
  useEffect(() => {
    load().catch((e) => toast.error(e.message))
  }, [load])

  async function importFile(file: File) {
    setImporting(true)
    try {
      const csv = await file.text()
      const r = await api<{ updated: number; unmatched: number[]; skipped: number[] }>("/api/admin/metrics/import", { method: "POST", json: { csv } })
      const parts = [`Updated ${r.updated} post${r.updated === 1 ? "" : "s"}`]
      if (r.unmatched.length) parts.push(`${r.unmatched.length} row${r.unmatched.length === 1 ? "" : "s"} matched no post (lines ${r.unmatched.slice(0, 8).join(", ")}${r.unmatched.length > 8 ? "…" : ""})`)
      if (r.skipped.length) parts.push(`${r.skipped.length} row${r.skipped.length === 1 ? "" : "s"} skipped (no recognisable post link)`)
      ;(r.unmatched.length ? toast.warning : toast.success)(parts.join(". "))
      await load()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setImporting(false)
      if (fileRef.current) fileRef.current.value = ""
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Published"
        description="Everything that went live, with the numbers you recorded for it."
        actions={
          <>
            <Button variant="outline" asChild>
              <a href="/api/admin/metrics/template"><Download className="size-4" /> Metrics sheet</a>
            </Button>
            <Button variant="outline" disabled={importing} onClick={() => fileRef.current?.click()}>
              {importing ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} Import CSV
            </Button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
          </>
        }
      />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Recording results</CardTitle>
          <CardDescription>
            LinkedIn does not offer post analytics to personal profiles through its API. Download the metrics sheet (it lists every published post
            with its link), copy the numbers from LinkedIn into it and import it here, or type them on a post&apos;s page.
          </CardDescription>
        </CardHeader>
      </Card>

      {!posts ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>
      ) : posts.length === 0 ? (
        <div className="rounded-lg border border-dashed p-10 text-center">
          <Send className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-3 font-medium">Nothing published yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Posts appear here once the queue publishes them.</p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border bg-background">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Post</th>
                  <th className="px-3 py-2.5 font-medium">Published</th>
                  <th className="px-3 py-2.5 text-right font-medium">Impressions</th>
                  <th className="px-3 py-2.5 text-right font-medium">Reactions</th>
                  <th className="px-3 py-2.5 text-right font-medium">Comments</th>
                  <th className="px-3 py-2.5 text-right font-medium">Reposts</th>
                  <th className="px-3 py-2.5 text-right font-medium">Engagement</th>
                  <th className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {posts.map((p) => {
                  const url = linkedinPostUrl(p.linkedin_urn)
                  return (
                    <tr key={p.id} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="max-w-md px-4 py-3">
                        <Link href={`/admin/posts/${p.id}`} className="line-clamp-2 hover:text-primary">{excerpt(p.body, 140)}</Link>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-muted-foreground">{shortDate(p.published_at)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{compact(p.impressions)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{compact(p.reactions)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{compact(p.comments)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{compact(p.reposts)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{rate(p)}</td>
                      <td className="px-3 py-3 text-right">
                        {url && (
                          <a href={url} target="_blank" rel="noreferrer" className="inline-flex text-muted-foreground hover:text-primary" title="Open on LinkedIn">
                            <ExternalLink className="size-4" />
                          </a>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {total > PAGE && (
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              <span>{offset + 1}–{Math.min(offset + PAGE, total)} of {total}</span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Previous</Button>
                <Button variant="outline" size="sm" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>Next</Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
