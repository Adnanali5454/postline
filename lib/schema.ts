import { sql } from "@/lib/db"

/** Idempotent schema. Every statement must be safe to run on every boot. */
export async function initializeSchema(): Promise<void> {
  await sql`CREATE EXTENSION IF NOT EXISTS pgcrypto`

  await sql`
    CREATE TABLE IF NOT EXISTS posts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      body TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('idea', 'draft', 'scheduled', 'publishing', 'published', 'failed', 'archived')),
      tone TEXT,
      source_url TEXT,
      source_title TEXT,
      source_key TEXT UNIQUE,
      scheduled_at TIMESTAMPTZ,
      published_at TIMESTAMPTZ,
      linkedin_urn TEXT,
      attempts INTEGER NOT NULL DEFAULT 0,
      next_attempt_at TIMESTAMPTZ,
      last_error TEXT,
      impressions INTEGER,
      reactions INTEGER,
      comments INTEGER,
      reposts INTEGER,
      clicks INTEGER,
      metrics_updated_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`
  await sql`CREATE INDEX IF NOT EXISTS posts_status_idx ON posts (status, scheduled_at)`
  await sql`CREATE INDEX IF NOT EXISTS posts_due_idx ON posts (scheduled_at) WHERE status = 'scheduled'`
  await sql`CREATE INDEX IF NOT EXISTS posts_published_idx ON posts (published_at DESC) WHERE status = 'published'`
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS posts_urn_idx ON posts (linkedin_urn) WHERE linkedin_urn IS NOT NULL`

  await sql`
    CREATE TABLE IF NOT EXISTS post_images (
      post_id UUID PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      alt_text TEXT NOT NULL DEFAULT '',
      data BYTEA NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`

  await sql`
    CREATE TABLE IF NOT EXISTS slots (
      id SERIAL PRIMARY KEY,
      weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
      minute SMALLINT NOT NULL CHECK (minute BETWEEN 0 AND 1439),
      UNIQUE (weekday, minute)
    )`

  await sql`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`

  await sql`
    CREATE TABLE IF NOT EXISTS feeds (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      url TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL DEFAULT '',
      tone TEXT NOT NULL DEFAULT 'professional',
      use_ai BOOLEAN NOT NULL DEFAULT true,
      active BOOLEAN NOT NULL DEFAULT true,
      item_count INTEGER NOT NULL DEFAULT 0,
      last_checked_at TIMESTAMPTZ,
      last_error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`

  // Feed items already turned into drafts, kept even when the draft is deleted so it is not recreated.
  await sql`
    CREATE TABLE IF NOT EXISTS feed_seen (
      source_key TEXT PRIMARY KEY,
      seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`

  // Seed a sensible weekly schedule once: Tuesday to Thursday at 09:00.
  await sql`
    INSERT INTO slots (weekday, minute)
    SELECT d, 540 FROM unnest(ARRAY[2, 3, 4]) AS d
    WHERE NOT EXISTS (SELECT 1 FROM settings WHERE key = 'slots_seeded')
    ON CONFLICT DO NOTHING`
  await sql`INSERT INTO settings (key, value) VALUES ('slots_seeded', 'true') ON CONFLICT DO NOTHING`
}
