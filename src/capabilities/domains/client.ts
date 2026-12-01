/** Generated capability domain: Client. */
import { defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { CreateClientInputSchema, ClientIdInputSchema, EmptyInputSchema, ClientListOutputSchema } from "../schemas.ts";
import { Client } from "../../domain/models.ts";
import { ClientService } from "../../services/ClientService.ts";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Client
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "client.create",
      category: "client",
      description: "Create a contact and client record",
      inputSchema: CreateClientInputSchema,
      outputSchema: Client,
      errorTags: ["Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      skill: "matter-intake",
      cliAlias: "mvryks client create",
      desktopChannel: "mvryks:client:create",
      mcpExposedByDefault: true
    },
    ({ input, actor }) =>
      ClientService.use((s) =>
        s.createClient(requireActor(actor, "client.create"), {
          name: input.name,
          ...(input.kind !== undefined ? { kind: input.kind } : {}),
          ...(input.email !== undefined ? { email: input.email } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          ...(input.referenceCode !== undefined ? { referenceCode: input.referenceCode } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "client.get",
      category: "client",
      description: "Get a client record by ID",
      inputSchema: ClientIdInputSchema,
      outputSchema: Client,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks client get",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ClientService.use((s) => s.getClient(requireActor(actor, "client.get"), input.clientId))
  ),
  defineExecutable(
    {
      name: "client.list",
      category: "client",
      description: "List clients in the workspace",
      inputSchema: EmptyInputSchema,
      outputSchema: ClientListOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks client list",
      desktopChannel: "mvryks:client:list",
      mcpExposedByDefault: true
    },
    ({ actor }) => ClientService.use((s) => s.listClients(requireActor(actor, "client.list")))
  ),





];
