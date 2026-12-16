import { z } from "zod"

import { sql } from "@/lib/db"
import { defaultTimeZone, isValidTimeZone, normalizeSlots, type Slot } from "@/lib/schedule"

export const TONES = ["professional", "conversational", "storytelling", "hook-first", "contrarian"] as const
export type Tone = (typeof TONES)[number]

/** How you write. Every AI draft is written in this voice; nothing here is required. */
export const Voice = z.object({
  about: z.string().trim().max(1500).default(""),
  audience: z.string().trim().max(800).default(""),
  rules: z.string().trim().max(1500).default(""),
  default_tone: z.enum(TONES).default("professional"),
  default_hashtags: z.array(z.string().trim().regex(/^#?[\p{L}\p{N}_]+$/u).max(60)).max(10).default([]),
  language: z.string().trim().max(40).default("English"),
})
export type Voice = z.infer<typeof Voice>

async function getSetting<T>(key: string): Promise<T | null> {
  const rows = await sql`SELECT value FROM settings WHERE key = ${key}`
  return rows[0] ? (rows[0].value as T) : null
}

async function setSetting(key: string, value: unknown, executor: any = sql): Promise<void> {
  await executor`
    INSERT INTO settings (key, value, updated_at) VALUES (${key}, ${JSON.stringify(value)}::jsonb, NOW())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`
}

export { getSetting, setSetting }

export async function getVoice(): Promise<Voice> {
  return Voice.parse((await getSetting<Partial<Voice>>("voice")) ?? {})
}

export async function saveVoice(v: Voice): Promise<Voice> {
  const clean = Voice.parse({ ...v, default_hashtags: v.default_hashtags.map((t) => t.replace(/^#/, "")) })
  await setSetting("voice", clean)
  return clean
}

export async function getTimeZone(): Promise<string> {
  const tz = await getSetting<string>("timezone")
  return tz && isValidTimeZone(tz) ? tz : defaultTimeZone()
}

export async function getSlots(): Promise<Slot[]> {
  const rows = await sql`SELECT weekday, minute FROM slots ORDER BY weekday, minute`
  return rows.map((r) => ({ weekday: Number(r.weekday), minute: Number(r.minute) }))
}

/** Replace the whole weekly schedule and the time zone in one transaction. */
export async function saveSchedule(input: { timezone: string; slots: Slot[] }): Promise<{ timezone: string; slots: Slot[] }> {
  if (!isValidTimeZone(input.timezone)) throw Object.assign(new Error(`Unknown time zone "${input.timezone}".`), { status: 400 })
  const slots = normalizeSlots(input.slots)
  await sql.transaction(async (tx: any) => {
    await tx`DELETE FROM slots`
    for (const s of slots) await tx`INSERT INTO slots (weekday, minute) VALUES (${s.weekday}, ${s.minute})`
    await setSetting("timezone", input.timezone, tx)
  })
  return { timezone: input.timezone, slots }
}
