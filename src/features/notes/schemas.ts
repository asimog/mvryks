import { Schema } from "effect"
import {
  Note
} from "../../domain/models.ts"

export const AddNoteInputSchema = Schema.Struct({
  matterId: Schema.String,
  title: Schema.String,
  body: Schema.String
})

export const NoteListOutputSchema = Schema.Array(Note)
