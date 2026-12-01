import { afterEach, describe, expect, it } from "vitest"
import { generateKeyPairSync, sign } from "node:crypto"
import type { KeyObject } from "node:crypto"
import { canonicalJson } from "../src/extensions/canonical.ts"
import type { ExtensionManifest } from "../src/extensions/manifest.ts"
import { publicKeyFingerprint, verifyManifestSignature } from "../src/extensions/signature.ts"

const originalKeys = process.env.MVRYKS_TRUSTED_EXTENSION_KEYS
afterEach(() => {
  if (originalKeys === undefined) delete process.env.MVRYKS_TRUSTED_EXTENSION_KEYS
  else process.env.MVRYKS_TRUSTED_EXTENSION_KEYS = originalKeys
})

const baseManifest = (
  trustLevel: ExtensionManifest["trustLevel"],
  publisher = "mvryks",
  id = "mvryks.test-extension"
): ExtensionManifest => ({
  schemaVersion: 1,
  id,
  name: "Test Extension",
  version: "1.0.0",
  kind: "atomic",
  publicCategory: "Workflows",
  trustLevel,
  description: "Test",
  publisher
})

const signManifest = (manifest: ExtensionManifest, privateKey: KeyObject, publicKey: string) => {
  const { signature: _signature, ...rest } = manifest
  const signature = sign(null, Buffer.from(canonicalJson(rest), "utf8"), privateKey).toString("base64")
  return { ...rest, signature: { algorithm: "ed25519" as const, publicKey, signature } }
}

describe("extension signature and trust", () => {
  it("allows first-party official extensions and rejects unsigned third-party official extensions", () => {
    expect(verifyManifestSignature(baseManifest("Official", "mvryks", "mvryks.contract-practice"))).toEqual({
      ok: true
    })
    expect(verifyManifestSignature(baseManifest("Official", "someone-else")).ok).toBe(false)
    expect(verifyManifestSignature(baseManifest("Official", "mvryks")).ok).toBe(false)
  })

  it("requires a signature for Verified extensions", () => {
    expect(verifyManifestSignature(baseManifest("Verified")).ok).toBe(false)
  })

  it("verifies a signed manifest only with a trusted key for Verified extensions", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519")
    const pem = publicKey.export({ format: "pem", type: "spki" }).toString()
    const signed = signManifest(baseManifest("Verified"), privateKey, pem)

    expect(verifyManifestSignature(signed).ok).toBe(false)
    process.env.MVRYKS_TRUSTED_EXTENSION_KEYS = publicKeyFingerprint(pem)
    expect(verifyManifestSignature(signed)).toEqual({ ok: true })
  })

  it("accepts a valid self-signed Private extension and rejects tampering", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519")
    const pem = publicKey.export({ format: "pem", type: "spki" }).toString()
    const signed = signManifest(baseManifest("Private", "local"), privateKey, pem)

    expect(verifyManifestSignature(signed)).toEqual({ ok: true })
    expect(verifyManifestSignature({ ...signed, description: "tampered" }).ok).toBe(false)
  })
})
