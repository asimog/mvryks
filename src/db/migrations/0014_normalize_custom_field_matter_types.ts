import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"

/**
 * Canonicalize matter-type scoping for custom fields. New writes resolve slugs to
 * IDs, but existing rows may contain slugs or `["*"]`. Known references become IDs;
 * unknown references are preserved (they continue to match nothing rather than
 * silently broadening a field to every matter type).
 */
const parseMatterTypeValues = (raw: string): Array<string> | null => {
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return null
    return parsed.filter((entry): entry is string => typeof entry === "string")
  } catch {
    return null
  }
}

export const migration0014 = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient
  const types = yield* sql<{ readonly id: string; readonly slug: string }>`
    SELECT id, slug FROM matter_types
  `
  const lookup = new Map<string, string>()
  for (const type of types) {
    lookup.set(type.id, type.id)
    lookup.set(type.id.toLowerCase(), type.id)
    lookup.set(type.slug, type.id)
    lookup.set(type.slug.toLowerCase(), type.id)
  }

  const definitions = yield* sql<{ readonly id: string; readonly matter_types_json: string }>`
    SELECT id, matter_types_json FROM custom_field_definitions
  `
  for (const definition of definitions) {
    const values = parseMatterTypeValues(definition.matter_types_json)
    if (values === null || values.length === 0) continue
    if (values.includes("*")) {
      yield* sql`
        UPDATE custom_field_definitions SET matter_types_json = '[]' WHERE id = ${definition.id}
      `
      continue
    }
    const canonical: Array<string> = []
    for (const value of values) {
      const id = lookup.get(value) ?? lookup.get(value.toLowerCase()) ?? value
      if (!canonical.includes(id)) canonical.push(id)
    }
    if (JSON.stringify(canonical) !== JSON.stringify(values)) {
      yield* sql`
        UPDATE custom_field_definitions
        SET matter_types_json = ${JSON.stringify(canonical)}
        WHERE id = ${definition.id}
      `
    }
  }
})
