import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import type { TrustedAssignmentContext } from "../domain/assignment.ts"
import type { DomainError } from "../domain/errors.ts"

export interface CapabilityExecutorShape {
  readonly execute: (
    name: string,
    actorHandle: string | undefined,
    payload: unknown,
    options?: {
      readonly assignment?: TrustedAssignmentContext
      readonly channel?: "direct" | "codemode"
    }
  ) => Effect.Effect<unknown, DomainError, never>
}

export class CapabilityExecutor extends Context.Service<CapabilityExecutor, CapabilityExecutorShape>()(
  "mvryks/CapabilityExecutor"
) {}

let executor: CapabilityExecutorShape["execute"] = () =>
  Effect.die(new Error("CapabilityExecutor is not configured"))

export const setCapabilityExecutor = (impl: CapabilityExecutorShape["execute"]): void => {
  executor = impl
}

export const CapabilityExecutorLayer = Layer.succeed(CapabilityExecutor, {
  execute: (name, actorHandle, payload, options) => executor(name, actorHandle, payload, options)
})
