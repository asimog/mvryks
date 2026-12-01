/** Generated capability domain: Actor / Staff. */
import { Schema } from "effect";
import { defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { CreateStaffInputSchema, EmptyInputSchema, UserListOutputSchema, SetUserActiveInputSchema, AuthTokenCreateInputSchema, AuthTokenListInputSchema, AuthTokenRevokeInputSchema, GenericArrayOutputSchema, GenericRecordOutputSchema } from "../schemas.ts";
import { User } from "../../domain/models.ts";
import { ActorService } from "../../services/ActorService.ts";
import { AuthService } from "../../services/AuthService.ts";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Actor / Staff
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "actor.createStaff",
      category: "staff",
      description: "Create a new staff identity (owner only)",
      inputSchema: CreateStaffInputSchema,
      outputSchema: User,
      errorTags: ["Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks staff add",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ActorService.use((s) =>
        s.createStaffUser(requireActor(actor, "actor.createStaff"), {
          handle: input.handle,
          displayName: input.displayName,
          ...(input.email !== undefined ? { email: input.email } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "actor.list",
      category: "staff",
      description: "List workspace users",
      inputSchema: EmptyInputSchema,
      outputSchema: UserListOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks staff list",
      desktopChannel: "mvryks:actor:list",
      mcpExposedByDefault: false
    },
    ({ actor }) => ActorService.use((s) => s.listUsers(requireActor(actor, "actor.list")))
  ),
  defineExecutable(
    {
      name: "actor.setUserActive",
      category: "staff",
      description: "Activate or deactivate a staff user (owner only)",
      inputSchema: SetUserActiveInputSchema,
      outputSchema: User,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks staff activate",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ActorService.use((s) =>
        s.setUserActive(requireActor(actor, "actor.setUserActive"), input.userIdOrHandle, input.active)
      )
  ),





  defineExecutable(
    {
      name: "auth.token.create",
      category: "staff",
      description: "Issue a per-user bearer token (owner may issue for any user; staff only for self)",
      inputSchema: AuthTokenCreateInputSchema,
      outputSchema: Schema.Unknown,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call auth.token.create",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      AuthService.use((s) =>
        s.issueToken(requireActor(actor, "auth.token.create"), {
          ...(input.userHandle !== undefined ? { userHandle: input.userHandle } : {}),
          ...(input.ttlHours !== undefined ? { ttlHours: input.ttlHours } : {}),
          ...(input.name !== undefined ? { name: input.name } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "auth.token.list",
      category: "staff",
      description: "List per-user bearer token metadata without secret values",
      inputSchema: AuthTokenListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call auth.token.list",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      AuthService.use((s) =>
        s.listTokens(
          requireActor(actor, "auth.token.list"),
          input.userHandle !== undefined ? { userHandle: input.userHandle } : undefined
        )
      )
  ),
  defineExecutable(
    {
      name: "auth.token.revoke",
      category: "staff",
      description: "Revoke a per-user bearer token",
      inputSchema: AuthTokenRevokeInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call auth.token.revoke",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      AuthService.use((s) => s.revokeToken(requireActor(actor, "auth.token.revoke"), input.tokenId))
  )];
