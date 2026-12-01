/** Canonical capability fingerprints used by snapshot tests and the contract checker. */
import { createHash } from "node:crypto"
import { JsonSchema, Schema } from "effect"
import type { CapabilityContract } from "../capabilities/catalogue-core.ts"

export const sha256 = (value: string): string => createHash("sha256").update(value).digest("hex")

export const canonicalJson = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonicalJson)
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = canonicalJson((value as Record<string, unknown>)[key])
    }
    return out
  }
  return value
}

export interface CapabilitySchemaRow {
  readonly name: string
  readonly input: unknown
  readonly output: unknown
}

export const capabilitySchemaRows = (
  definitions: ReadonlyArray<CapabilityContract>
): ReadonlyArray<CapabilitySchemaRow> =>
  definitions
    .map((definition) => ({
      name: definition.name,
      input: Schema.toJsonSchemaDocument(definition.inputSchema),
      output: JsonSchema.toDocumentDraft07(Schema.toJsonSchemaDocument(definition.outputSchema))
    }))
    .sort((left, right) => left.name.localeCompare(right.name))

export const fingerprintNames = (definitions: ReadonlyArray<CapabilityContract>): string =>
  sha256(JSON.stringify(definitions.map((definition) => definition.name).sort()))

export const fingerprintSchemas = (definitions: ReadonlyArray<CapabilityContract>): string =>
  sha256(JSON.stringify(canonicalJson(capabilitySchemaRows(definitions))))

export const fingerprintContract = (definition: CapabilityContract): string =>
  sha256(
    JSON.stringify(
      canonicalJson({
        name: definition.name,
        inputJsonSchema: Schema.toJsonSchemaDocument(definition.inputSchema),
        outputJsonSchema: JsonSchema.toDocumentDraft07(Schema.toJsonSchemaDocument(definition.outputSchema))
      })
    )
  )
