import crypto from "crypto"

/**
 * Encrypts secrets at rest (the LinkedIn access token) with AES-256-GCM. The key comes from
 * TOKEN_ENCRYPTION_KEY, or SESSION_SECRET when that is not set, hashed to 32 bytes. Changing the key means
 * reconnecting LinkedIn once; nothing else is encrypted.
 */
function key(): Buffer {
  const secret = process.env.TOKEN_ENCRYPTION_KEY || process.env.SESSION_SECRET
  if (!secret || secret.length < 16) throw new Error("Set TOKEN_ENCRYPTION_KEY or SESSION_SECRET (16+ characters) to store tokens.")
  return crypto.createHash("sha256").update(`postline:${secret}`).digest()
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv)
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()])
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".")
}

/** Returns null when the value was encrypted with another key or has been tampered with. */
export function decryptSecret(sealed: string): string | null {
  const [v, iv, tag, data] = sealed.split(".")
  if (v !== "v1" || !iv || !tag || data === undefined) return null
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"))
    decipher.setAuthTag(Buffer.from(tag, "base64url"))
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8")
  } catch {
    return null
  }
}
