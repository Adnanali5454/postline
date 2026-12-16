/**
 * Weekly posting slots in a time zone. Pure functions, unit tested, no date library.
 *
 * A slot is a weekday (0 = Sunday) and a minute of the day (540 = 09:00) in the schedule's IANA time zone.
 * "Add to queue" takes the next slot that has no post yet. Daylight saving is handled by converting each
 * local slot time to UTC on its own date (see zonedToUtc for the two transition days).
 */

export interface Slot {
  weekday: number
  minute: number
}

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const

export function isValidTimeZone(tz: string): boolean {
  if (!tz || typeof tz !== "string") return false
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz })
    return true
  } catch {
    return false
  }
}

export function defaultTimeZone(): string {
  const env = process.env.DEFAULT_TIMEZONE
  return env && isValidTimeZone(env) ? env : "UTC"
}

export interface ZonedParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  weekday: number
}

const formatters = new Map<string, Intl.DateTimeFormat>()
function formatter(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      weekday: "short",
    })
    formatters.set(tz, f)
  }
  return f
}

const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

/** Wall-clock parts of an instant in a time zone. */
export function zonedParts(date: Date, tz: string): ZonedParts {
  const p: Record<string, string> = {}
  for (const part of formatter(tz).formatToParts(date)) p[part.type] = part.value
  return {
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    hour: Number(p.hour) % 24,
    minute: Number(p.minute),
    weekday: SHORT_DAYS.indexOf(p.weekday),
  }
}

/** Minutes the zone is ahead of UTC at this instant. */
export function zoneOffsetMinutes(date: Date, tz: string): number {
  const z = zonedParts(date, tz)
  const asUtc = Date.UTC(z.year, z.month - 1, z.day, z.hour, z.minute)
  return Math.round((asUtc - Math.floor(date.getTime() / 60000) * 60000) / 60000)
}

/**
 * The instant at which the wall clock in `tz` shows this local date and time. When the time occurs twice
 * (clocks go back) the earlier one wins; when it does not exist (clocks go forward) it moves forward by the
 * length of the jump, so 02:30 on that day becomes 03:30.
 */
export function zonedToUtc(year: number, month: number, day: number, minuteOfDay: number, tz: string): Date {
  const guess = Date.UTC(year, month - 1, day, Math.floor(minuteOfDay / 60), minuteOfDay % 60)
  const offsets = new Set<number>()
  for (const probe of [guess - 36 * 3600000, guess, guess + 36 * 3600000]) offsets.add(zoneOffsetMinutes(new Date(probe), tz))
  const candidates = [...offsets].map((off) => guess - off * 60000)
  const matches = candidates.filter((t) => {
    const z = zonedParts(new Date(t), tz)
    return z.year === year && z.month === month && z.day === day && z.hour * 60 + z.minute === minuteOfDay
  })
  return new Date(matches.length > 0 ? Math.min(...matches) : Math.max(...candidates))
}

export function normalizeSlots(slots: Slot[]): Slot[] {
  const seen = new Set<string>()
  return slots
    .filter((s) => Number.isInteger(s.weekday) && s.weekday >= 0 && s.weekday <= 6 && Number.isInteger(s.minute) && s.minute >= 0 && s.minute < 1440)
    .filter((s) => {
      const k = `${s.weekday}:${s.minute}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
    .sort((a, b) => a.weekday - b.weekday || a.minute - b.minute)
}

/**
 * The next `count` slot times after `from` that no post holds yet. A slot counts as taken when a post is
 * scheduled within `gapMinutes` of it. Looks at most `horizonDays` ahead.
 */
export function nextFreeSlots(
  slots: Slot[],
  tz: string,
  from: Date,
  taken: Date[],
  count = 1,
  opts: { horizonDays?: number; gapMinutes?: number; leadMinutes?: number } = {},
): Date[] {
  const list = normalizeSlots(slots)
  if (list.length === 0 || count <= 0) return []
  const horizon = opts.horizonDays ?? 120
  const gap = (opts.gapMinutes ?? 30) * 60000
  const earliest = from.getTime() + (opts.leadMinutes ?? 5) * 60000
  const takenMs = taken.map((d) => d.getTime()).sort((a, b) => a - b)
  const isTaken = (t: number) => takenMs.some((x) => Math.abs(x - t) < gap)

  const out: Date[] = []
  const start = zonedParts(from, tz)
  // Walk local calendar days; Date.UTC handles month and year rollover.
  for (let i = 0; i <= horizon && out.length < count; i++) {
    const day = new Date(Date.UTC(start.year, start.month - 1, start.day + i))
    const weekday = day.getUTCDay()
    for (const s of list) {
      if (s.weekday !== weekday) continue
      const at = zonedToUtc(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), s.minute, tz)
      if (at.getTime() < earliest || isTaken(at.getTime())) continue
      out.push(at)
      if (out.length >= count) break
    }
  }
  return out
}

export function formatMinute(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`
}

export function parseMinute(hhmm: string): number | null {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim())
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

/** Local date key (YYYY-MM-DD) of an instant in a zone, for grouping the queue by day. */
export function localDateKey(date: Date, tz: string): string {
  const z = zonedParts(date, tz)
  return `${z.year}-${String(z.month).padStart(2, "0")}-${String(z.day).padStart(2, "0")}`
}
