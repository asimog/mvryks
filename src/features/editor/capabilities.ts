/** Capability handlers owned by the editor feature. */
import * as Effect from "effect/Effect"
import { defineExecutable, requireActor } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import {
  editorAdaptersContract,
  editorCloseContract,
  editorGetInfoContract,
  editorOpenContract,
  editorSaveBytesContract
} from "./contract.ts"
import { EditorSessionService } from "./service.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(editorOpenContract, ({ input, actor, assignment }) =>
    EditorSessionService.use((s) =>
      s.openSession(requireActor(actor, "editor.open"), {
        documentId: input.documentId,
        ...(input.readOnly !== undefined ? { readOnly: input.readOnly } : {}),
        ...(input.mode !== undefined ? { mode: input.mode } : {}),
        ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {}),
        policyVersion: assignment?.policyVersion ?? "v1"
      })
    )
  ),
  defineExecutable(editorSaveBytesContract, ({ input, actor }) =>
    EditorSessionService.use((s) =>
      s.saveSessionBytes(requireActor(actor, "editor.saveBytes"), {
        token: input.token,
        documentId: input.documentId,
        expectedSha256: input.expectedSha256,
        bytes: Uint8Array.from(Buffer.from(input.bytesBase64, "base64")),
        ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {})
      })
    )
  ),
  defineExecutable(editorCloseContract, ({ input, actor }) =>
    EditorSessionService.use((s) => s.closeSession(input.token, requireActor(actor, "editor.close"))).pipe(
      Effect.as({ closed: true })
    )
  ),
  defineExecutable(editorGetInfoContract, ({ input, actor }) =>
    EditorSessionService.use((s) => s.getSessionInfo(input.token, requireActor(actor, "editor.getInfo")))
  ),
  defineExecutable(editorAdaptersContract, ({ input, actor }) =>
    Effect.gen(function*() {
      requireActor(actor, "editor.adapters")
      return yield* EditorSessionService.use((s) =>
        s
          .listAdapters(input.format)
          .pipe(Effect.map((list) => list.map((item) => ({
            ...item,
            formats: [...item.formats],
            modes: [...item.modes],
            permissions: [...item.permissions]
          }))))
      )
    })
  )
]
