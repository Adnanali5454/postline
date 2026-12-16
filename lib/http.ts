import { z } from "zod"
import { NextResponse } from "next/server"
import { isValidEmail } from "@/lib/utils"

/** Parse a JSON body with a zod schema. Returns the data, or a 400 response listing the problems. */
export async function parseBody<T extends z.ZodType>(request: Request, schema: T): Promise<{ data: z.infer<T> } | { error: NextResponse }> {
  const raw = await request.json().catch(() => undefined)
  if (raw === undefined) return { error: NextResponse.json({ error: "Send a JSON body." }, { status: 400 }) }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }))
    return { error: NextResponse.json({ error: issues[0] ? `${issues[0].path || "body"}: ${issues[0].message}` : "Invalid body", issues }, { status: 400 }) }
  }
  return { data: parsed.data }
}

export const Email = z.string().trim().max(254).refine(isValidEmail, "Enter a valid email address")

export const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)
