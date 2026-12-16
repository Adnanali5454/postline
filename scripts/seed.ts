/**
 * Demo data for a local install: a few ideas and drafts, two queued posts, and published posts with numbers,
 * so every screen has something to show. All text is invented. Refuses to run with NODE_ENV=production.
 *
 *   npm run seed
 */
import { closeDb, sql } from "@/lib/db"
import { createDraft, schedulePost, freeSlots } from "@/lib/posts"
import { saveVoice } from "@/lib/settings"

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to seed a production database.")
  process.exit(1)
}

const ideas = [
  "What a night shift taught me about handovers",
  "Checklists are a kindness, not a sign of distrust",
]

const drafts = [
  {
    tone: "storytelling" as const,
    body: `The best handover I ever saw took 90 seconds.

No slides. No long email. Three questions, every shift:
1. What is still open?
2. What surprised you?
3. Who needs a call back before noon?

The team stopped losing promises between shifts within a month.

What does your handover look like?`,
  },
  {
    tone: "hook-first" as const,
    body: `Most "process problems" are memory problems.

If a task lives in one person's head, it leaves when they clock out. Write it down once, in the place the next person will look, and you have a process.

#operations #leadership`,
  },
  {
    tone: "contrarian" as const,
    body: `Unpopular opinion: a weekly meeting with no agenda is not a meeting. It is a habit.

Cancel it for a month. Keep a list of what you actually missed. Bring back only that.`,
  },
]

const published = [
  { days: 3, body: "Three things I check before any big week: staffing gaps, open promises to guests, and who is new on the team. The third one matters most.", m: [4210, 96, 14, 5, 31] },
  { days: 7, body: "A new manager asked me how to earn trust fast. Do the boring thing you said you would do, on the day you said you would do it. Repeat.", m: [9870, 241, 38, 12, 64] },
  { days: 12, body: "We cut check-in complaints by a third without new software. We changed who answers the phone at 3 pm. Small moves, big effects.", m: [2650, 58, 9, 2, 17] },
  { days: 18, body: "Your team does not read the policy. It copies what you do on a busy Friday.", m: [15320, 402, 61, 33, 88] },
]

async function main() {
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM posts`
  if (n > 0 && !process.argv.includes("--force")) {
    console.log(`The database already has ${n} posts. Run with --force to add the demo data anyway.`)
    return
  }

  await saveVoice({
    about: "Operations lead in a service business. Writes about teams, handovers and simple systems.",
    audience: "First-time managers and supervisors.",
    rules: "Short sentences. One idea per post. No buzzwords. Plain numbers.",
    default_tone: "conversational",
    default_hashtags: [],
    language: "English",
  })

  for (const body of ideas) await createDraft({ body, notes: "", status: "idea", tone: null, source_url: null, source_title: null })
  const made = []
  for (const d of drafts) made.push(await createDraft({ body: d.body, notes: "", status: "draft", tone: d.tone, source_url: null, source_title: null }))

  // Queue the first two drafts into the next free slots.
  const slots = await freeSlots(2)
  for (let i = 0; i < Math.min(2, slots.length); i++) if (made[i]) await schedulePost(made[i]!.id, slots[i])

  for (const [i, p] of published.entries()) {
    const at = new Date(Date.now() - p.days * 86400000)
    const [impressions, reactions, comments, reposts, clicks] = p.m
    await sql`
      INSERT INTO posts (body, status, tone, published_at, scheduled_at, linkedin_urn, impressions, reactions, comments, reposts, clicks, metrics_updated_at)
      VALUES (${p.body}, 'published', 'conversational', ${at}, ${at}, ${`urn:li:share:70000000000000000${i}`},
              ${impressions}, ${reactions}, ${comments}, ${reposts}, ${clicks}, NOW())`
  }
  console.log(`Seeded ${ideas.length} ideas, ${drafts.length} drafts (${Math.min(2, slots.length)} queued) and ${published.length} published posts.`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => closeDb())
