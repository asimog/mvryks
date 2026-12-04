import { describe, expect, it } from "vitest"
import { caseManagerThreadForMatter, deriveChatKey } from "./chatKey"

describe("thread-keyed chat", () => {
  it("prefers the active thread over matter and area keys", () => {
    expect(deriveChatKey("matter", "mat_1", "thr_1")).toBe("thread:thr_1")
    expect(deriveChatKey("matter", "mat_1", null)).toBe("matter:mat_1")
    expect(deriveChatKey("firm", null, "thr_1")).toBe("firm")
    expect(deriveChatKey("personal", null, null)).toBe("personal")
    expect(deriveChatKey("home", null, "thr_1")).toBe("home")
  })

  it("selects the active planning thread that contains the matter", () => {
    const threads = [
      { id: "thr_research", purpose: "research", matterIds: ["mat_1"], active: true },
      { id: "thr_case", purpose: "planning", matterIds: ["mat_1"], active: true },
      { id: "thr_closed", purpose: "planning", matterIds: ["mat_1"], active: false }
    ]
    expect(caseManagerThreadForMatter(threads, "mat_1")).toBe("thr_case")
    expect(caseManagerThreadForMatter(threads, "mat_2")).toBeNull()
    expect(caseManagerThreadForMatter(threads, null)).toBeNull()
  })
})
