"use client"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { cn } from "@/lib/utils"

const LINKS = [
  { href: "/admin", label: "Overview", match: (p: string) => p === "/admin" },
  { href: "/admin/queue", label: "Queue", match: (p: string) => p.startsWith("/admin/queue") },
  { href: "/admin/drafts", label: "Drafts", match: (p: string) => p.startsWith("/admin/drafts") || p.startsWith("/admin/posts") },
  { href: "/admin/compose", label: "Compose", match: (p: string) => p.startsWith("/admin/compose") },
  { href: "/admin/published", label: "Published", match: (p: string) => p.startsWith("/admin/published") },
  { href: "/admin/settings", label: "Settings", match: (p: string) => p.startsWith("/admin/settings") },
]

export function AdminNav() {
  const pathname = usePathname() ?? ""
  if (pathname.startsWith("/admin/login")) return null
  return (
    <nav className="flex items-center gap-1 overflow-x-auto text-sm">
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className={cn(
            "rounded-md px-3 py-1.5 text-muted-foreground transition-colors hover:text-foreground",
            l.match(pathname) && "bg-muted font-medium text-foreground",
          )}
        >
          {l.label}
        </Link>
      ))}
    </nav>
  )
}
