import { NextResponse } from "next/server"
import { z } from "zod"
import { parseBody } from "@/lib/http"
import { deleteImage, getImage, getPost, maxImageBytes, saveImage, setImageAlt } from "@/lib/posts"
import { adminById, notFound } from "@/lib/route"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

/** GET: the image, for previews in the admin. */
export const GET = adminById("admin-image", async (id) => {
  const img = await getImage(id)
  if (!img) return notFound()
  return new NextResponse(new Uint8Array(img.data), {
    headers: { "Content-Type": img.mime_type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  })
})

/** POST multipart/form-data: `file` (JPEG, PNG or GIF) and optional `alt`. */
export const POST = adminById("admin-image", async (id, request) => {
  if (Number(request.headers.get("content-length") || 0) > maxImageBytes() + 1024 * 1024)
    return NextResponse.json({ error: `Images can be up to ${maxImageBytes() / 1048576} MB.` }, { status: 413 })
  const form = await request.formData()
  const file = form.get("file")
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Attach an image in the `file` field." }, { status: 400 })
  const post = await saveImage(id, { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()), alt: String(form.get("alt") ?? "") })
  return post ? NextResponse.json({ post }) : notFound()
})

/** PATCH { alt }: change the image description. */
export const PATCH = adminById("admin-image", async (id, request) => {
  const body = await parseBody(request, z.object({ alt: z.string().max(1000) }))
  if ("error" in body) return body.error
  await setImageAlt(id, body.data.alt)
  return NextResponse.json({ post: await getPost(id) })
})

export const DELETE = adminById("admin-image", async (id) => {
  const post = await deleteImage(id)
  return post ? NextResponse.json({ post }) : notFound()
})
