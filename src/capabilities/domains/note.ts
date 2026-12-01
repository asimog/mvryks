/** Generated capability domain: Note. */
import { defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { AddNoteInputSchema, MatterIdInputSchema, NoteListOutputSchema } from "../schemas.ts";
import { Note } from "../../domain/models.ts";
import { NoteService } from "../../services/NoteService.ts";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Note
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "note.add",
      category: "note",
      description: "Add a working note to an authorized Matter",
      inputSchema: AddNoteInputSchema,
      outputSchema: Note,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      skill: "matter-intake",
      cliAlias: "mvryks note add",
      desktopChannel: "mvryks:note:add",
      mcpExposedByDefault: true
    },
    ({ input, actor }) => NoteService.use((s) => s.addNote(requireActor(actor, "note.add"), input))
  ),
  defineExecutable(
    {
      name: "note.list",
      category: "note",
      description: "List notes on an authorized Matter",
      inputSchema: MatterIdInputSchema,
      outputSchema: NoteListOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      skill: "matter-briefing",
      cliAlias: "mvryks note list",
      desktopChannel: "mvryks:note:list",
      mcpExposedByDefault: true
    },
    ({ input, actor }) => NoteService.use((s) => s.listNotes(requireActor(actor, "note.list"), input.matterId))
  ),





];
