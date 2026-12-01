/**
 * The visible chat is scoped by area/matter, not by the last key that sent a
 * message. Keep this pure so the React routing can be tested without a DOM.
 */
export function deriveChatKey(area: string, activeMatterId: string | null): string {
  if (area === "matter" && activeMatterId) return `matter:${activeMatterId}`
  if (area === "firm") return "firm"
  return "home"
}
