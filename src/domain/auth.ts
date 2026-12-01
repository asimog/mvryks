import * as Context from "effect/Context"
import type { ActorContext } from "./models.ts"

export type AuthPrincipal =
  | {
      readonly kind: "user"
      readonly actor: ActorContext
      readonly tokenId: string
    }
  | {
      readonly kind: "service"
    }

export class CurrentAuth extends Context.Service<CurrentAuth, AuthPrincipal>()("mvryks/CurrentAuth") {}
