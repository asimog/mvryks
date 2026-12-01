/**
 * Matter-type scoping for custom fields must be canonical. Callers naturally use
 * slugs (`litigation`) while the database stores IDs (`mtt_...`); resolve both and
 * reject unknown references instead of silently storing a never-matching string.
 */
export interface MatterTypeSelection {
  readonly ids: ReadonlyArray<string>
  readonly unknown: ReadonlyArray<string>
}

export function normalizeMatterTypeSelection(
  values: ReadonlyArray<string> | undefined,
  resolve: (value: string) => string | null
): MatterTypeSelection {
  const cleaned = (values ?? []).map((value) => value.trim()).filter(Boolean)
  if (cleaned.length === 0 || cleaned.includes("*")) {
    return { ids: [], unknown: [] }
  }
  const ids = new Set<string>()
  const unknown: Array<string> = []
  for (const value of cleaned) {
    const id = resolve(value) ?? resolve(value.toLowerCase())
    if (id === null) unknown.push(value)
    else ids.add(id)
  }
  return { ids: Array.from(ids), unknown }
}
