import { NextResponse } from "next/server"

import { requireAdmin } from "@/lib/admin-auth"
import { serverError } from "@/lib/api-response"
import { isUuid } from "@/lib/http"

export type IdCtx = { params: Promise<{ id: string }> }

export const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 })

/** Errors thrown with a 4xx `status` carry a message meant for the user; anything else is a 500 with a safe message. */
export function errorResponse(err: unknown, tag: string): NextResponse {
  const status = (err as { status?: unknown })?.status
  if (typeof status === "number" && status >= 400 && status < 500 && err instanceof Error) {
    return NextResponse.json({ error: err.message }, { status })
  }
  return serverError(err, { tag })
}

/** Admin route with a UUID `id` param: checks the session and the id, and maps errors. */
export function adminById(tag: string, fn: (id: string, request: Request) => Promise<NextResponse>) {
  return async (request: Request, { params }: IdCtx) => {
    const denied = await requireAdmin()
    if (denied) return denied
    const { id } = await params
    if (!isUuid(id)) return notFound()
    try {
      return await fn(id, request)
    } catch (err) {
      return errorResponse(err, tag)
    }
  }
}

/** Admin route without params. */
export function admin(tag: string, fn: (request: Request) => Promise<NextResponse>) {
  return async (request: Request) => {
    const denied = await requireAdmin()
    if (denied) return denied
    try {
      return await fn(request)
    } catch (err) {
      return errorResponse(err, tag)
    }
  }
}
