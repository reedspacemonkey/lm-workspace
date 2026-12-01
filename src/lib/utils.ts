import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Fall through to execCommand fallback if Clipboard API is blocked
    }
  }
  if (typeof document === "undefined") {
    return false
  }
  try {
    const textarea = document.createElement("textarea")
    textarea.value = text
    textarea.setAttribute("readonly", "")
    textarea.style.position = "fixed"
    textarea.style.top = "-9999px"
    textarea.style.left = "-9999px"
    textarea.style.opacity = "0"
    document.body.appendChild(textarea)
    textarea.select()
    const ok = typeof document.execCommand === "function" && document.execCommand("copy")
    document.body.removeChild(textarea)
    return ok
  } catch {
    return false
  }
}

export async function readBoundedResponseText(
  res: Pick<Response, "body" | "text">,
  maxBytes: number,
  truncationNotice: string = ""
): Promise<string> {
  const limit = Math.max(1, Math.floor(maxBytes))
  if (!res.body || typeof res.body.getReader !== "function") {
    const raw = await res.text()
    if (raw.length > limit) {
      return truncationNotice ? `${raw.slice(0, limit)}${truncationNotice}` : raw.slice(0, limit)
    }
    return raw
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let totalBytes = 0
  let result = ""
  let truncated = false

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value || value.byteLength === 0) continue

      if (totalBytes + value.byteLength > limit) {
        const remaining = Math.max(0, limit - totalBytes)
        if (remaining > 0) {
          result += decoder.decode(value.subarray(0, remaining), { stream: false })
        } else {
          result += decoder.decode()
        }
        truncated = true
        break
      }

      totalBytes += value.byteLength
      result += decoder.decode(value, { stream: true })
    }
    if (!truncated) {
      result += decoder.decode()
    }
  } finally {
    await reader.cancel().catch(() => {})
  }

  return truncated && truncationNotice ? `${result}${truncationNotice}` : result
}

export async function readBoundedJson<T = any>(
  res: { body?: ReadableStream<Uint8Array> | null; text?: () => Promise<string>; json?: () => Promise<T> },
  maxBytes: number = 2 * 1024 * 1024
): Promise<T> {
  const limit = Math.max(1, Math.floor(maxBytes))

  if (!res.body || typeof res.body.getReader !== "function") {
    if (typeof res.text === "function") {
      const raw = await res.text()
      const byteLen = new TextEncoder().encode(raw).byteLength
      if (byteLen > limit) {
        throw new Error(`JSON response exceeded maximum allowed size (${limit} bytes)`)
      }
      return JSON.parse(raw) as T
    }
    if (typeof res.json === "function") {
      return await res.json()
    }
    throw new Error("Response object does not support body streaming, text(), or json()")
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let totalBytes = 0
  let raw = ""

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value || value.byteLength === 0) continue

      totalBytes += value.byteLength
      if (totalBytes > limit) {
        throw new Error(`JSON response exceeded maximum allowed size (${limit} bytes)`)
      }
      raw += decoder.decode(value, { stream: true })
    }
    raw += decoder.decode()
  } finally {
    await reader.cancel().catch(() => {})
  }

  return JSON.parse(raw) as T
}

