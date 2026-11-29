import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import * as Effect from "effect/Effect"
import { decodeCapabilityInput, executeCapability } from "../capabilities/catalogue.ts"
import {
  ActorInputSchema,
  AgentPromptInputSchema,
  AgentStartInputSchema
} from "../capabilities/schemas.ts"
import type { DomainError } from "../domain/errors.ts"
import { ActorService } from "../services/ActorService.ts"
import type { AppServices } from "../services/AppLayer.ts"
import { MaverickSupervisor } from "../services/MaverickSupervisor.ts"
import {
  CAPABILITY_CHANNEL_MAP,
  type DesktopChannel,
  desktopChannels,
  isCapabilityDesktopChannel
} from "../transport/DesktopChannels.ts"

export { type DesktopChannel, desktopChannels }

export const invokeDesktopChannel = (
  channel: DesktopChannel,
  rawPayload: unknown
): Effect.Effect<unknown, DomainError, AppServices | MaverickSupervisor> =>
  Effect.gen(function*() {
    if (isCapabilityDesktopChannel(channel)) {
      const mapping = CAPABILITY_CHANNEL_MAP[channel]
      const actorInput = mapping.actorRequired
        ? (yield* decodeCapabilityInput(ActorInputSchema, rawPayload)).actor
        : undefined
      const payload = mapping.emptyPayload ? {} : rawPayload
      return yield* executeCapability(mapping.capability, actorInput, payload)
    }

    const actors = yield* ActorService
    const maverick = yield* MaverickSupervisor

    switch (channel) {
      case "mvryks:maverick:start": {
        const p = yield* decodeCapabilityInput(AgentStartInputSchema, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        const resolvedDb =
          p.dbPath && p.dbPath.trim().length > 0
            ? p.dbPath
            : process.env.MVRYKS_DB || path.join(os.homedir(), ".mvryks", "mvryks.db")
        fs.mkdirSync(path.dirname(resolvedDb), { recursive: true })
        return yield* maverick.startSession({
          actorHandle: actor.handle,
          actorRole: actor.role,
          dbPath: resolvedDb,
          workspaceCwd: p.workspaceCwd,
          ...(p.matterId !== undefined ? { matterId: p.matterId } : {}),
          ...(p.agentDir !== undefined ? { agentDir: p.agentDir } : {}),
          ...(p.noExtensions !== undefined ? { noExtensions: p.noExtensions } : {}),
          ...(p.noSession !== undefined ? { noSession: p.noSession } : {})
        })
      }

      case "mvryks:maverick:prompt": {
        const p = yield* decodeCapabilityInput(AgentPromptInputSchema, rawPayload)
        return yield* maverick.prompt(p.message)
      }

      case "mvryks:maverick:abort":
        return yield* maverick.abort

      case "mvryks:maverick:newSession":
        return yield* maverick.newSession

      case "mvryks:maverick:state":
        return yield* maverick.getState

      case "mvryks:maverick:stop":
        return yield* maverick.stop
    }
  })
