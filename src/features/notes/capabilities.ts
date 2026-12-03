import { defineExecutable, requireActor  } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { noteAddContract, noteListContract } from "./contract.ts"
import { NoteService } from "./service.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(noteAddContract, ({ input, actor }) => NoteService.use((s) => s.addNote(requireActor(actor, "note.add"), input))),
  defineExecutable(noteListContract, ({ input, actor }) => NoteService.use((s) => s.listNotes(requireActor(actor, "note.list"), input.matterId))),
]

