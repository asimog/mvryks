import { Schema } from "effect"
import {
  User,
  Workspace
} from "../../domain/models.ts"

export const InitWorkspaceInputSchema = Schema.Struct({
  firmName: Schema.String,
  rootPath: Schema.String,
  ownerHandle: Schema.String,
  ownerDisplayName: Schema.String,
  ownerEmail: Schema.optional(Schema.String)
})

export const InitWorkspaceOutputSchema = Schema.Struct({
  workspace: Workspace,
  owner: User
})
