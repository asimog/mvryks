export function deriveChatKey(
  area: string,
  activeMatterId: string | null,
  activeThreadId?: string | null
): string {
  if (area === "matter" && activeThreadId) return `thread:${activeThreadId}`
  if (area === "matter" && activeMatterId) return `matter:${activeMatterId}`
  if (area === "firm") return "firm"
  if (area === "personal") return "personal"
  return "home"
}

export function caseManagerThreadForMatter(
  threads: ReadonlyArray<{
    id: string
    purpose: string
    matterIds: ReadonlyArray<string>
    active: boolean
  }>,
  matterId: string | null
): string | null {
  if (!matterId) return null
  const match = threads.find(
    (thread) => thread.active && thread.purpose === "planning" && thread.matterIds.includes(matterId)
  )
  return match?.id ?? null
}
