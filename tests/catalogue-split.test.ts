import { describe, expect, it } from "vitest"
import {
  CAPABILITY_CATALOGUE,
  findCapabilityDefinition,
  listCapabilities
} from "../src/capabilities/catalogue.ts"

describe("split capability catalogue", () => {
  it("preserves a unique, discoverable catalogue after the domain split", () => {
    const names = CAPABILITY_CATALOGUE.map((definition) => definition.name)
    expect(names.length).toBeGreaterThan(140)
    expect(new Set(names).size).toBe(names.length)
    expect(findCapabilityDefinition("matter.open")?.category).toBe("matter")
    expect(findCapabilityDefinition("reviewTable.create")?.category).toBe("reviewTable")
    expect(listCapabilities().some((entry) => entry.name === "auth.token.create")).toBe(true)
  })

  it("keeps the domain composer and registry initialized together", () => {
    expect(CAPABILITY_CATALOGUE.some((definition) => definition.name === "workspace.init")).toBe(true)
    expect(CAPABILITY_CATALOGUE.some((definition) => definition.name === "capabilities.list")).toBe(true)
  })
})
