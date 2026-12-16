import { describe, expect, it } from "vitest"

import {
  formatMinute, isValidTimeZone, localDateKey, nextFreeSlots, normalizeSlots, parseMinute, zonedParts, zonedToUtc, zoneOffsetMinutes,
} from "@/lib/schedule"

const NY = "America/New_York"
const iso = (d: Date) => d.toISOString()

describe("time zones", () => {
  it("validates zone names", () => {
    expect(isValidTimeZone("Europe/London")).toBe(true)
    expect(isValidTimeZone("UTC")).toBe(true)
    expect(isValidTimeZone("Mars/Olympus")).toBe(false)
    expect(isValidTimeZone("")).toBe(false)
  })
  it("reads offsets across DST", () => {
    expect(zoneOffsetMinutes(new Date("2026-01-15T12:00:00Z"), NY)).toBe(-300)
    expect(zoneOffsetMinutes(new Date("2026-07-15T12:00:00Z"), NY)).toBe(-240)
    expect(zoneOffsetMinutes(new Date("2026-07-15T12:00:00Z"), "Asia/Kolkata")).toBe(330)
  })
  it("splits an instant into local parts", () => {
    const z = zonedParts(new Date("2026-03-01T04:30:00Z"), NY)
    expect([z.year, z.month, z.day, z.hour, z.minute]).toEqual([2026, 2, 28, 23, 30])
  })
})

describe("zonedToUtc", () => {
  it("converts ordinary local times", () => {
    expect(iso(zonedToUtc(2026, 1, 15, 9 * 60, NY))).toBe("2026-01-15T14:00:00.000Z")
    expect(iso(zonedToUtc(2026, 7, 15, 9 * 60, NY))).toBe("2026-07-15T13:00:00.000Z")
    expect(iso(zonedToUtc(2026, 7, 15, 9 * 60, "Asia/Kolkata"))).toBe("2026-07-15T03:30:00.000Z")
  })
  it("moves a time inside the spring-forward gap to after the jump", () => {
    // 8 March 2026: clocks go from 02:00 to 03:00 in New York, so 02:30 does not exist.
    expect(iso(zonedToUtc(2026, 3, 8, 2 * 60 + 30, NY))).toBe("2026-03-08T07:30:00.000Z")
  })
  it("picks the first of the two 01:30s when clocks fall back", () => {
    // 1 November 2026: 01:30 happens twice; the first is still daylight time (UTC-4).
    expect(iso(zonedToUtc(2026, 11, 1, 90, NY))).toBe("2026-11-01T05:30:00.000Z")
  })
  it("handles the days either side of a change", () => {
    expect(iso(zonedToUtc(2026, 3, 7, 9 * 60, NY))).toBe("2026-03-07T14:00:00.000Z")
    expect(iso(zonedToUtc(2026, 3, 9, 9 * 60, NY))).toBe("2026-03-09T13:00:00.000Z")
  })
})

describe("slots", () => {
  it("normalises: drops invalid and duplicate slots and sorts", () => {
    expect(normalizeSlots([{ weekday: 3, minute: 540 }, { weekday: 1, minute: 600 }, { weekday: 3, minute: 540 }, { weekday: 7, minute: 0 }, { weekday: 2, minute: 1440 }, { weekday: 1.5, minute: 1 }]))
      .toEqual([{ weekday: 1, minute: 600 }, { weekday: 3, minute: 540 }])
  })
  it("formats and parses HH:MM", () => {
    expect(formatMinute(0)).toBe("00:00")
    expect(formatMinute(9 * 60 + 5)).toBe("09:05")
    expect(parseMinute("9:30")).toBe(570)
    expect(parseMinute("23:59")).toBe(1439)
    expect(parseMinute("24:00")).toBeNull()
    expect(parseMinute("7pm")).toBeNull()
  })
  it("keys instants by local date", () => {
    expect(localDateKey(new Date("2026-03-01T04:30:00Z"), NY)).toBe("2026-02-28")
    expect(localDateKey(new Date("2026-03-01T04:30:00Z"), "UTC")).toBe("2026-03-01")
  })
})

describe("nextFreeSlots", () => {
  // Tuesday and Thursday 09:00 in New York. 2026-01-13 is a Tuesday.
  const slots = [{ weekday: 2, minute: 540 }, { weekday: 4, minute: 540 }]
  const from = new Date("2026-01-12T12:00:00Z") // Monday

  it("returns the next slots in order", () => {
    expect(nextFreeSlots(slots, NY, from, [], 3).map(iso)).toEqual([
      "2026-01-13T14:00:00.000Z",
      "2026-01-15T14:00:00.000Z",
      "2026-01-20T14:00:00.000Z",
    ])
  })
  it("skips slots that are taken (within the gap)", () => {
    const taken = [new Date("2026-01-13T14:10:00Z")]
    expect(iso(nextFreeSlots(slots, NY, from, taken, 1)[0])).toBe("2026-01-15T14:00:00.000Z")
  })
  it("does not treat a post an hour away as taking the slot", () => {
    const taken = [new Date("2026-01-13T15:00:00Z")]
    expect(iso(nextFreeSlots(slots, NY, from, taken, 1)[0])).toBe("2026-01-13T14:00:00.000Z")
  })
  it("skips a slot that starts within the lead time", () => {
    const almost = new Date("2026-01-13T13:57:00Z")
    expect(iso(nextFreeSlots(slots, NY, almost, [], 1)[0])).toBe("2026-01-15T14:00:00.000Z")
  })
  it("follows DST: the 09:00 slot moves in UTC", () => {
    const tue = [{ weekday: 2, minute: 540 }]
    const r = nextFreeSlots(tue, NY, new Date("2026-03-02T00:00:00Z"), [], 2).map(iso)
    expect(r).toEqual(["2026-03-03T14:00:00.000Z", "2026-03-10T13:00:00.000Z"])
  })
  it("returns nothing without slots or when everything in the horizon is taken", () => {
    expect(nextFreeSlots([], NY, from, [], 3)).toEqual([])
    const one = [{ weekday: 2, minute: 540 }]
    const taken = nextFreeSlots(one, NY, from, [], 3)
    expect(nextFreeSlots(one, NY, from, taken, 1, { horizonDays: 20 })).toEqual([])
  })
  it("rolls over month and year ends", () => {
    const r = nextFreeSlots([{ weekday: 5, minute: 600 }], "UTC", new Date("2026-12-30T00:00:00Z"), [], 2).map(iso)
    expect(r).toEqual(["2027-01-01T10:00:00.000Z", "2027-01-08T10:00:00.000Z"])
  })
})
