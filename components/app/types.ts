export type PostStatus = "idea" | "draft" | "scheduled" | "publishing" | "published" | "failed" | "archived"

export type Post = {
  id: string
  body: string
  notes: string
  status: PostStatus
  tone: string | null
  source_url: string | null
  source_title: string | null
  scheduled_at: string | null
  published_at: string | null
  linkedin_urn: string | null
  attempts: number
  last_error: string | null
  impressions: number | null
  reactions: number | null
  comments: number | null
  reposts: number | null
  clicks: number | null
  metrics_updated_at: string | null
  created_at: string
  updated_at: string
  image: { filename: string; mime_type: string; size_bytes: number; alt_text: string } | null
}

export type LintIssue = { level: "error" | "warning" | "tip"; code: string; message: string }

export const TONES = ["professional", "conversational", "storytelling", "hook-first", "contrarian"] as const
export const TONE_LABEL: Record<string, string> = {
  professional: "Professional",
  conversational: "Conversational",
  storytelling: "Storytelling",
  "hook-first": "Hook first",
  contrarian: "Contrarian",
}
