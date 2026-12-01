import { createHash, createPublicKey, verify } from "node:crypto"
import { canonicalJson } from "./canonical.ts"
import type { ExtensionManifest } from "./manifest.ts"

export interface ExtensionSignatureEnvelope {
  readonly algorithm: "ed25519"
  readonly publicKey: string
  readonly signature: string
}

export type ExtensionTrustResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: string }

const parseSignature = (raw: unknown): ExtensionSignatureEnvelope | null => {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  if (
    record.algorithm !== "ed25519" ||
    typeof record.publicKey !== "string" ||
    typeof record.signature !== "string"
  ) {
    return null
  }
  return {
    algorithm: "ed25519",
    publicKey: record.publicKey,
    signature: record.signature
  }
}

const normalizePublicKey = (raw: string): string => {
  const trimmed = raw.trim()
  if (trimmed.includes("BEGIN PUBLIC KEY")) return trimmed
  const wrapped = trimmed.replace(/\s+/g, "").replace(/(.{64})/g, "$1\n").trim()
  return `-----BEGIN PUBLIC KEY-----\n${wrapped}\n-----END PUBLIC KEY-----`
}

export const publicKeyFingerprint = (raw: string): string => {
  const key = createPublicKey(normalizePublicKey(raw))
  const der = key.export({ format: "der", type: "spki" })
  return createHash("sha256").update(der).digest("hex")
}

const FIRST_PARTY_OFFICIAL_IDS = new Set([
  "mvryks.contract-practice",
  "mvryks.india-legal",
  "mvryks.knowledge-rag",
  "mvryks.litigation-practice",
  "mvryks.research-studio"
])

const trustedFingerprints = (): ReadonlyArray<string> =>
  (process.env.MVRYKS_TRUSTED_EXTENSION_KEYS ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)

const signedPayload = (manifest: ExtensionManifest): string => {
  const { signature: _signature, ...rest } = manifest
  return canonicalJson(rest)
}

/**
 * Trust policy:
 * - Private: unsigned allowed; a present signature must still be valid.
 * - Official: unsigned allowed only for the first-party `mvryks` publisher.
 * - Verified: a valid Ed25519 signature from a key in
 *   MVRYKS_TRUSTED_EXTENSION_KEYS is required.
 */
export function verifyManifestSignature(manifest: ExtensionManifest): ExtensionTrustResult {
  const signature = parseSignature(manifest.signature)
  if (signature === null) {
    if (manifest.trustLevel === "Verified") {
      return { ok: false, reason: "Verified extensions require an Ed25519 signature" }
    }
    if (manifest.trustLevel === "Official" && manifest.publisher !== "mvryks") {
      return { ok: false, reason: "Official extensions must be published by mvryks or signed" }
    }
    if (
      manifest.trustLevel === "Official" &&
      manifest.publisher === "mvryks" &&
      !FIRST_PARTY_OFFICIAL_IDS.has(manifest.id)
    ) {
      return {
        ok: false,
        reason: "Unsigned Official extensions must be a known first-party mvryks extension"
      }
    }
    return { ok: true }
  }

  let publicKey
  try {
    publicKey = createPublicKey(normalizePublicKey(signature.publicKey))
  } catch {
    return { ok: false, reason: "Extension public key is not a valid Ed25519 key" }
  }

  const valid = verify(
    null,
    Buffer.from(signedPayload(manifest), "utf8"),
    publicKey,
    Buffer.from(signature.signature, "base64")
  )
  if (!valid) return { ok: false, reason: "Extension signature does not match the manifest" }

  if (manifest.trustLevel !== "Private") {
    const fingerprint = publicKeyFingerprint(signature.publicKey)
    if (!trustedFingerprints().includes(fingerprint)) {
      return {
        ok: false,
        reason: `Extension signing key is not trusted (fingerprint ${fingerprint})`
      }
    }
  }
  return { ok: true }
}
