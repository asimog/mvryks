import { describe, expect, it } from "vitest"
import { deriveChatKey } from "../apps/desktop/src/client/chatKey.ts"
import { resolveEnforceOsIsolation } from "../src/domain/assignmentPolicy.ts"
import { buildDesktopAgentStartPayload } from "../src/transport/DesktopStartPayload.ts"

describe("desktop agent start payload", () => {
  it("forwards matter scope, profile, purpose, thread, and isolation", () => {
    const payload = buildDesktopAgentStartPayload(
      {
        actor: "owner",
        workspaceCwd: "C:/firm",
        matterIds: ["mat_a", "mat_b"],
        profileId: "maverick-admin",
        purpose: "review",
        threadId: "thr_1",
        enforceOsIsolation: false,
        noExtensions: true
      },
      "C:/data/mvryks.db"
    )

    expect(payload).toEqual({
      actor: "owner",
      workspaceCwd: "C:/firm",
      dbPath: "C:/data/mvryks.db",
      matterIds: ["mat_a", "mat_b"],
      profileId: "maverick-admin",
      purpose: "review",
      threadId: "thr_1",
      enforceOsIsolation: false,
      noExtensions: true
    })
  })

  it("uses the service database when the caller does not provide one", () => {
    const payload = buildDesktopAgentStartPayload({ actor: "owner" }, "C:/fallback.db")
    expect(payload.dbPath).toBe("C:/fallback.db")
    expect(payload.workspaceCwd).toBe("")
  })

  it("drops invalid purpose, empty matter lists, and non-string values", () => {
    const payload = buildDesktopAgentStartPayload(
      {
        actor: 7,
        matterIds: ["mat_a", 3],
        profileId: 9,
        purpose: "not-a-purpose"
      },
      "C:/fallback.db"
    )

    expect(payload.actor).toBe("")
    expect(payload.matterIds).toEqual(["mat_a"])
    expect(payload.profileId).toBeUndefined()
    expect(payload.purpose).toBeUndefined()
  })
})

describe("worker OS isolation", () => {
  it("defaults to isolated", () => {
    expect(resolveEnforceOsIsolation({})).toBe(true)
  })

  it("refuses a caller request to disable isolation", () => {
    expect(resolveEnforceOsIsolation({ requested: false })).toBe(true)
  })

  it("allows explicit unsandboxed development runs only with an operator flag", () => {
    expect(resolveEnforceOsIsolation({ requested: false, allowUnsandboxed: true })).toBe(false)
    expect(resolveEnforceOsIsolation({ requested: true, allowUnsandboxed: true })).toBe(true)
  })
})

describe("chat routing", () => {
  it("selects the conversation from the current area, not the last sender", () => {
    expect(deriveChatKey("home", "mat_1")).toBe("home")
    expect(deriveChatKey("firm", "mat_1")).toBe("firm")
    expect(deriveChatKey("matter", "mat_1")).toBe("matter:mat_1")
    expect(deriveChatKey("matter", null)).toBe("home")
  })
})
