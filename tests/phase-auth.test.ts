import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { makeCoreAppLayer } from "../src/services/AppLayer.ts"
import { ActorService } from "../src/features/actors/public.ts"
import { AuthService } from "../src/features/auth/public.ts"
import { WorkspaceService } from "../src/features/workspace/public.ts"

describe("per-user bearer tokens", () => {
  it.effect("issues, resolves, and revokes user tokens", () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-auth-"))
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const workspace = yield* WorkspaceService
      const actors = yield* ActorService
      const auth = yield* AuthService

      yield* workspace.initWorkspace({
        firmName: "Auth Chambers",
        rootPath: path.join(baseDir, "firm-root"),
        ownerHandle: "owner",
        ownerDisplayName: "Owner"
      })
      const owner = yield* actors.resolveActor("owner")
      yield* actors.createStaffUser(owner, { handle: "asha", displayName: "Asha" })
      const staff = yield* actors.resolveActor("asha")

      const ownerToken = yield* auth.issueToken(owner, { ttlHours: 1 })
      expect(ownerToken.userId).toBe(owner.userId)
      const resolved = yield* auth.resolveToken(ownerToken.token)
      expect(resolved?.actor.handle).toBe("owner")
      expect(resolved?.tokenId).toBe(ownerToken.tokenId)

      const revoked = yield* auth.revokeToken(owner, ownerToken.tokenId)
      expect(revoked.revoked).toBe(true)
      expect(yield* auth.resolveToken(ownerToken.token)).toBeNull()

      const staffToken = yield* auth.issueToken(staff, { ttlHours: 1 })
      expect((yield* auth.resolveToken(staffToken.token))?.actor.handle).toBe("asha")
      const forbidden = yield* Effect.flip(auth.issueToken(staff, { userHandle: "owner" }))
      expect(forbidden._tag).toBe("Unauthorized")

      const listed = yield* auth.listTokens(owner)
      expect(listed.some((token) => token.tokenId === staffToken.tokenId)).toBe(true)
      const staffOnly = yield* auth.listTokens(owner, { userHandle: "asha" })
      expect(staffOnly.every((token) => token.userId === staff.userId)).toBe(true)
      expect(staffOnly.length).toBe(1)
    }).pipe(
      Effect.provide(layer),
      Effect.ensuring(Effect.sync(() => fs.rmSync(baseDir, { recursive: true, force: true })))
    )
  })
})
