import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { MatterIdInputSchema } from "../../capabilities/schemas.ts"
import { AddNoteInputSchema, NoteListOutputSchema } from "./schemas.ts"
import { Note } from "../../domain/models.ts"

export const capabilityNamespaces = ["note"] as const

export const noteAddContract: CapabilityContract<typeof AddNoteInputSchema, typeof Note> = {
      name: "note.add",
      category: "note",
      description: "Add a working note to an authorized Matter",
      inputSchema: AddNoteInputSchema,
      outputSchema: Note,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      skill: "matter-intake",
      cliAlias: "mvryks note add",
      desktopChannel: "mvryks:note:add",
      mcpExposedByDefault: true
    }

export const noteListContract: CapabilityContract<typeof MatterIdInputSchema, typeof NoteListOutputSchema> = {
      name: "note.list",
      category: "note",
      description: "List notes on an authorized Matter",
      inputSchema: MatterIdInputSchema,
      outputSchema: NoteListOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      skill: "matter-briefing",
      cliAlias: "mvryks note list",
      desktopChannel: "mvryks:note:list",
      mcpExposedByDefault: true
    }

