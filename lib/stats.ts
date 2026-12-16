import { sql } from "@/lib/db"
import { getTimeZone } from "@/lib/settings"

/** Numbers for the overview page. */
export async function overview() {
  const tz = await getTimeZone()
  const [counts] = await sql`
    SELECT
      COUNT(*) FILTER (WHERE status = 'idea')::int AS ideas,
      COUNT(*) FILTER (WHERE status = 'draft')::int AS drafts,
      COUNT(*) FILTER (WHERE status IN ('scheduled', 'publishing'))::int AS scheduled,
      COUNT(*) FILTER (WHERE status = 'published')::int AS published,
      COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
      COUNT(*) FILTER (WHERE status = 'published' AND published_at > NOW() - INTERVAL '30 days')::int AS published_30d,
      MIN(scheduled_at) FILTER (WHERE status = 'scheduled') AS next_at,
      MAX(published_at) AS last_published_at
    FROM posts`

  const weekly = await sql`
    SELECT to_char(w.week, 'YYYY-MM-DD') AS week, COUNT(p.id)::int AS posts
    FROM generate_series(date_trunc('week', NOW()) - INTERVAL '11 weeks', date_trunc('week', NOW()), INTERVAL '1 week') AS w(week)
    LEFT JOIN posts p ON p.status = 'published' AND date_trunc('week', p.published_at) = w.week
    GROUP BY w.week ORDER BY w.week`

  const byWeekday = await sql`
    SELECT EXTRACT(DOW FROM published_at AT TIME ZONE ${tz})::int AS weekday, COUNT(*)::int AS posts,
      ROUND(AVG(impressions))::int AS avg_impressions
    FROM posts WHERE status = 'published' GROUP BY 1 ORDER BY 1`

  const byTone = await sql`
    SELECT COALESCE(tone, 'unset') AS tone, COUNT(*)::int AS posts, ROUND(AVG(impressions))::int AS avg_impressions,
      ROUND(AVG((COALESCE(reactions, 0) + COALESCE(comments, 0) + COALESCE(reposts, 0) + COALESCE(clicks, 0))::numeric
        / NULLIF(impressions, 0)) * 100, 2)::float8 AS engagement_pct
    FROM posts WHERE status = 'published' GROUP BY 1 ORDER BY posts DESC`

  const [totals] = await sql`
    SELECT COALESCE(SUM(impressions), 0)::int AS impressions, COALESCE(SUM(reactions), 0)::int AS reactions,
      COALESCE(SUM(comments), 0)::int AS comments, COALESCE(SUM(reposts), 0)::int AS reposts,
      COUNT(*) FILTER (WHERE metrics_updated_at IS NOT NULL)::int AS with_metrics
    FROM posts WHERE status = 'published' AND published_at > NOW() - INTERVAL '90 days'`

  const top = await sql`
    SELECT id, left(body, 160) AS excerpt, published_at, impressions, reactions, comments, reposts, linkedin_urn
    FROM posts WHERE status = 'published' AND impressions IS NOT NULL
    ORDER BY impressions DESC LIMIT 5`

  return { timezone: tz, counts, weekly, by_weekday: byWeekday, by_tone: byTone, totals, top }
}
