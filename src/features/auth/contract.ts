import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { Schema } from "effect"
import { GenericArrayOutputSchema, GenericRecordOutputSchema } from "../../capabilities/schemas.ts"
import { AuthTokenCreateInputSchema, AuthTokenListInputSchema, AuthTokenRevokeInputSchema } from "./schemas.ts"

export const capabilityNamespaces = ["auth"] as const

export const authTokenCreateContract: CapabilityContract<typeof AuthTokenCreateInputSchema, typeof Schema.Unknown> = {
      name: "auth.token.create",
      category: "staff",
      description: "Issue a per-user bearer token (owner may issue for any user; staff only for self)",
      inputSchema: AuthTokenCreateInputSchema,
      outputSchema: Schema.Unknown,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "human_delegate", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call auth.token.create",
      mcpExposedByDefault: false
    }

export const authTokenListContract: CapabilityContract<typeof AuthTokenListInputSchema, typeof GenericArrayOutputSchema> = {
      name: "auth.token.list",
      category: "staff",
      description: "List per-user bearer token metadata without secret values",
      inputSchema: AuthTokenListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "human_delegate", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call auth.token.list",
      mcpExposedByDefault: false
    }

export const authTokenRevokeContract: CapabilityContract<typeof AuthTokenRevokeInputSchema, typeof GenericRecordOutputSchema> = {
      name: "auth.token.revoke",
      category: "staff",
      description: "Revoke a per-user bearer token",
      inputSchema: AuthTokenRevokeInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "human_delegate", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call auth.token.revoke",
      mcpExposedByDefault: false
    }

