import { TONE } from "@/components/app/api"
import { cn } from "@/lib/utils"

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium capitalize", TONE[status] ?? "bg-muted", className)}>
      {status}
    </span>
  )
}
