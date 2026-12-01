/**
 * Normalizes the desktop `mvryks:maverick:start` IPC payload into the transport
 * `agentStart` input. Keeping this pure makes the Electron wiring testable
 * without booting Electron or the service.
 */

export type AgentStartPurpose =
  | "general"
  | "research"
  | "drafting"
  | "review"
  | "planning"
  | "other"

export interface DesktopAgentStartPayload {
  readonly actor: string
  readonly workspaceCwd: string
  readonly dbPath: string
  readonly matterId?: string
  readonly matterIds?: ReadonlyArray<string>
  readonly profileId?: string
  readonly purpose?: AgentStartPurpose
  readonly threadId?: string
  readonly enforceOsIsolation?: boolean
  readonly agentDir?: string
  readonly noExtensions?: boolean
  readonly noSession?: boolean
}

const PURPOSES: ReadonlySet<string> = new Set([
  "general",
  "research",
  "drafting",
  "review",
  "planning",
  "other"
])

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const strings = (value: unknown): ReadonlyArray<string> | undefined => {
  if (!Array.isArray(value)) return undefined
  const out = value.filter((entry): entry is string => typeof entry === "string")
  return out.length > 0 ? out : undefined
}

export function buildDesktopAgentStartPayload(
  rawPayload: unknown,
  fallbackDbPath: string
): DesktopAgentStartPayload {
  const obj = isRecord(rawPayload) ? rawPayload : {}
  const dbPath =
    typeof obj.dbPath === "string" && obj.dbPath.trim().length > 0
      ? obj.dbPath
      : fallbackDbPath
  const purpose =
    typeof obj.purpose === "string" && PURPOSES.has(obj.purpose)
      ? (obj.purpose as AgentStartPurpose)
      : undefined
  const matterIds = strings(obj.matterIds)
  const matterId = typeof obj.matterId === "string" ? obj.matterId : undefined

  return {
    actor: typeof obj.actor === "string" ? obj.actor : "",
    workspaceCwd: typeof obj.workspaceCwd === "string" ? obj.workspaceCwd : "",
    dbPath,
    ...(matterId !== undefined ? { matterId } : {}),
    ...(matterIds !== undefined ? { matterIds } : {}),
    ...(typeof obj.profileId === "string" ? { profileId: obj.profileId } : {}),
    ...(purpose !== undefined ? { purpose } : {}),
    ...(typeof obj.threadId === "string" ? { threadId: obj.threadId } : {}),
    ...(typeof obj.enforceOsIsolation === "boolean"
      ? { enforceOsIsolation: obj.enforceOsIsolation }
      : {}),
    ...(typeof obj.agentDir === "string" ? { agentDir: obj.agentDir } : {}),
    ...(typeof obj.noExtensions === "boolean" ? { noExtensions: obj.noExtensions } : {}),
    ...(typeof obj.noSession === "boolean" ? { noSession: obj.noSession } : {})
  }
}
