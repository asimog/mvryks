export const asText = (value: unknown): string =>
  typeof value === "string" ? value : value === null || value === undefined ? "—" : JSON.stringify(value)

export const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}

export const formText = (form: FormData, name: string): string => {
  const value = form.get(name)
  return typeof value === "string" ? value : ""
}

export const errorMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err))
