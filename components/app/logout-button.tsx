"use client"
import { usePathname, useRouter } from "next/navigation"
import { LogOut } from "lucide-react"
import { Button } from "@/components/ui/button"

export function LogoutButton() {
  const router = useRouter()
  const pathname = usePathname()
  if (pathname === "/admin/login") return null
  return (
    <Button variant="ghost" size="sm" onClick={async () => { await fetch("/api/admin/login", { method: "DELETE" }); router.replace("/admin/login") }}>
      <LogOut /> Sign out
    </Button>
  )
}
