"use client"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { ImageIcon, Plus } from "lucide-react"
import { toast } from "sonner"

import { api, excerpt, when } from "@/components/app/api"
import { StatusBadge } from "@/components/app/status-badge"
import type { Post } from "@/components/app/types"
import { TONE_LABEL } from "@/components/app/types"
import { Button } from "@/components/ui/button"
import { foldPreview } from "@/lib/text"
import { cn } from "@/lib/utils"

/** Creates an empty draft (or an idea) and opens the editor. */
export function NewPostButton({ status = "draft", label = "New post", variant = "default" }: { status?: "draft" | "idea"; label?: string; variant?: "default" | "outline" }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  return (
    <Button
      variant={variant}
      disabled={busy}
      onClick={async () => {
        setBusy(true)
        try {
          const { post } = await api<{ post: Post }>("/api/admin/posts", { method: "POST", json: { status } })
          router.push(`/admin/posts/${post.id}`)
        } catch (e: any) {
          toast.error(e.message)
          setBusy(false)
        }
      }}
    >
      <Plus className="size-4" /> {label}
    </Button>
  )
}

/** One post in a list: status, time, first lines and a link to the editor. */
export function PostRow({ post, time, actions }: { post: Post; time?: string | null; actions?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-4 rounded-lg border bg-background p-4 transition-colors hover:border-primary/40">
      <div className="min-w-0 flex-1">
        <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <StatusBadge status={post.status} />
          {time !== undefined && <span className="tabular-nums">{time ? when(time) : "Not scheduled"}</span>}
          {post.tone && <span>{TONE_LABEL[post.tone] ?? post.tone}</span>}
          {post.image && <span className="flex items-center gap-1"><ImageIcon className="size-3" /> Image</span>}
          {post.source_title && <span className="truncate">From: {post.source_title}</span>}
        </div>
        <Link href={`/admin/posts/${post.id}`} className="block text-sm leading-relaxed hover:text-primary">
          {excerpt(post.body, 220)}
        </Link>
        {post.status === "failed" && post.last_error && <p className="mt-1.5 text-xs text-rose-700">{post.last_error}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
    </div>
  )
}

/** How the post will look in the feed, with the "…see more" fold. */
export function LinkedInPreview({ body, name, imageUrl, expanded = false }: { body: string; name?: string | null; imageUrl?: string | null; expanded?: boolean }) {
  const [open, setOpen] = useState(expanded)
  const fold = foldPreview(body)
  const shown = open || !fold.folded ? body : fold.visible
  return (
    <div className="overflow-hidden rounded-lg border bg-white text-[14px] leading-[1.45] text-zinc-900 shadow-sm">
      <div className="flex items-center gap-2.5 p-3 pb-2">
        <div className="grid size-10 place-items-center rounded-full bg-primary/15 text-sm font-semibold text-primary">{(name || "You").slice(0, 1)}</div>
        <div>
          <div className="text-sm font-semibold">{name || "You"}</div>
          <div className="text-xs text-zinc-500">Now · 🌐</div>
        </div>
      </div>
      <div className="whitespace-pre-wrap break-words px-3 pb-3">
        {shown || <span className="text-zinc-400">Your post will appear here.</span>}
        {fold.folded && !open && (
          <button type="button" onClick={() => setOpen(true)} className="text-zinc-500 hover:text-primary hover:underline"> …see more</button>
        )}
      </div>
      {imageUrl && <img src={imageUrl} alt="" className={cn("max-h-[420px] w-full border-t object-cover")} />}
    </div>
  )
}
