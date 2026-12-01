import { afterEach, describe, expect, it } from "vitest"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { normalizeMatterTypeSelection } from "../src/domain/matterTypeRefs.ts"
import { selectFirmPolicyFields } from "../src/services/ContextAssembler.ts"
import { isPathInside, resolveDocPath } from "../packages/maverick-runtime/src/extensions/mvryks-skills.ts"

const tempDirs: Array<string> = []
const tempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-phase2-"))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe("firm policy specificity", () => {
  const rows = [
    {
      fields_json: JSON.stringify({ governingLaw: "Ontario", forum: "ONSC" }),
      matter_type_slug: "litigation",
      practice_area_slug: null
    },
    {
      fields_json: JSON.stringify({ governingLaw: "India", forum: "General", jurisdiction: "IN" }),
      matter_type_slug: null,
      practice_area_slug: null
    }
  ]

  it("lets the specific matter-type policy win per field and fills gaps from the general policy", () => {
    expect(selectFirmPolicyFields(rows, "litigation", ["civil"])).toEqual({
      governingLaw: "Ontario",
      forum: "ONSC",
      jurisdiction: "IN",
      practiceArea: null,
      matterType: null
    })
  })

  it("does not apply a matter-type policy to a different matter type", () => {
    expect(selectFirmPolicyFields(rows, "contract", ["commercial"])).toEqual({
      governingLaw: "India",
      forum: "General",
      jurisdiction: "IN",
      practiceArea: null,
      matterType: null
    })
  })

  it("filters practice-area policy and is case-insensitive", () => {
    const areaRows = [
      {
        fields_json: JSON.stringify({ governingLaw: "Criminal Code" }),
        matter_type_slug: null,
        practice_area_slug: "criminal"
      },
      {
        fields_json: JSON.stringify({ governingLaw: "General law" }),
        matter_type_slug: null,
        practice_area_slug: null
      }
    ]
    expect(selectFirmPolicyFields(areaRows, null, ["Criminal"]).governingLaw).toBe("Criminal Code")
    expect(selectFirmPolicyFields(areaRows, null, ["civil"]).governingLaw).toBe("General law")
  })
})

describe("matter-type references", () => {
  const lookup = new Map([
    ["mtt_1", "mtt_1"],
    ["litigation", "mtt_1"],
    ["mtt_2", "mtt_2"]
  ])

  it("resolves slugs and IDs to canonical IDs", () => {
    expect(
      normalizeMatterTypeSelection(["litigation", "MTT_2"], (value) => lookup.get(value) ?? null)
    ).toEqual({ ids: ["mtt_1", "mtt_2"], unknown: [] })
  })

  it("treats empty and wildcard selections as all matter types", () => {
    expect(normalizeMatterTypeSelection(undefined, () => null)).toEqual({ ids: [], unknown: [] })
    expect(normalizeMatterTypeSelection(["*"], () => null)).toEqual({ ids: [], unknown: [] })
  })

  it("reports unknown references", () => {
    expect(normalizeMatterTypeSelection(["tax"], (value) => lookup.get(value) ?? null)).toEqual({
      ids: [],
      unknown: ["tax"]
    })
  })
})

describe("context document roots", () => {
  it("reads documents only inside an allowed root", () => {
    const root = tempDir()
    const file = path.join(root, "README.md")
    fs.writeFileSync(file, "legal context", "utf8")

    expect(resolveDocPath([root], "README.md")).toBe(path.resolve(file))
    expect(resolveDocPath([root], "../escape.md")).toBeNull()
    expect(isPathInside(root, file)).toBe(true)
    expect(isPathInside(path.join(root, "nested"), path.join(root, "nested", "doc.md"))).toBe(true)
    expect(isPathInside(root, path.join(root, "..", "escape.md"))).toBe(false)
  })

  it("rejects an absolute path outside the allowed root", () => {
    const root = tempDir()
    const outside = path.join(tempDir(), "outside.md")
    fs.writeFileSync(outside, "secret", "utf8")
    expect(resolveDocPath([root], outside)).toBeNull()
  })
})
